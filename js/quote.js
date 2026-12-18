/**
 * Gerador de orçamento.
 *
 * Mantém a marca e o orçamento em edição no navegador, mostra a prévia da
 * folha, monta a mensagem do WhatsApp, guarda os orçamentos recentes e gera
 * o PDF (desenhado em `App.quotePdf`).
 */
(function (App) {
  "use strict";

  const {
    byId,
    escapeHtml,
    createFlash,
    toAmount,
    formatCurrency,
    padNumber,
    toFileName,
    toIsoDate,
    parseIsoDate,
    formatDate,
    today,
    storage,
    STORAGE_KEYS,
    COLORS,
    ACCENT_CYCLE,
    textColorOn,
    events,
    loadJsPdf,
    savePdf,
  } = App.core;

  const PAYMENT_METHODS = ["Pix", "Cartão de crédito", "Cartão de débito", "Dinheiro", "Boleto"];
  const DEFAULT_NOTES =
    "Peças impressas em 3D podem apresentar leves linhas de camada, característica do processo. As cores podem variar um pouco conforme o lote do filamento.";
  const MAX_RECENT = 30;
  const LOGO_MAX_PX = 320;
  const DAY_MS = 864e5;

  const DEFAULT_BRAND = {
    nome: "Entretraço",
    slogan: "Peças sob medida em impressão 3D",
    cor: COLORS.yellow,
    whats: "",
    email: "",
    insta: "",
    cidade: "",
    doc: "",
    logo: null,
    lw: 0,
    lh: 0,
  };

  const emptyItem = () => ({ d: "", det: "", q: 1, u: 0 });

  const ui = {
    form: byId("oform"),
    items: byId("items"),
    payments: byId("pags"),
    paper: byId("paper"),
    whatsapp: byId("oWa"),
    recent: byId("recent"),
    logoPreview: byId("logoPrev"),
    logoRemove: byId("bLogoRm"),
    brandSummary: byId("brandSum"),
  };
  const notify = createFlash(byId("oMsg"));

  /* ---------- Estado ---------- */

  let brand = { ...DEFAULT_BRAND, ...storage.get(STORAGE_KEYS.brand, {}) };
  // Migração: a cor padrão antiga (dourado) vira o amarelo atual.
  // Migração: o nome padrão antigo da loja vira "Entretraço".
  if (!brand.mEnt) {
    if (brand.nome === "Camada Estúdio 3D") brand.nome = DEFAULT_BRAND.nome;
    brand.mEnt = 1;
    storage.set(STORAGE_KEYS.brand, brand);
  }
  if (!brand.mOf) {
    if ((brand.cor || "").toLowerCase() === "#c99a2e") brand.cor = COLORS.yellow;
    brand.mOf = 1;
    storage.set(STORAGE_KEYS.brand, brand);
  }

  function nextQuoteNumber() {
    const sequence = storage.get(STORAGE_KEYS.quoteSequence, 0) + 1;
    storage.set(STORAGE_KEYS.quoteSequence, sequence);
    return `${today().getFullYear()}-${padNumber(sequence, 4)}`;
  }

  function newQuote() {
    return {
      m7: 1,
      num: nextQuoteNumber(),
      data: toIsoDate(today()),
      val: "7",
      cli: "",
      tel: "",
      itens: [emptyItem()],
      desc: 0,
      dtipo: "%",
      frete: 0,
      sinal: 50,
      prazo: 7,
      pag: ["Pix", "Cartão de crédito"],
      obs: DEFAULT_NOTES,
    };
  }

  let quote = storage.get(STORAGE_KEYS.quoteDraft, null) || newQuote();
  // Migração: prazo padrão passou de 5 para 7 dias úteis.
  if (!quote.m7) {
    if (+quote.prazo === 5) quote.prazo = 7;
    quote.m7 = 1;
    storage.set(STORAGE_KEYS.quoteDraft, quote);
  }
  let recentQuotes = storage.get(STORAGE_KEYS.recentQuotes, []);

  const saveQuote = () => storage.set(STORAGE_KEYS.quoteDraft, quote);
  function saveBrand() {
    if (!storage.set(STORAGE_KEYS.brand, brand)) {
      notify("Não foi possível salvar a logo neste navegador. Tente uma imagem menor.");
    }
  }

  /* ---------- Cálculos ---------- */

  const filledItems = () => quote.itens.filter((item) => (item.d || "").trim() || toAmount(item.u) > 0);
  const itemTotal = (item) => toAmount(item.q) * toAmount(item.u);

  function computeTotals() {
    const subtotal = quote.itens.reduce((sum, item) => sum + itemTotal(item), 0);
    const discount = Math.min(
      quote.dtipo === "%" ? (subtotal * toAmount(quote.desc)) / 100 : toAmount(quote.desc),
      subtotal,
    );
    const shipping = toAmount(quote.frete);
    const total = subtotal - discount + shipping;
    const downPayment = (total * Math.min(toAmount(quote.sinal), 100)) / 100;
    const validUntil = new Date(parseIsoDate(quote.data).getTime() + toAmount(quote.val) * DAY_MS);
    return { subtotal, discount, shipping, total, downPayment, validUntil };
  }

  /** Contatos da marca, na ordem em que aparecem no rodapé. */
  const brandContacts = () =>
    [
      brand.whats && `WhatsApp ${brand.whats}`,
      brand.email,
      brand.insta,
      brand.cidade,
      brand.doc && `CNPJ/CPF ${brand.doc}`,
    ].filter(Boolean);

  const paymentText = (fallback) => (quote.pag.length ? quote.pag.join(", ") : fallback);
  const discountLabel = () => `Desconto${quote.dtipo === "%" ? ` (${toAmount(quote.desc)}%)` : ""}`;

  /* ---------- Formulário ---------- */

  function fillForm() {
    ui.form.querySelectorAll("[data-k]").forEach((input) => (input.value = quote[input.dataset.k] ?? ""));
    ui.form.querySelectorAll("[data-b]").forEach((input) => (input.value = brand[input.dataset.b] ?? ""));
    ui.payments.innerHTML = PAYMENT_METHODS.map(
      (method) =>
        `<label><input type="checkbox" value="${method}"${quote.pag.includes(method) ? " checked" : ""}> ${method}</label>`,
    ).join("");
    renderItems();
    renderBrandSummary();
  }

  function renderItems() {
    ui.items.innerHTML = quote.itens
      .map(
        (item, index) =>
          `<div class="it" data-i="${index}"><div class="dd">` +
          `<label class="f">Descrição<input data-f="d" value="${escapeHtml(item.d)}" placeholder="Ex.: Vaso geométrico 15 cm"></label>` +
          `<label class="f">Material e cor<input data-f="det" value="${escapeHtml(item.det)}" placeholder="Ex.: PLA preto fosco"></label></div>` +
          `<label class="f q">Qtd<input type="number" min="1" step="1" data-f="q" value="${escapeHtml(item.q)}"></label>` +
          `<label class="f">Valor unit. (R$)<input type="number" min="0" step="0.5" data-f="u" value="${escapeHtml(item.u)}"></label>` +
          `<button class="x" data-rm="${index}" aria-label="Remover item">×</button></div>`,
      )
      .join("");
  }

  function renderBrandSummary() {
    ui.logoPreview.hidden = !brand.logo;
    ui.logoRemove.hidden = !brand.logo;
    if (brand.logo) ui.logoPreview.src = brand.logo;
    ui.brandSummary.textContent = brand.nome || "";
  }

  /* ---------- Prévia da folha ---------- */

  const LAYER_LOGO =
    `<svg width="44" height="44" viewBox="0 0 26 26" aria-hidden="true">` +
    `<rect x="3" y="19" width="20" height="4" fill="#111"/><rect x="5" y="14" width="16" height="4" fill="#FF5A36"/>` +
    `<rect x="7" y="9" width="12" height="4" fill="#2EC4B6"/><rect x="9" y="4" width="8" height="4" fill="#fff"/></svg>`;

  function renderPreview() {
    const totals = computeTotals();
    const brandColor = brand.cor || COLORS.yellow;
    const items = filledItems();
    ui.paper.style.setProperty("--bc", brandColor);
    ui.paper.style.setProperty("--bt", textColorOn(brandColor));

    const header =
      `<header class="pp-h"><div class="pb">${brand.logo ? `<img src="${brand.logo}" alt="">` : LAYER_LOGO}` +
      `<div><b>${escapeHtml(brand.nome || "Sua marca")}</b><small>${escapeHtml(brand.slogan)}</small></div></div>` +
      `<div class="pn"><span>Orçamento</span><b>nº ${escapeHtml(quote.num)} · ${formatDate(parseIsoDate(quote.data))}</b></div></header>`;

    const meta =
      `<div class="pmeta"><div><small>Para</small><b>${escapeHtml(quote.cli || "Nome do cliente")}</b><span>${escapeHtml(quote.tel)}</span></div>` +
      `<div><small>Válido até</small><b>${formatDate(totals.validUntil)}</b></div>` +
      `<div><small>Produção</small><b>${toAmount(quote.prazo)} dias úteis</b></div></div>`;

    const rows = items.length
      ? items
          .map(
            (item, index) =>
              `<tr><td><b><span class="dot" style="background:${ACCENT_CYCLE[index % ACCENT_CYCLE.length]}"></span>${escapeHtml(item.d || "Item")}</b>` +
              `${item.det ? `<small>${escapeHtml(item.det)}</small>` : ""}</td>` +
              `<td class="n">${toAmount(item.q)}</td><td class="n">${formatCurrency(toAmount(item.u))}</td>` +
              `<td class="n"><b>${formatCurrency(itemTotal(item))}</b></td></tr>`,
          )
          .join("")
      : `<tr class="emp"><td colspan="4">Adicione itens ao orçamento</td></tr>`;
    const table =
      `<div class="ptw"><table class="pt"><thead><tr><th>Item</th><th class="n">Qtd</th><th class="n">Unitário</th>` +
      `<th class="n">Total</th></tr></thead><tbody>${rows}</tbody></table></div>`;

    const conditions =
      `<div class="pcond">` +
      (toAmount(quote.sinal)
        ? `<div><span class="pl" style="background:${COLORS.yellow}">Entrada</span>${toAmount(quote.sinal)}% (${formatCurrency(totals.downPayment)}) para iniciar a produção</div>`
        : "") +
      `<div><span class="pl" style="background:${COLORS.teal}">Pagamento</span>${escapeHtml(paymentText("A combinar"))}</div>` +
      `<div><span class="pl" style="background:${COLORS.pink}">Prazo</span>${toAmount(quote.prazo)} dias úteis após a confirmação</div>` +
      `${quote.obs ? `<p>${escapeHtml(quote.obs)}</p>` : ""}</div>`;

    const totalsBlock =
      `<div class="ptot"><div><span>Subtotal</span><span>${formatCurrency(totals.subtotal)}</span></div>` +
      (totals.discount
        ? `<div><span>${discountLabel()}</span><span>− ${formatCurrency(totals.discount)}</span></div>`
        : "") +
      (totals.shipping ? `<div><span>Frete</span><span>${formatCurrency(totals.shipping)}</span></div>` : "") +
      `<div class="tt"><span>Total</span><span>${formatCurrency(totals.total)}</span></div></div>`;

    const contacts = brandContacts().join("  ·  ") || "Adicione seus contatos em Sua marca";
    const footer =
      `<div class="pstripe" aria-hidden="true">${ACCENT_CYCLE.map((color) => `<i style="background:${color}"></i>`).join("")}</div>` +
      `<div class="pf"><b>Obrigado pela preferência!</b><span>${escapeHtml(contacts)}</span></div>`;

    ui.paper.innerHTML = `${header}\n<div class="pp-b">${meta}\n${table}\n<div class="pbot">${conditions}\n${totalsBlock}</div></div>\n${footer}`;
    ui.whatsapp.href = whatsappLink();
  }

  /* ---------- WhatsApp e texto ---------- */

  function messageText() {
    const totals = computeTotals();
    const firstName = quote.cli ? quote.cli.split(" ")[0] : "";
    const lines = [
      `*Orçamento nº ${quote.num}${brand.nome ? ` – ${brand.nome}` : ""}*`,
      "",
      firstName ? `Olá, ${firstName}! Segue o seu orçamento:` : "Olá! Segue o seu orçamento:",
      "",
    ];
    filledItems().forEach((item) =>
      lines.push(
        `• ${toAmount(item.q)}x ${item.d || "Item"}${item.det ? ` (${item.det})` : ""} – ${formatCurrency(itemTotal(item))}`,
      ),
    );
    lines.push("", `Subtotal: ${formatCurrency(totals.subtotal)}`);
    if (totals.discount) lines.push(`Desconto: − ${formatCurrency(totals.discount)}`);
    if (totals.shipping) lines.push(`Frete: ${formatCurrency(totals.shipping)}`);
    lines.push(`*Total: ${formatCurrency(totals.total)}*`, "");
    if (toAmount(quote.sinal)) {
      lines.push(`Entrada: ${toAmount(quote.sinal)}% (${formatCurrency(totals.downPayment)}) para iniciar a produção`);
    }
    lines.push(
      `Prazo: ${toAmount(quote.prazo)} dias úteis após a confirmação`,
      `Pagamento: ${paymentText("a combinar")}`,
      `Válido até ${formatDate(totals.validUntil)}`,
    );
    if (quote.obs) lines.push("", quote.obs);
    return lines.join("\n");
  }

  function whatsappLink() {
    let phone = (quote.tel || "").replace(/\D/g, "");
    if (phone.length === 10 || phone.length === 11) phone = `55${phone}`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(messageText())}`;
  }

  /* ---------- Orçamentos recentes ---------- */

  const clone = (value) => JSON.parse(JSON.stringify(value));

  function rememberQuote() {
    const entry = { num: quote.num, cli: quote.cli, total: computeTotals().total, data: quote.data, o: clone(quote) };
    recentQuotes = [entry, ...recentQuotes.filter((recent) => recent.num !== quote.num)].slice(0, MAX_RECENT);
    storage.set(STORAGE_KEYS.recentQuotes, recentQuotes);
    renderRecent();
  }

  function renderRecent() {
    ui.recent.innerHTML = recentQuotes.length
      ? recentQuotes
          .map(
            (recent, index) =>
              `<li><div><b>nº ${escapeHtml(recent.num)}</b> · ${escapeHtml(recent.cli || "Sem nome")}` +
              `<small>${formatDate(parseIsoDate(recent.data))} · ${formatCurrency(recent.total)}</small></div>` +
              `<button data-open="${index}">Abrir</button><button data-del="${index}" aria-label="Excluir">Excluir</button></li>`,
          )
          .join("")
      : `<li style="display:block;color:var(--mute)">Os orçamentos enviados ou baixados aparecem aqui.</li>`;
  }

  /* ---------- Itens ---------- */

  /** Adiciona um item, reaproveitando a última linha se ela estiver vazia. */
  function addItem(item) {
    const lastIndex = quote.itens.length - 1;
    const last = quote.itens[lastIndex];
    if (last && !last.d && !toAmount(last.u)) quote.itens[lastIndex] = item;
    else quote.itens.push(item);
    saveQuote();
    renderItems();
    renderPreview();
  }

  function addItemFromCalculator() {
    const snapshot = App.calculator.getSnapshot();
    if (!snapshot || !snapshot.price) {
      notify("Faça um cálculo na aba Calculadora primeiro.");
      return;
    }
    const hours = Math.floor(snapshot.printHours);
    const minutes = Math.round((snapshot.printHours - hours) * 60);
    addItem({
      d: snapshot.partName || "Peça impressa em 3D",
      det: [snapshot.material, `${snapshot.grams} g`, `${hours}h${padNumber(minutes)} de impressão`]
        .filter(Boolean)
        .join(" · "),
      q: 1,
      u: Math.round(snapshot.price * 100) / 100,
    });
    notify("Item adicionado com o preço da calculadora. Ajuste a descrição.");
  }

  /* ---------- Logo ---------- */

  function loadLogo(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, LOGO_MAX_PX / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        brand.logo = canvas.toDataURL("image/png");
        brand.lw = canvas.width;
        brand.lh = canvas.height;
        saveBrand();
        renderBrandSummary();
        renderPreview();
      };
      image.onerror = () => notify("Não foi possível ler essa imagem.");
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  /* ---------- Eventos ---------- */

  const checkedPayments = () => [...ui.payments.querySelectorAll("input:checked")].map((input) => input.value);

  ui.form.addEventListener("input", (event) => {
    const input = event.target;
    if (input.dataset.k) {
      quote[input.dataset.k] = input.value;
      saveQuote();
    } else if (input.dataset.b) {
      brand[input.dataset.b] = input.value;
      saveBrand();
      renderBrandSummary();
    } else if (input.dataset.f) {
      const index = +input.closest("[data-i]").dataset.i;
      quote.itens[index][input.dataset.f] = input.value;
      saveQuote();
    } else if (input.closest("#pags")) {
      quote.pag = checkedPayments();
      saveQuote();
    }
    renderPreview();
  });

  ui.items.addEventListener("click", (event) => {
    const button = event.target.closest("[data-rm]");
    if (!button) return;
    quote.itens.splice(+button.dataset.rm, 1);
    if (!quote.itens.length) quote.itens.push(emptyItem());
    saveQuote();
    renderItems();
    renderPreview();
  });

  byId("addItem").addEventListener("click", () => {
    quote.itens.push(emptyItem());
    saveQuote();
    renderItems();
    renderPreview();
    const descriptions = ui.items.querySelectorAll('[data-f="d"]');
    descriptions[descriptions.length - 1].focus();
  });

  byId("addCalc").addEventListener("click", addItemFromCalculator);

  ui.recent.addEventListener("click", (event) => {
    const openButton = event.target.closest("[data-open]");
    const deleteButton = event.target.closest("[data-del]");
    if (openButton) {
      quote = clone(recentQuotes[+openButton.dataset.open].o);
      saveQuote();
      fillForm();
      renderPreview();
      window.scrollTo({ top: 0 });
      notify(`Orçamento nº ${quote.num} aberto.`);
    }
    if (deleteButton) {
      recentQuotes.splice(+deleteButton.dataset.del, 1);
      storage.set(STORAGE_KEYS.recentQuotes, recentQuotes);
      renderRecent();
    }
  });

  byId("oNovo").addEventListener("click", () => {
    if (filledItems().length) rememberQuote();
    quote = newQuote();
    saveQuote();
    fillForm();
    renderPreview();
    notify(`Novo orçamento nº ${quote.num}.`);
  });

  byId("bLogo").addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (file) loadLogo(file);
    event.target.value = "";
  });

  ui.logoRemove.addEventListener("click", () => {
    brand.logo = null;
    saveBrand();
    renderBrandSummary();
    renderPreview();
  });

  ui.whatsapp.addEventListener("click", (event) => {
    if (!filledItems().length) {
      event.preventDefault();
      notify("Adicione pelo menos um item antes de enviar.");
      return;
    }
    rememberQuote();
  });

  byId("oCopy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(messageText());
      notify("Texto copiado. É só colar na conversa.");
      rememberQuote();
    } catch {
      notify("Não foi possível copiar aqui.");
    }
  });

  byId("oPdf").addEventListener("click", () => {
    if (!filledItems().length) {
      notify("Adicione pelo menos um item antes de gerar o PDF.");
      return;
    }
    savePdf({
      fileName: toFileName(`Orcamento ${quote.num} ${quote.cli}`),
      build: () =>
        App.quotePdf.build({
          quote,
          brand,
          totals: computeTotals(),
          items: filledItems(),
          contacts: brandContacts(),
          paymentText: paymentText("A combinar"),
          discountLabel: discountLabel(),
        }),
      notify,
      onSaved: rememberQuote,
    });
  });

  // Ao abrir a aba, já carrega a biblioteca de PDF para o clique ser rápido.
  events.on("route:change", (view) => {
    if (view === "orc") loadJsPdf().catch(() => {});
  });

  fillForm();
  renderPreview();
  renderRecent();

  App.quote = { addItem };
})(window.App);
