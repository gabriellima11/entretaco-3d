/**
 * Guias: comparativo de materiais e calculadora de acabamento.
 */
(function (App) {
  "use strict";

  const { byId, formatCurrency, formatNumber, formatMinutes, storage, STORAGE_KEYS, createFlash, events } = App.core;

  /* ---------- Materiais ---------- */

  const RATING_LABELS = [
    "Resistência a impacto",
    "Resistência ao calor",
    "Flexibilidade",
    "Uso ao ar livre",
    "Facilidade de impressão",
    "Preço",
  ];

  /** `ratings` segue a ordem de RATING_LABELS, de 1 a 5. */
  const MATERIAL_GUIDE = [
    {
      name: "PLA",
      description: "O mais usado. Rígido, com ótimo acabamento e muitas cores. Amolece com calor.",
      ratings: [2, 1, 1, 1, 5, 1],
      softensAt: "~55 °C",
      goodFor: "Decoração, miniaturas, protótipos, chaveiros, organizadores e peças de uso interno.",
      avoid: "Carro ao sol, perto de fontes de calor ou uso ao ar livre por muito tempo.",
    },
    {
      name: "PETG",
      description: "Mais resistente e levemente flexível. Aguenta umidade e sol melhor que o PLA.",
      ratings: [4, 3, 2, 4, 4, 2],
      softensAt: "~75 °C",
      goodFor: "Peças funcionais, suportes, vasos com água, peças para varanda e jardim.",
      avoid: "Peças com detalhes muito finos, que podem ficar com fiapos.",
    },
    {
      name: "TPU",
      description: "Borrachoso e flexível. Absorve impactos e não quebra.",
      ratings: [5, 3, 5, 3, 2, 3],
      softensAt: "~60 a 80 °C",
      goodFor: "Capinhas, pés antiderrapantes, vedações, pulseiras e amortecedores.",
      avoid: "Peças que precisam ser rígidas. Nem todo sistema multicolor aceita TPU; confira o manual da impressora.",
    },
    {
      name: "ABS",
      description: "Resistente ao calor e fácil de lixar e colar. Exige impressora fechada.",
      ratings: [4, 4, 2, 2, 1, 2],
      softensAt: "~95 °C",
      goodFor: "Peças técnicas que esquentam, interior de carro, peças que serão lixadas e pintadas.",
      avoid:
        "Impressoras abertas como a SparkX i7: a peça empena e o material solta odor. Precisa de ambiente fechado e ventilado.",
    },
    {
      name: "ASA",
      description: "Parecido com o ABS, mas resiste ao sol sem amarelar.",
      ratings: [4, 4, 2, 5, 1, 3],
      softensAt: "~95 °C",
      goodFor: "Peças expostas ao sol e à chuva: placas, suportes de jardim, peças externas de carro.",
      avoid: "Impressoras abertas como a SparkX i7. Precisa de ambiente fechado e ventilado.",
    },
  ];

  const ratingDots = (rating) =>
    `<span class="dots" role="img" aria-label="${rating} de 5">` +
    [1, 2, 3, 4, 5].map((step) => `<i class="${step <= rating ? "on" : ""}"></i>`).join("") +
    `</span>`;

  function renderMaterials() {
    const header = `<thead><tr><th>Característica</th>${MATERIAL_GUIDE.map((m) => `<th>${m.name}</th>`).join("")}</tr></thead>`;
    const ratingRows = RATING_LABELS.map(
      (label, index) =>
        `<tr><th>${label}</th>${MATERIAL_GUIDE.map((m) => `<td>${ratingDots(m.ratings[index])}</td>`).join("")}</tr>`,
    ).join("");
    const softeningRow = `<tr><th>Começa a amolecer</th>${MATERIAL_GUIDE.map((m) => `<td>${m.softensAt}</td>`).join("")}</tr>`;
    byId("mtab").innerHTML = `${header}<tbody>${ratingRows}${softeningRow}</tbody>`;

    byId("mcards").innerHTML = MATERIAL_GUIDE.map(
      (m) =>
        `<article class="mc"><h3>${m.name}</h3><p>${m.description}</p><b>Ideal para</b><span>${m.goodFor}</span>` +
        `<b>Evite</b><span class="warn2">${m.avoid}</span></article>`,
    ).join("");
  }

  /* ---------- Acabamento ---------- */

  const PART_SIZES = [
    { id: "P", name: "Pequena", range: "até 10 cm" },
    { id: "M", name: "Média", range: "10 a 20 cm" },
    { id: "G", name: "Grande", range: "acima de 20 cm" },
  ];

  /** `minutes` e `supplies` (R$) têm um valor por tamanho, na ordem de PART_SIZES. */
  const FINISHING_STEPS = [
    {
      id: "sup",
      name: "Remoção de suportes e rebarbas",
      description: "Tirar suportes, aparar rebarbas e limpar a base da peça.",
      minutes: [5, 10, 20],
      supplies: [0, 0, 0],
      materials: "Alicate de corte, estilete, rebarbador",
    },
    {
      id: "lix",
      name: "Lixamento",
      description: "Lixar em etapas (grão 120 até 400 ou mais) para disfarçar as linhas de camada.",
      minutes: [10, 25, 50],
      supplies: [1, 2, 4],
      materials: "Lixas d'água de vários grãos",
    },
    {
      id: "pri",
      name: "Primer",
      description:
        "Camada de fundo que preenche pequenas falhas e ajuda a tinta a aderir. Inclui lixamento leve depois.",
      minutes: [8, 15, 25],
      supplies: [2, 4, 8],
      materials: "Primer em spray ou massa para acabamento",
    },
    {
      id: "pin",
      name: "Pintura",
      description: "Pintura com spray, pincel ou aerógrafo, em uma ou mais cores.",
      minutes: [15, 35, 70],
      supplies: [3, 7, 15],
      materials: "Tinta acrílica ou spray, pincéis, fita crepe",
    },
    {
      id: "ver",
      name: "Verniz",
      description: "Proteção final, fosca ou brilhante, que deixa a peça mais durável.",
      minutes: [5, 10, 15],
      supplies: [2, 4, 7],
      materials: "Verniz em spray",
    },
  ];

  /** Estado salvo: `sz` = tamanho, `on` = etapas marcadas. */
  const finishing = Object.assign({ sz: "M", on: ["sup"] }, storage.get(STORAGE_KEYS.finishing, {}));
  const saveFinishing = () => storage.set(STORAGE_KEYS.finishing, finishing);

  const ui = { steps: byId("fsteps"), sizes: byId("fsize") };
  const notify = createFlash(byId("fmsg"));
  let lastEstimate = null;

  const sizeIndex = () => PART_SIZES.findIndex((size) => size.id === finishing.sz);

  function renderSteps() {
    const index = sizeIndex();
    ui.steps.innerHTML = FINISHING_STEPS.map(
      (step) =>
        `<label class="st"><input type="checkbox" value="${step.id}"${finishing.on.includes(step.id) ? " checked" : ""}>` +
        `<div><h3>${step.name}</h3><p>${step.description}</p><div class="meta"><span>${formatMinutes(step.minutes[index])}</span>` +
        `<span>Insumos ${formatCurrency(step.supplies[index])}</span><span>${step.materials}</span></div></div></label>`,
    ).join("");
  }

  function renderEstimate() {
    const snapshot = App.calculator.getSnapshot() || {};
    const hourlyRate = snapshot.hourlyRate || 0;
    const profitPercent = snapshot.profitPercent || 0;
    const index = sizeIndex();
    const size = PART_SIZES[index];
    const selected = FINISHING_STEPS.filter((step) => finishing.on.includes(step.id));

    ui.sizes.innerHTML = PART_SIZES.map(
      (item) =>
        `<button type="button" data-z="${item.id}" aria-pressed="${item.id === finishing.sz}" title="${item.range}">${item.name}</button>`,
    ).join("");

    const minutes = selected.reduce((sum, step) => sum + step.minutes[index], 0);
    const supplies = selected.reduce((sum, step) => sum + step.supplies[index], 0);
    const labor = (minutes / 60) * hourlyRate;
    const cost = labor + supplies;
    const suggestedPrice = cost * (1 + profitPercent / 100);

    byId("fdl").innerHTML =
      `<dt>Tempo total</dt><dd>${formatMinutes(minutes)}</dd><dt>Mão de obra</dt><dd>${formatCurrency(labor)}</dd>` +
      `<dt>Insumos</dt><dd>${formatCurrency(supplies)}</dd><dt>Custo do acabamento</dt><dd>${formatCurrency(cost)}</dd>`;
    byId("ftot").textContent = formatCurrency(suggestedPrice);
    byId("fnote").textContent =
      `Peça ${size.name.toLowerCase()} (${size.range}), hora a ${formatCurrency(hourlyRate)} e lucro de ${formatNumber(profitPercent)}%, conforme a calculadora.`;

    lastEstimate = { suggestedPrice, selected, size };
  }

  function addToQuote() {
    if (!lastEstimate || !lastEstimate.selected.length) {
      notify("Marque pelo menos uma etapa.");
      return;
    }
    if (!App.quote) {
      notify("Não foi possível acessar o orçamento.");
      return;
    }
    const { suggestedPrice, selected, size } = lastEstimate;
    App.quote.addItem({
      d: `Acabamento: ${selected.map((step) => step.name.toLowerCase()).join(", ")}`,
      det: `Peça ${size.name.toLowerCase()} (${size.range})`,
      q: 1,
      u: Math.round(suggestedPrice * 100) / 100,
    });
    notify("Adicionado ao orçamento atual, na aba Orçamento.");
  }

  ui.steps.addEventListener("change", () => {
    finishing.on = [...ui.steps.querySelectorAll("input:checked")].map((input) => input.value);
    saveFinishing();
    renderEstimate();
  });
  ui.sizes.addEventListener("click", (event) => {
    const button = event.target.closest("[data-z]");
    if (!button) return;
    finishing.sz = button.dataset.z;
    saveFinishing();
    renderSteps();
    renderEstimate();
  });
  byId("fadd").addEventListener("click", addToQuote);
  events.on("calc:change", renderEstimate);

  renderMaterials();
  renderSteps();
  renderEstimate();
})(window.App);
