/**
 * Comparador de canais de venda.
 *
 * Para cada canal, calcula o preço que mantém o lucro da calculadora
 * ("mesmo lucro") ou o lucro de um preço único ("mesmo preço"), usando as
 * comissões e tarifas de cada plataforma.
 */
(function (App) {
  "use strict";

  const { byId, toAmount, formatCurrency, formatNumber, storage, STORAGE_KEYS, COLORS, events } = App.core;

  const INFINITY = 1e12;

  const DEFAULT_SETTINGS = {
    dir: { pct: 0 },
    mlc: { pct: 12, frete: 0, envio: "coleta", peso: 0 },
    mlp: { pct: 17, frete: 0, envio: "coleta", peso: 0 },
    shp: { cpf: false },
    tik: { frete: true },
    amz: { pct: 12, ind: true },
    modo: "alvo",
    preco: null,
  };

  /*
   * Mercado Livre: custo dos Envios (Full, Coleta e Agências), cobrado em toda
   * venda desde 02/03/2026. Tabela para MercadoLíder, reputação verde ou sem
   * reputação, conferida em out/2026 (Central de Ajuda, artigo 40538).
   * Cada linha é uma faixa de peso do pacote; as colunas seguem ML_PRICE_BANDS.
   */
  const ML_PRICE_BANDS = [0, 19, 49, 79, 100, 120, 150, 200];
  const ML_PRICE_BAND_LABELS = [
    "Até R$ 18,99",
    "R$ 19 a R$ 48,99",
    "R$ 49 a R$ 78,99",
    "R$ 79 a R$ 99,99",
    "R$ 100 a R$ 119,99",
    "R$ 120 a R$ 149,99",
    "R$ 150 a R$ 199,99",
    "A partir de R$ 200",
  ];
  const ML_SHIPPING_TABLE = [
    { label: "Até 0,3 kg", costs: [5.65, 6.85, 8.15, 12.95, 14.95, 16.95, 19.05, 21.65] },
    { label: "0,3 a 0,5 kg", costs: [5.95, 6.95, 8.25, 13.85, 16.15, 18.15, 20.45, 23.25] },
    { label: "0,5 a 1 kg", costs: [6.05, 7.15, 8.45, 14.45, 16.85, 19.05, 21.35, 24.45] },
    { label: "1 a 1,5 kg", costs: [6.15, 7.35, 8.65, 14.75, 17.15, 19.45, 21.75, 25.45] },
    { label: "1,5 a 2 kg", costs: [6.25, 7.45, 8.75, 15.05, 17.65, 19.85, 22.25, 25.55] },
    { label: "2 a 3 kg", costs: [6.35, 8.65, 9.15, 16.45, 19.15, 21.65, 24.35, 27.05] },
    { label: "3 a 4 kg", costs: [6.45, 8.75, 9.75, 17.85, 20.75, 23.35, 26.35, 29.25] },
    { label: "4 a 5 kg", costs: [6.55, 8.85, 10.25, 19.75, 22.85, 26.05, 29.25, 32.45] },
  ];
  /** Envios Flex (entrega própria): custo fixo por unidade abaixo de R$ 79. */
  const ML_FLEX_FEES = [
    { lo: 0, hi: 19, fix: 6.25 },
    { lo: 19, hi: 49, fix: 6.65 },
    { lo: 49, hi: 79, fix: 7.75 },
  ];

  const CHANNELS = [
    { id: "dir", name: "Venda direta", description: "Pix, dinheiro, entrega em mãos ou Instagram" },
    { id: "mlc", name: "Mercado Livre Clássico", description: "Sem parcelamento sem juros", mercadoLivre: true },
    { id: "mlp", name: "Mercado Livre Premium", description: "Até 12x sem juros para o comprador", mercadoLivre: true },
    { id: "shp", name: "Shopee", description: "Comissão por faixa de preço" },
    { id: "tik", name: "TikTok Shop", description: "Venda por vídeos, lives e vitrine" },
    { id: "amz", name: "Amazon", description: "Comissão por categoria" },
  ];

  const BAR_COLORS = { cost: COLORS.teal, fees: COLORS.lilac, taxes: COLORS.orange, profit: COLORS.yellow };
  const NEGATIVE_COLOR = "light-dark(#a3361f,#ff9a7a)";

  /** Junta o salvo com o padrão canal a canal, para campos novos ganharem valor. */
  function loadSettings() {
    const saved = storage.get(STORAGE_KEYS.channels, {});
    const merged = structuredClone(DEFAULT_SETTINGS);
    Object.keys(saved).forEach((key) => {
      const isChannel = merged[key] && typeof merged[key] === "object";
      merged[key] = isChannel ? { ...merged[key], ...saved[key] } : saved[key];
    });
    return merged;
  }
  const settings = loadSettings();
  const saveSettings = () => storage.set(STORAGE_KEYS.channels, settings);

  const ui = {
    grid: byId("cgrid"),
    modes: byId("cmode"),
    priceField: byId("cpWrap"),
    price: byId("cprice"),
    explanation: byId("cexp"),
  };

  /* ---------- Tabelas de taxas ---------- */

  /**
   * Faixas de preço de um canal: em cada faixa [lo, hi) a taxa é
   * `pct × preço + fix`.
   */
  function feeTiers(channel) {
    const config = settings[channel.id];

    if (channel.id === "dir") return [{ lo: 0, hi: INFINITY, pct: toAmount(config.pct) / 100, fix: 0 }];

    if (channel.mercadoLivre) {
      const pct = toAmount(config.pct) / 100;
      if (config.envio === "flex") {
        return [
          ...ML_FLEX_FEES.map((tier) => ({ ...tier, pct })),
          { lo: 79, hi: INFINITY, pct, fix: toAmount(config.frete) },
        ];
      }
      // Coleta, Agências ou Full: custo do envio pela tabela; abaixo de
      // R$ 19 ele é limitado à metade do preço do produto.
      const costs = (ML_SHIPPING_TABLE[config.peso] || ML_SHIPPING_TABLE[0]).costs;
      return ML_PRICE_BANDS.map((lo, index) => ({
        lo,
        hi: ML_PRICE_BANDS[index + 1] ?? INFINITY,
        pct,
        fix: costs[index],
        halfPriceCap: index === 0,
      }));
    }

    if (channel.id === "tik") {
      // Programa de frete: +6% sobre o preço, com teto de R$ 50 por item.
      const shippingCap = 50 / 0.06;
      return config.frete
        ? [
            { lo: 0, hi: 50, pct: 0.16, fix: 4 },
            { lo: 50, hi: shippingCap, pct: 0.12, fix: 6 },
            { lo: shippingCap, hi: INFINITY, pct: 0.06, fix: 56 },
          ]
        : [
            { lo: 0, hi: 50, pct: 0.1, fix: 4 },
            { lo: 50, hi: INFINITY, pct: 0.06, fix: 6 },
          ];
    }

    if (channel.id === "amz") {
      // Comissão mínima de R$ 1; plano Individual soma R$ 2 por item.
      const pct = toAmount(config.pct) / 100 || 0.12;
      const planFee = config.ind ? 2 : 0;
      return [
        { lo: 0, hi: 1 / pct, pct: 0, fix: 1 + planFee },
        { lo: 1 / pct, hi: INFINITY, pct, fix: planFee },
      ];
    }

    // Shopee (tabela de 1º/10/2026); CPF com muitos pedidos paga +R$ 3.
    const cpfFee = config.cpf ? 3 : 0;
    return [
      { lo: 0, hi: 80, pct: 0.2, fix: 4.5 + cpfFee },
      { lo: 80, hi: 100, pct: 0.14, fix: 16 + cpfFee },
      { lo: 100, hi: 200, pct: 0.14, fix: 20 + cpfFee },
      { lo: 200, hi: INFINITY, pct: 0.14, fix: 26 + cpfFee },
    ];
  }

  /** Parte fixa da taxa numa faixa (com o teto de metade do preço, se houver). */
  const tierFixed = (tier, price) => (tier.halfPriceCap ? Math.min(tier.fix, price / 2) : tier.fix);

  function feeAt(tiers, price) {
    const tier = tiers.find((t) => price >= t.lo && price < t.hi) || tiers[tiers.length - 1];
    return tier.pct * price + tierFixed(tier, price);
  }

  /** Menor preço que garante o lucro desejado, testando cada faixa. */
  function solvePrice(tiers, cost, targetProfit, taxRate) {
    let best = null;
    const consider = (price, tier) => {
      if (price < tier.hi && (best === null || price < best)) best = price;
    };
    for (const tier of tiers) {
      const divisor = 1 - tier.pct - taxRate;
      if (divisor <= 0) continue;
      const withFixed = Math.max((cost + targetProfit + tier.fix) / divisor, tier.lo);
      if (!tier.halfPriceCap || tier.fix <= withFixed / 2) consider(withFixed, tier);
      // Com o teto, a taxa fixa vira metade do preço.
      if (tier.halfPriceCap && divisor - 0.5 > 0) {
        const withHalf = Math.max((cost + targetProfit) / (divisor - 0.5), tier.lo);
        if (withHalf / 2 <= tier.fix) consider(withHalf, tier);
      }
    }
    return best;
  }

  /* ---------- Cartões ---------- */

  const numberField = (label, key, attrs, prefix, suffix) =>
    `<label class="f">${label}<div class="in">${prefix ? `<span>${prefix}</span>` : ""}` +
    `<input type="number" ${attrs} data-c="${key}" value="${toAmount(settings[key.split(".")[0]][key.split(".")[1]])}">` +
    `${suffix ? `<span>${suffix}</span>` : ""}</div></label>`;

  const checkboxField = (key, label) => {
    const [channel, field] = key.split(".");
    return `<label class="chk2"><input type="checkbox" data-c="${key}"${settings[channel][field] ? " checked" : ""}> ${label}</label>`;
  };

  const feeTable = (rows) =>
    `<table class="tb">${rows.map(([range, fee]) => `<tr><td>${range}</td><td>${fee}</td></tr>`).join("")}</table>`;

  const selectField = (label, key, options) => {
    const [channel, field] = key.split(".");
    const current = String(settings[channel][field]);
    return (
      `<label class="f">${label}<div class="in"><select data-c="${key}">` +
      options
        .map(
          ([value, text]) => `<option value="${value}"${String(value) === current ? " selected" : ""}>${text}</option>`,
        )
        .join("") +
      `</select></div></label>`
    );
  };

  function mercadoLivreDetails(channel) {
    const config = settings[channel.id];
    const isFlex = config.envio === "flex";
    const shippingRows = (ML_SHIPPING_TABLE[config.peso] || ML_SHIPPING_TABLE[0]).costs.map((cost, index) => [
      ML_PRICE_BAND_LABELS[index],
      `+ ${formatCurrency(cost)}${index === 0 ? " (até metade do preço)" : ""}`,
    ]);
    const flexRows = [
      ["Até R$ 18,99", "+ R$ 6,25"],
      ["R$ 19 a R$ 48,99", "+ R$ 6,65"],
      ["R$ 49 a R$ 78,99", "+ R$ 7,75"],
    ];
    return (
      `<details><summary>Ajustar taxas</summary>` +
      numberField("Comissão da sua categoria", `${channel.id}.pct`, 'min="0" max="30" step="0.5"', "", "%") +
      selectField("Forma de envio", `${channel.id}.envio`, [
        ["coleta", "Coleta, Agência ou Full"],
        ["flex", "Envios Flex (entrega própria)"],
      ]) +
      (isFlex
        ? numberField("Sua entrega a partir de R$ 79", `${channel.id}.frete`, 'min="0" step="0.5"', "R$", "") +
          feeTable(flexRows)
        : selectField(
            "Peso do pacote embalado",
            `${channel.id}.peso`,
            ML_SHIPPING_TABLE.map((row, index) => [index, row.label]),
          ) +
          feeTable(shippingRows) +
          `<p class="ch-hint">Tabela da reputação verde ou conta sem reputação. Use o maior entre o peso real e o cubado (A × L × C ÷ 6.000).</p>`) +
      `</details>`
    );
  }

  function channelDetails(channel) {
    if (channel.id === "dir") {
      return `<details><summary>Ajustar taxa</summary>${numberField("Taxa de pagamento (cartão, link)", "dir.pct", 'min="0" max="30" step="0.1"', "", "%")}</details>`;
    }
    if (channel.mercadoLivre) return mercadoLivreDetails(channel);
    if (channel.id === "tik") {
      return (
        `<details><summary>Ver tabela</summary>` +
        feeTable([
          ["Abaixo de R$ 50", "10% + R$ 4"],
          ["A partir de R$ 50", "6% + R$ 6"],
        ]) +
        checkboxField("tik.frete", "Participo do programa de frete (+ 6%, até R$ 50 por item)") +
        `</details>`
      );
    }
    if (channel.id === "amz") {
      return (
        `<details><summary>Ajustar taxas</summary>` +
        numberField("Comissão da sua categoria", "amz.pct", 'min="8" max="20" step="0.5"', "", "%") +
        checkboxField("amz.ind", "Plano Individual (+ R$ 2 por item, sem mensalidade)") +
        `<p class="ch-hint">Comissão mínima de R$ 1 por item. Frete e logística (DBA ou FBA) não estão incluídos.</p>` +
        `</details>`
      );
    }
    return (
      `<details><summary>Ver tabela</summary>` +
      feeTable([
        ["Até R$ 79,99", "20% + R$ 4,50"],
        ["R$ 80 a R$ 99,99", "14% + R$ 16"],
        ["R$ 100 a R$ 199,99", "14% + R$ 20"],
        ["A partir de R$ 200", "14% + R$ 26"],
      ]) +
      checkboxField("shp.cpf", "Vendo como CPF com mais de 450 pedidos em 90 dias (+ R$ 3 por item)") +
      `</details>`
    );
  }

  function renderCards() {
    ui.grid.innerHTML = CHANNELS.map(
      (channel) =>
        `<article class="ch" id="ch-${channel.id}"><span class="badge" hidden></span><h3>${channel.name}</h3>` +
        `<p class="sub2">${channel.description}</p><div class="pr"><span data-r="pr"></span><small data-r="prs"></small></div>` +
        `<div class="hbar" data-r="bar"></div><dl><dt>Taxas do canal</dt><dd class="neg" data-r="fee"></dd>` +
        `<dt>Impostos</dt><dd class="neg" data-r="imp"></dd><dt>Custo de produção</dt><dd class="neg" data-r="cus"></dd>` +
        `<dt>Lucro líquido</dt><dd class="lu" data-r="lu"></dd></dl>${channelDetails(channel)}</article>`,
    ).join("");
  }

  /* ---------- Cálculo e exibição ---------- */

  const isTargetMode = () => settings.modo === "alvo";

  function computeResults() {
    const snapshot = App.calculator.getSnapshot() || { cost: 0, profitPercent: 100, taxPercent: 0, price: 0 };
    const cost = snapshot.cost || 0;
    const taxRate = toAmount(snapshot.taxPercent) / 100;
    const targetProfit = (cost * toAmount(snapshot.profitPercent)) / 100;

    if (!isTargetMode() && !settings.preco) settings.preco = Math.ceil(snapshot.price || 0);

    const results = CHANNELS.map((channel) => {
      const tiers = feeTiers(channel);
      const price = isTargetMode() ? solvePrice(tiers, cost, targetProfit, taxRate) : toAmount(settings.preco);
      if (price == null) return { channel, price: null };
      const fee = feeAt(tiers, price);
      const taxes = price * taxRate;
      return { channel, price, fee, taxes, profit: price - fee - taxes - cost };
    });
    return { results, cost, targetProfit };
  }

  function pickBest(results) {
    const valid = results.filter((result) => result.price != null && result.price > 0);
    if (!valid.length) return null;
    return isTargetMode()
      ? valid.reduce((best, result) => (result.price < best.price ? result : best))
      : valid.reduce((best, result) => (result.profit > best.profit ? result : best));
  }

  function render() {
    const { results, cost, targetProfit } = computeResults();
    const best = pickBest(results);

    if (document.activeElement !== ui.price) ui.price.value = settings.preco || "";
    ui.explanation.textContent = isTargetMode()
      ? `Preço que cada canal precisa cobrar para você manter o lucro de ${formatCurrency(targetProfit)} por peça, o mesmo da calculadora.`
      : "Quanto sobra em cada canal vendendo todos pelo mesmo preço.";

    results.forEach((result) => renderCard(result, result === best, cost));
  }

  function renderCard(result, isBest, cost) {
    const card = byId(`ch-${result.channel.id}`);
    const field = (name) => card.querySelector(`[data-r=${name}]`);
    const badge = card.querySelector(".badge");

    card.classList.toggle("best", isBest);
    badge.hidden = !isBest;
    badge.textContent = isTargetMode() ? "Preço mais competitivo" : "Maior lucro";

    if (result.price == null || !(result.price > 0)) {
      field("pr").textContent = "–";
      field("prs").textContent = "Informe um preço";
      ["fee", "imp", "cus", "lu"].forEach((name) => (field(name).textContent = "–"));
      field("bar").innerHTML = "";
      return;
    }

    field("pr").textContent = formatCurrency(result.price);
    field("prs").textContent = isTargetMode()
      ? `taxas somam ${formatNumber((result.fee / result.price) * 100, 1)}% do preço`
      : `margem de ${formatNumber((result.profit / result.price) * 100, 1)}%`;
    field("fee").textContent = `− ${formatCurrency(result.fee)}`;
    field("imp").textContent = `− ${formatCurrency(result.taxes)}`;
    field("cus").textContent = `− ${formatCurrency(cost)}`;
    field("lu").textContent = formatCurrency(result.profit);
    field("lu").style.color = result.profit < 0 ? NEGATIVE_COLOR : "";

    const segments = [
      [cost, BAR_COLORS.cost],
      [result.fee, BAR_COLORS.fees],
      [result.taxes, BAR_COLORS.taxes],
      [Math.max(result.profit, 0), BAR_COLORS.profit],
    ];
    const total = segments.reduce((sum, [amount]) => sum + amount, 0) || 1;
    field("bar").innerHTML = segments
      .map(
        ([amount, color]) => `<i style="width:${((amount / total) * 100).toFixed(2)}%;background-color:${color}"></i>`,
      )
      .join("");
  }

  function setMode(mode) {
    settings.modo = mode;
    ui.modes
      .querySelectorAll("button")
      .forEach((button) => button.setAttribute("aria-pressed", button.dataset.m === mode));
    ui.priceField.hidden = mode !== "preco";
    render();
    saveSettings();
  }

  /** Atualiza uma configuração "canal.campo" vinda de um input dos cartões. */
  function updateSetting(input) {
    const [channel, field] = input.dataset.c.split(".");
    let value = input.type === "checkbox" ? input.checked : input.value;
    if (field === "peso") value = Number(value);
    settings[channel][field] = value;
    saveSettings();
    // Trocar envio ou peso muda a tabela mostrada no cartão.
    if (input.tagName === "SELECT") refreshDetails(channel);
    render();
  }

  /** Redesenha o bloco de ajustes de um canal, mantendo-o aberto. */
  function refreshDetails(channelId) {
    const channel = CHANNELS.find((item) => item.id === channelId);
    const current = byId(`ch-${channelId}`).querySelector("details");
    const wrapper = document.createElement("div");
    wrapper.innerHTML = channelDetails(channel);
    const next = wrapper.firstElementChild;
    next.open = current.open;
    current.replaceWith(next);
  }

  /* ---------- Eventos ---------- */

  ui.modes.addEventListener("click", (event) => {
    const button = event.target.closest("[data-m]");
    if (button) setMode(button.dataset.m);
  });
  ui.price.addEventListener("input", (event) => {
    settings.preco = toAmount(event.target.value);
    saveSettings();
    render();
  });
  // Campos de número atualizam enquanto digita; caixas e listas, ao mudar.
  const updatesOnChange = (input) => input.type === "checkbox" || input.tagName === "SELECT";
  ui.grid.addEventListener("input", (event) => {
    if (event.target.dataset.c && !updatesOnChange(event.target)) updateSetting(event.target);
  });
  ui.grid.addEventListener("change", (event) => {
    if (event.target.dataset.c && updatesOnChange(event.target)) updateSetting(event.target);
  });
  events.on("calc:change", render);

  renderCards();
  setMode(settings.modo);
})(window.App);
