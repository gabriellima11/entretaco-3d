/**
 * Conversor de filamento.
 *
 * Converte metros ↔ gramas pela densidade do material e estima, pelo peso do
 * rolo na balança, quanto filamento resta e quantas peças ainda saem.
 */
(function (App) {
  "use strict";

  const { byId, toAmount, formatCurrency, formatNumber, storage, STORAGE_KEYS, events } = App.core;

  /** Densidade em g/cm³. */
  const MATERIALS = [
    { name: "PLA", density: 1.24 },
    { name: "PETG", density: 1.27 },
    { name: "TPU", density: 1.21 },
    { name: "ABS", density: 1.04 },
    { name: "ASA", density: 1.07 },
  ];
  const DEFAULT_DIAMETER_MM = 1.75;
  const DEFAULT_SPOOL_WEIGHT = 1000;
  const MAX_SAFETY_PERCENT = 90;

  /** Estado salvo; as chaves curtas são mantidas para não perder dados antigos. */
  const state = Object.assign(
    { mat: "PLA", d: "1.75", m: "", g: "", b: "", c: "200", p: null, s: "5", src: "m" },
    storage.get(STORAGE_KEYS.converter, {}),
  );
  const INPUT_TO_STATE = { vmat: "mat", vd: "d", vm: "m", vg: "g", vb: "b", vc: "c", vp: "p", vs: "s" };

  const ui = {
    form: byId("conversor"),
    material: byId("vmat"),
    meters: byId("vm"),
    grams: byId("vg"),
    perPiece: byId("vp"),
    rate: byId("vrate"),
    rateNote: byId("vrate2"),
    remaining: byId("vrest"),
    remainingNote: byId("vrest2"),
    spoolBar: byId("vspool"),
    pieces: byId("vpcs"),
    piecesNote: byId("vpcs2"),
  };

  const roundTenth = (value) => Math.round(value * 10) / 10;

  /** Gramas por metro: área da seção do filamento × densidade. */
  function gramsPerMeter() {
    const material = MATERIALS.find((item) => item.name === state.mat) || MATERIALS[0];
    const diameter = toAmount(state.d) || DEFAULT_DIAMETER_MM;
    return Math.PI * (diameter / 2) ** 2 * material.density;
  }

  function fillInputs() {
    ui.material.innerHTML = MATERIALS.map(
      (item) => `<option value="${item.name}">${item.name} (${formatNumber(item.density, 2)} g/cm³)</option>`,
    ).join("");
    Object.entries(INPUT_TO_STATE).forEach(([id, key]) => {
      if (id !== "vp") byId(id).value = state[key];
    });
  }

  /** @param {"vm"|"vg"|""} editing campo que o usuário está digitando (não é sobrescrito). */
  function render(editing = "") {
    const snapshot = App.calculator.getSnapshot() || {};
    const rate = gramsPerMeter();

    if (state.src === "m" && editing !== "vg") {
      state.g = state.m === "" ? "" : String(roundTenth(toAmount(state.m) * rate));
      ui.grams.value = state.g;
    }
    if (state.src === "g" && editing !== "vm") {
      state.m = state.g === "" ? "" : String(roundTenth(toAmount(state.g) / rate));
      ui.meters.value = state.m;
    }
    ui.rate.textContent = `${formatNumber(rate, 2)} g por metro`;
    ui.rateNote.textContent = `Um rolo de 1 kg tem cerca de ${formatNumber(1000 / rate)} m de ${state.mat}.`;

    // Sem valor próprio, usa o filamento da calculadora.
    const perPiece = state.p == null ? roundTenth(snapshot.grams || 0) : toAmount(state.p);
    if (document.activeElement !== ui.perPiece) ui.perPiece.value = perPiece || "";

    if (state.b === "") {
      ui.remaining.textContent = "–";
      ui.remainingNote.textContent = "Informe o peso do rolo na balança.";
      ui.spoolBar.style.width = "0";
      ui.pieces.textContent = "–";
      ui.piecesNote.textContent = "Primeiro pese o rolo no quadro ao lado.";
      return;
    }

    const remaining = Math.max(toAmount(state.b) - toAmount(state.c), 0);
    const spoolWeight = snapshot.spoolWeight || DEFAULT_SPOOL_WEIGHT;
    const spoolPercent = Math.min((remaining / spoolWeight) * 100, 100);
    ui.remaining.textContent = `${formatNumber(remaining)} g`;
    ui.remainingNote.textContent =
      `Cerca de ${formatNumber(remaining / rate)} m · ${formatNumber(spoolPercent)}% de um rolo de ${formatNumber(spoolWeight)} g` +
      ` · vale ${formatCurrency((remaining * (snapshot.spoolPrice || 0)) / spoolWeight)}`;
    ui.spoolBar.style.width = `${spoolPercent}%`;

    if (!perPiece) {
      ui.pieces.textContent = "–";
      ui.piecesNote.textContent = "Informe o filamento por peça.";
      return;
    }
    const usable = remaining * (1 - Math.min(toAmount(state.s), MAX_SAFETY_PERCENT) / 100);
    const count = Math.floor(usable / perPiece);
    ui.pieces.textContent = `${count} ${count === 1 ? "peça" : "peças"}`;
    ui.piecesNote.textContent =
      count > 0
        ? `Sobram cerca de ${formatNumber(remaining - count * perPiece)} g depois delas.`
        : `Faltam ${formatNumber(perPiece - usable)} g para uma peça inteira.`;
  }

  ui.form.addEventListener("input", (event) => {
    const { id, value } = event.target;
    const key = INPUT_TO_STATE[id];
    if (!key) return;
    state[key] = value;
    if (key === "m" || key === "g") state.src = key;
    if (key === "p" && value === "") state.p = null;
    storage.set(STORAGE_KEYS.converter, state);
    render(id === "vm" || id === "vg" ? id : "");
  });
  events.on("calc:change", () => render());

  fillInputs();
  render();
})(window.App);
