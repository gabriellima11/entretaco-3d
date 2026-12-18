/**
 * Calculadora de preço.
 *
 * Lê os campos do formulário, calcula custo, preço sugerido e lucro, desenha
 * o gráfico de rosca e publica um resumo em `App.calculator.getSnapshot()`.
 * A cada recálculo dispara o evento "calc:change" para os outros módulos.
 */
(function (App) {
  "use strict";

  const { byId, formatCurrency, toAmount, padNumber, storage, STORAGE_KEYS, COLORS, events } = App.core;

  /** Campos numéricos do formulário (o id do input é a chave no estado). */
  const FIELD_IDS = [
    "g",
    "purga",
    "perda",
    "rolo",
    "pesoRolo",
    "h",
    "min",
    "w",
    "kwh",
    "imp",
    "vida",
    "manut",
    "prep",
    "pos",
    "vh",
    "emb",
    "out",
    "falha",
    "lucro",
    "taxa",
    "fixa",
    "imposto",
  ];

  const DEFAULTS = {
    g: 80,
    purga: 0,
    perda: 5,
    rolo: 100,
    pesoRolo: 1000,
    h: 4,
    min: 0,
    w: 130,
    kwh: 0.95,
    imp: 3800,
    vida: 5000,
    manut: 0.3,
    prep: 5,
    pos: 15,
    vh: 30,
    emb: 1.5,
    out: 0,
    falha: 10,
    lucro: 100,
    taxa: 20,
    fixa: 0,
    imposto: 0,
  };

  /** Valores aplicados ao escolher um material no menu. */
  const MATERIAL_PRESETS = {
    pla: { rolo: 100, perda: 5, w: 130, purga: 0 },
    multi: { rolo: 100, perda: 5, w: 140, purga: 60 },
    petg: { rolo: 100, perda: 8, w: 170, purga: 0 },
    tpu: { rolo: 100, perda: 10, w: 140, purga: 0 },
  };
  /** Campos que, editados à mão, desfazem a escolha de material. */
  const PRESET_FIELDS = ["rolo", "perda", "w", "purga"];

  /** Cores das fatias do gráfico, por parte do preço. */
  const PART_COLORS = {
    filament: COLORS.teal,
    energy: COLORS.blue,
    machine: COLORS.orange,
    failures: COLORS.amber,
    labor: COLORS.pink,
    extras: COLORS.lime,
    fees: COLORS.lilac,
    profit: COLORS.yellow,
  };

  const MAX_FEE_RATE = 0.95;
  const DONUT_RADIUS = 70;

  const ui = {
    form: byId("ins"),
    material: byId("mat"),
    roundTo90: byId("r90"),
    tpuHint: byId("tpuHint"),
    warning: byId("warn"),
    price: byId("preco"),
    cost: byId("custo"),
    profit: byId("liq"),
    profitPerHour: byId("lh"),
    pricePerGram: byId("pg"),
    minimumPrice: byId("min0"),
    donut: byId("block"),
    legend: byId("leg"),
    reset: byId("reset"),
    copy: byId("copy"),
    copyStatus: byId("ok"),
  };

  let state = { ...DEFAULTS };
  let lastResult = null;
  /** Dados do último arquivo importado do fatiador (nome e material). */
  let importedPart = null;

  /* ---------- Estado e armazenamento ---------- */

  /** Lê o estado salvo e aplica as migrações de valores padrão antigos. */
  function loadState() {
    const saved = storage.get(STORAGE_KEYS.calculator, null);
    let material = "pla";
    if (saved) {
      state = { ...DEFAULTS, ...saved.v };
      if (!saved.m3800 || !saved.m100) {
        if (!saved.m3800 && +state.imp === 3000) state.imp = 3800;
        if (!saved.m100 && +state.rolo === 110) state.rolo = 100;
        storage.set(STORAGE_KEYS.calculator, { ...saved, v: state, m3800: 1, m100: 1 });
      }
      ui.roundTo90.checked = saved.m90 ? !!saved.r90 : true;
      if (saved.mat !== undefined) material = saved.mat;
    }
    ui.material.value = material;
  }

  function saveState() {
    storage.set(STORAGE_KEYS.calculator, {
      v: state,
      r90: ui.roundTo90.checked,
      mat: ui.material.value,
      m3800: 1,
      m100: 1,
      m90: 1,
    });
  }

  /** Valor numérico de um campo do estado. */
  const value = (field) => toAmount(state[field]);

  function fillInputs() {
    FIELD_IDS.forEach((id) => (byId(id).value = state[id]));
  }

  function updateTpuHint() {
    ui.tpuHint.hidden = ui.material.value !== "tpu";
  }

  /* ---------- Cálculo ---------- */

  function computeCosts() {
    const printHours = value("h") + value("min") / 60;
    const filament =
      (value("rolo") / Math.max(value("pesoRolo"), 1)) * (value("g") + value("purga")) * (1 + value("perda") / 100);
    const energy = (value("w") / 1000) * printHours * value("kwh");
    const machine = (value("imp") / Math.max(value("vida"), 1) + value("manut")) * printHours;
    const failures = ((filament + energy + machine) * value("falha")) / 100;
    const labor = ((value("prep") + value("pos")) / 60) * value("vh");
    const extras = value("emb") + value("out");
    const total = filament + energy + machine + failures + labor + extras;
    return { printHours, filament, energy, machine, failures, labor, extras, total };
  }

  function calculate() {
    const costs = computeCosts();
    const feeRate = (value("taxa") + value("imposto")) / 100;

    if (feeRate >= MAX_FEE_RATE) {
      ui.warning.style.display = "block";
      ui.warning.textContent = "Taxas e impostos somam 95% ou mais. Revise esses campos.";
      return;
    }
    ui.warning.style.display = "none";

    let price = (costs.total * (1 + value("lucro") / 100) + value("fixa")) / (1 - feeRate);
    if (ui.roundTo90.checked && price > 0) price = Math.ceil(price - 0.9) + 0.9;
    const fees = price * feeRate + value("fixa");
    const profit = price - fees - costs.total;
    const minimumPrice = (costs.total + value("fixa")) / (1 - feeRate);

    ui.price.textContent = formatCurrency(price);
    ui.cost.textContent = formatCurrency(costs.total);
    ui.profit.textContent = formatCurrency(profit);
    ui.profitPerHour.textContent = costs.printHours > 0 ? `${formatCurrency(profit / costs.printHours)}/h` : "–";
    ui.pricePerGram.textContent = value("g") > 0 ? formatCurrency(price / value("g")) : "–";
    ui.minimumPrice.textContent = formatCurrency(minimumPrice);

    const parts = [
      { key: "filament", label: "Filamento", amount: costs.filament },
      { key: "energy", label: "Energia", amount: costs.energy },
      { key: "machine", label: "Máquina", amount: costs.machine },
      { key: "failures", label: "Falhas", amount: costs.failures },
      { key: "labor", label: "Seu trabalho", amount: costs.labor },
      { key: "extras", label: "Embalagem e extras", amount: costs.extras },
      { key: "fees", label: "Taxas e impostos", amount: fees },
      { key: "profit", label: "Lucro líquido", amount: Math.max(profit, 0) },
    ];
    renderDonut(parts, price, profit);
    renderLegend(parts);

    lastResult = { parts, price, cost: costs.total, printHours: costs.printHours };
    events.emit("calc:change", getSnapshot());
  }

  /* ---------- Gráfico ---------- */

  const sumAmounts = (parts) => parts.reduce((sum, part) => sum + part.amount, 0) || 1;
  const percentOf = (amount, total) => Math.round((amount / total) * 100);
  const byAmountDesc = (a, b) => b.amount - a.amount;

  function renderDonut(parts, price, profit) {
    const total = sumAmounts(parts);
    const circumference = 2 * Math.PI * DONUT_RADIUS;
    let offset = 0;
    const slices = parts
      .filter((part) => part.amount > 0)
      .sort(byAmountDesc)
      .map((part) => {
        const length = (part.amount / total) * circumference;
        const dash = Math.max(length - 2, 0.001);
        const circle =
          `<circle cx="90" cy="90" r="${DONUT_RADIUS}" stroke="${PART_COLORS[part.key]}"` +
          ` stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}"` +
          ` stroke-dashoffset="${(-offset).toFixed(2)}"><title>${part.label}: ${formatCurrency(part.amount)}</title></circle>`;
        offset += length;
        return circle;
      })
      .join("");
    const description = parts.map((part) => `${part.label} ${percentOf(part.amount, total)}%`).join(", ");
    const profitShare = percentOf(Math.max(profit, 0), total);

    ui.donut.innerHTML =
      `<svg viewBox="0 0 180 180" role="img" aria-label="Composição do preço: ${description}">` +
      `<g transform="rotate(-90 90 90)" fill="none" stroke-width="24">${slices}</g>` +
      `<text x="90" y="88" text-anchor="middle" class="dn1">${formatCurrency(price)}</text>` +
      `<text x="90" y="110" text-anchor="middle" class="dn2">${profitShare}% é lucro</text></svg>`;
  }

  function renderLegend(parts) {
    const total = sumAmounts(parts);
    ui.legend.innerHTML = parts
      .slice()
      .sort(byAmountDesc)
      .map(
        (part) =>
          `<li><i style="background:${PART_COLORS[part.key]}"></i><span>${part.label}</span>` +
          `<span class="v">${formatCurrency(part.amount)} <small>${percentOf(part.amount, total)}%</small></span></li>`,
      )
      .join("");
  }

  /* ---------- API pública ---------- */

  /** Resumo do cálculo atual, usado por orçamento, canais, conversor e guias. */
  function getSnapshot() {
    if (!lastResult) return null;
    const material = ui.material.value
      ? ui.material.selectedOptions[0].text
      : (importedPart && importedPart.material) || "";
    return {
      price: lastResult.price,
      cost: lastResult.cost,
      printHours: lastResult.printHours,
      grams: value("g") + value("purga"),
      profitPercent: value("lucro"),
      taxPercent: value("imposto"),
      hourlyRate: value("vh"),
      spoolPrice: value("rolo"),
      spoolWeight: value("pesoRolo"),
      material,
      partName: importedPart && importedPart.name,
    };
  }

  /**
   * Aplica dados vindos do arquivo do fatiador.
   * @param {{grams?: number, seconds?: number, name: string, material?: string}} data
   */
  function applyImport({ grams, seconds, name, material }) {
    if (grams) {
      state.g = Math.round(grams * 10) / 10;
      state.purga = 0;
    }
    if (seconds) {
      const minutes = Math.ceil(seconds / 60);
      state.h = Math.floor(minutes / 60);
      state.min = minutes % 60;
    }
    importedPart = { name, material };
    fillInputs();
    saveState();
    calculate();
  }

  /* ---------- Eventos da interface ---------- */

  function onFieldInput(event) {
    const id = event.target.id;
    if (!FIELD_IDS.includes(id)) return;
    state[id] = event.target.value;
    if (PRESET_FIELDS.includes(id)) {
      ui.material.value = "";
      updateTpuHint();
    }
    saveState();
    calculate();
  }

  function onMaterialChange(event) {
    const preset = MATERIAL_PRESETS[event.target.value];
    if (preset) {
      Object.assign(state, preset);
      fillInputs();
    }
    updateTpuHint();
    saveState();
    calculate();
  }

  function onReset() {
    Object.assign(state, { g: 0, purga: 0, h: 0, min: 0, out: 0 });
    fillInputs();
    saveState();
    calculate();
    byId("g").focus();
  }

  async function onCopySummary() {
    if (!lastResult) return;
    const hours = Math.floor(lastResult.printHours);
    const minutes = padNumber(Math.round((lastResult.printHours % 1) * 60));
    const lines = [`Peça: ${value("g")} g, ${hours}h${minutes} de impressão`];
    lastResult.parts.forEach((part) => lines.push(`${part.label}: ${formatCurrency(part.amount)}`));
    lines.push(
      `Custo de produção: ${formatCurrency(lastResult.cost)}`,
      `Preço sugerido: ${formatCurrency(lastResult.price)}`,
    );
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      ui.copyStatus.textContent = "Copiado.";
    } catch {
      ui.copyStatus.textContent = "Não foi possível copiar.";
    }
    setTimeout(() => (ui.copyStatus.textContent = ""), 2500);
  }

  /* ---------- Inicialização ---------- */

  loadState();
  fillInputs();
  calculate();
  updateTpuHint();

  ui.form.addEventListener("input", onFieldInput);
  ui.material.addEventListener("change", onMaterialChange);
  ui.roundTo90.addEventListener("change", () => {
    saveState();
    calculate();
  });
  ui.reset.addEventListener("click", onReset);
  ui.copy.addEventListener("click", onCopySummary);

  App.calculator = { getSnapshot, applyImport };
})(window.App);
