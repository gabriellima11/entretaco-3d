/**
 * Cartão de cuidados da peça.
 *
 * Desenha o cartão num <canvas> (pré-visualização e PDF usam o mesmo
 * desenho), gera um PDF A4 com vários cartões para recortar e um texto para
 * enviar ao cliente. Usa a marca configurada no Orçamento.
 */
(function (App) {
  "use strict";

  const {
    byId,
    escapeHtml,
    toAmount,
    toFileName,
    storage,
    STORAGE_KEYS,
    COLORS,
    ACCENT_CYCLE,
    textColorOn,
    roundedRectPath,
    wrapText,
    createFlash,
    events,
    savePdf,
  } = App.core;

  /* ---------- Conteúdo ---------- */

  /** Ícones de traço em grade 24×24 (Path2D). */
  const ICONS = {
    sun: "M12 7.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM12 1.5v2.5M12 20v2.5M1.5 12H4M20 12h2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8",
    drop: "M12 2.8C9.2 7 6.2 10.3 6.2 14.2a5.8 5.8 0 0011.6 0c0-3.9-3-7.2-5.8-11.4zM9.3 14.5a2.8 2.8 0 002.7 2.8",
    dish: "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 8a4 4 0 100 8 4 4 0 000-8zM3.5 3.5l17 17",
    bottle: "M10 2h4v3.2l2.2 3V20a2 2 0 01-2 2H9.8a2 2 0 01-2-2V8.2l2.2-3zM3.5 3.5l17 17",
    sponge: "M4 8.5c2-1.5 14-1.5 16 0v7c-2 1.5-14 1.5-16 0zM3.5 3.5l17 17",
    food: "M7 2.5v6.5a2 2 0 002 2v10.5M5 2.5V7M9 2.5V7M16.5 2.5c-2.2 2.2-2.2 6.3 0 8.5v10.5M3.5 3.5l17 17",
    kid: "M12 3a3 3 0 100 6 3 3 0 000-6zM6.5 21v-4.5a5.5 5.5 0 0111 0V21",
    brush:
      "M19.5 2.5l2 2-9.2 9.2-2-2zM10 13c-2.8 0-4.6 1.9-4.6 4.6 0 1.1-.8 2-1.9 2 2 2 6.6 1.8 8.3-.6 1.2-1.7 1-3.8-1.8-6z",
    cloud:
      "M7 17.5h10a4 4 0 00.3-8 6 6 0 00-11.6 1.6A3.3 3.3 0 007 17.5zM8 20.5l-.8 1.5M12 20.5l-.8 1.5M16 20.5l-.8 1.5",
    flex: "M2.5 12c3.2-6.5 6.3-6.5 9.5 0s6.3 6.5 9.5 0",
    therm: "M10 14.2V4.5a2 2 0 014 0v9.7a4.2 4.2 0 11-4 0zM12 11v6",
  };

  /** Cuidados por material: [ícone, título, detalhe]. */
  const CARE_BY_MATERIAL = {
    PLA: [
      ["sun", "Longe do sol forte", "Nada de carro fechado: amolece a 55 °C"],
      ["drop", "Pano úmido e sabão neutro", "É tudo o que precisa"],
      ["dish", "Lava-louças, não", "Nem água quente"],
      ["bottle", "Sem álcool ou solvente", "Podem manchar a peça"],
    ],
    PETG: [
      ["drop", "Pode lavar", "Água fria e sabão neutro"],
      ["therm", "Calor só até 75 °C", "Umidade ela aguenta"],
      ["dish", "Lava-louças, não", "Melhor lavar à mão"],
      ["sponge", "Nada de esponja áspera", "Risca o brilho"],
    ],
    TPU: [
      ["drop", "Água e sabão neutro", "Seque bem antes de usar"],
      ["flex", "Pode dobrar à vontade", "Só não estique demais"],
      ["sun", "Longe de calor forte", "E de óleos e solventes"],
    ],
    ABS: [
      ["drop", "Pano úmido e sabão neutro", "É tudo o que precisa"],
      ["therm", "Aguenta até 95 °C", "Mas sol direto desbota"],
      ["bottle", "Acetona? Jamais", "Dissolve o material"],
      ["dish", "Lava-louças, não", "Melhor lavar à mão"],
    ],
    ASA: [
      ["cloud", "Sol e chuva? Tranquilo", "Feita para uso externo"],
      ["drop", "Pano úmido e sabão neutro", "É tudo o que precisa"],
      ["bottle", "Acetona? Jamais", "Nem removedor ou solvente"],
      ["therm", "Aguenta até 95 °C", "Calor não assusta"],
    ],
  };

  /** Avisos opcionais; a chave é o id do checkbox no formulário. */
  const EXTRA_NOTES = {
    ccpint: ["brush", "Pintada à mão", "Limpe sem esfregar"],
    ccali: ["food", "Não é para alimentos", "Nem para bebidas"],
    cckid: ["kid", "Tem partes pequenas", "Longe de menores de 3 anos"],
    ccext: ["cloud", "Vai ficar ao ar livre?", "Limpe de vez em quando"],
  };

  const FIELD_TO_STATE = { ccmat: "mat", ccsz: "sz", ccnome: "nome", ccmsg: "msg", ccqtd: "qtd" };

  const state = Object.assign(
    {
      mat: "PLA",
      sz: "a7",
      nome: "",
      ccpint: false,
      ccali: true,
      cckid: false,
      ccext: false,
      msg: "Obrigado pela compra!",
      qtd: 8,
    },
    storage.get(STORAGE_KEYS.careCard, {}),
  );

  /* ---------- Desenho ---------- */

  const FONT_DISPLAY = "'Space Grotesk', Arial, sans-serif";
  const FONT_TEXT = "Inter, Arial, sans-serif";
  const INK = COLORS.ink;
  const MUTED = "#555";
  const CONTACT_SEPARATOR = "  ·  ";
  const PREVIEW_SCALE = 8;
  const PDF_SCALE = 12;
  const MAX_PDF_CARDS = 200;

  /** Tamanho do cartão em mm. */
  const cardSize = () => (state.sz === "a6" ? { width: 148, height: 105 } : { width: 105, height: 74.25 });

  const loadBrand = () =>
    Object.assign(
      { nome: "Sua marca", cor: COLORS.yellow, whats: "", insta: "", email: "", logo: null, lw: 0, lh: 0 },
      storage.get(STORAGE_KEYS.brand, {}),
    );

  function careItems() {
    const items = [...(CARE_BY_MATERIAL[state.mat] || CARE_BY_MATERIAL.PLA)];
    Object.keys(EXTRA_NOTES).forEach((key) => {
      if (state[key]) items.push(EXTRA_NOTES[key]);
    });
    return items;
  }

  const contactParts = (brand) =>
    [brand.nome, brand.whats && `WhatsApp ${brand.whats}`, brand.insta || (!brand.whats && brand.email)].filter(
      Boolean,
    );

  /* A logo é carregada uma vez e o cartão é redesenhado quando fica pronta. */
  let logoImage = null;
  let logoSource = null;
  function ensureLogo(brand) {
    if (brand.logo === logoSource) return;
    logoSource = brand.logo;
    logoImage = null;
    if (!brand.logo) return;
    const image = new Image();
    image.onload = () => {
      logoImage = image;
      render();
    };
    image.src = brand.logo;
  }

  /** Reduz a fonte até o texto caber em `maxWidth`. */
  function fitFont(ctx, text, { weight, family, size, min, step, maxWidth }) {
    let current = size;
    ctx.font = `${weight} ${current}px ${family}`;
    while (ctx.measureText(text).width > maxWidth && current > min) {
      current *= step;
      ctx.font = `${weight} ${current}px ${family}`;
    }
    return current;
  }

  function strokeOutline(ctx, width) {
    ctx.lineWidth = width;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  /** Desenha o cartão no canvas, com `scale` pixels por mm. */
  function paint(canvas, scale) {
    const size = cardSize();
    const width = Math.round(size.width * scale);
    const height = Math.round(size.height * scale);
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    const unit = width / 105;
    const brand = loadBrand();
    const brandColor = brand.cor || COLORS.yellow;
    const brandTextColor = textColorOn(brandColor) === "#ffffff" ? "#ffffff" : INK;
    const stripeHeight = 1.6 * unit;
    const sideWidth = Math.round(width * 0.3);

    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);

    drawSidePanel();
    const right = { x: sideWidth + 6 * unit, width: width - sideWidth - 6 * unit - 5.5 * unit };
    const listTop = drawTitle(right);
    drawCareList(right, listTop);
    drawFooter(right);
    drawColorStripe();

    /* Faixa lateral com a cor da marca, logo, material e torre de camadas. */
    function drawSidePanel() {
      ctx.fillStyle = brandColor;
      ctx.fillRect(0, 0, sideWidth, height - stripeHeight);
      ctx.fillStyle = INK;
      ctx.fillRect(sideWidth - 0.35 * unit, 0, 0.7 * unit, height - stripeHeight);

      const logoSize = 11 * unit;
      const logoX = 5 * unit;
      const logoY = 5 * unit;
      if (logoImage) {
        const plateWidth = logoSize * 1.6;
        roundedRectPath(ctx, logoX, logoY, plateWidth, logoSize, 1.6 * unit);
        ctx.fillStyle = "#fff";
        ctx.fill();
        strokeOutline(ctx, 0.5 * unit);
        const fit = Math.min((plateWidth * 0.84) / logoImage.width, (logoSize * 0.8) / logoImage.height);
        const imageWidth = logoImage.width * fit;
        const imageHeight = logoImage.height * fit;
        ctx.drawImage(
          logoImage,
          logoX + (plateWidth - imageWidth) / 2,
          logoY + (logoSize - imageHeight) / 2,
          imageWidth,
          imageHeight,
        );
      } else {
        roundedRectPath(ctx, logoX, logoY, logoSize, logoSize, 2 * unit);
        ctx.fillStyle = "#fff";
        ctx.fill();
        strokeOutline(ctx, 0.5 * unit);
        const layerScale = (logoSize * 0.78) / 26;
        const originX = logoX + logoSize * 0.11;
        const originY = logoY + logoSize * 0.11;
        [
          [3, 19, 20, INK],
          [5, 14, 16, COLORS.orange],
          [7, 9, 12, COLORS.teal],
          [9, 4, 8, COLORS.yellow],
        ].forEach(([left, top, layerWidth, color]) => {
          ctx.fillStyle = color;
          ctx.fillRect(
            originX + left * layerScale,
            originY + top * layerScale,
            layerWidth * layerScale,
            4 * layerScale,
          );
        });
      }

      ctx.fillStyle = brandTextColor;
      ctx.font = `600 ${3 * unit}px ${FONT_TEXT}`;
      ctx.fillText("feita em", logoX, 24.5 * unit);
      const materialSize = fitFont(ctx, state.mat, {
        weight: 700,
        family: FONT_DISPLAY,
        size: 13.5 * unit,
        min: 5 * unit,
        step: 0.92,
        maxWidth: sideWidth - 9 * unit,
      });
      ctx.fillText(state.mat, logoX - 0.3 * unit, 24.5 * unit + materialSize * 0.92);

      const baseY = height - stripeHeight - 6 * unit;
      const baseWidth = sideWidth - 9 * unit;
      ctx.fillStyle = INK;
      roundedRectPath(ctx, 4.5 * unit, baseY, baseWidth, 1.4 * unit, 0.6 * unit);
      ctx.fill();
      [
        [COLORS.teal, 0.82],
        [COLORS.orange, 0.68],
        [COLORS.pink, 0.54],
        [COLORS.lilac, 0.4],
      ].forEach(([color, ratio], index) => {
        const layerWidth = baseWidth * ratio;
        const layerY = baseY - (index + 1) * 4.2 * unit;
        roundedRectPath(ctx, 4.5 * unit + (baseWidth - layerWidth) / 2, layerY, layerWidth, 3.4 * unit, 0.9 * unit);
        ctx.fillStyle = color;
        ctx.fill();
        strokeOutline(ctx, 0.35 * unit);
      });
    }

    /** Título e nome da peça; devolve onde a lista começa. */
    function drawTitle(area) {
      const title = "Cuide bem de mim";
      ctx.fillStyle = INK;
      const titleSize = fitFont(ctx, title, {
        weight: 700,
        family: FONT_DISPLAY,
        size: 6.6 * unit,
        min: 3 * unit,
        step: 0.94,
        maxWidth: area.width,
      });
      ctx.fillText(title, area.x, 6 * unit + titleSize * 0.8);
      let top = 6 * unit + titleSize * 0.8 + 2.2 * unit;
      if (state.nome) {
        ctx.fillStyle = MUTED;
        ctx.font = `500 ${2.9 * unit}px ${FONT_TEXT}`;
        ctx.fillText(wrapText(ctx, state.nome, area.width)[0], area.x, top + 1.6 * unit);
        top += 4.6 * unit;
      } else {
        top += 1.4 * unit;
      }
      return top;
    }

    /** Lista de cuidados em duas colunas, encolhida até caber acima do rodapé. */
    function drawCareList(area, top) {
      const bottom = height - stripeHeight - 10 * unit;
      const items = careItems();
      const columnGap = 3.6 * unit;
      const columnWidth = (area.width - columnGap) / 2;

      const measure = (factor) => {
        const iconSize = 7 * unit * factor;
        const titleSize = 3.1 * unit * factor;
        const detailSize = 2.5 * unit * factor;
        const textOffset = iconSize + 2.2 * unit * factor;
        const textWidth = columnWidth - textOffset;
        const gap = 2.4 * unit * factor;
        const rows = [];
        for (let index = 0; index < items.length; index += 2) {
          const cells = items.slice(index, index + 2).map((item) => {
            ctx.font = `700 ${titleSize}px ${FONT_TEXT}`;
            const titleLines = wrapText(ctx, item[1], textWidth);
            ctx.font = `400 ${detailSize}px ${FONT_TEXT}`;
            const detailLines = wrapText(ctx, item[2], textWidth);
            const cellHeight = Math.max(
              iconSize,
              titleLines.length * titleSize * 1.18 + detailLines.length * detailSize * 1.28 + 0.5 * unit * factor,
            );
            return { item, titleLines, detailLines, height: cellHeight };
          });
          rows.push({ cells, height: Math.max(...cells.map((cell) => cell.height)) });
        }
        const totalHeight = rows.reduce((sum, row) => sum + row.height, 0) + (rows.length - 1) * gap;
        return { rows, iconSize, titleSize, detailSize, textOffset, gap, totalHeight };
      };

      let factor = 1;
      let layout = measure(factor);
      while (top + layout.totalHeight > bottom && factor > 0.55) {
        factor *= 0.93;
        layout = measure(factor);
      }

      let y = top;
      let colorIndex = 0;
      layout.rows.forEach((row) => {
        row.cells.forEach((cell, column) => {
          const x = area.x + column * (columnWidth + columnGap);
          drawIcon(cell.item[0], x, y, layout.iconSize, ACCENT_CYCLE[colorIndex++ % ACCENT_CYCLE.length]);

          let textY = y + layout.titleSize * 0.9;
          ctx.fillStyle = INK;
          ctx.font = `700 ${layout.titleSize}px ${FONT_TEXT}`;
          cell.titleLines.forEach((line) => {
            ctx.fillText(line, x + layout.textOffset, textY);
            textY += layout.titleSize * 1.18;
          });
          ctx.fillStyle = MUTED;
          ctx.font = `400 ${layout.detailSize}px ${FONT_TEXT}`;
          textY += layout.detailSize * 0.05;
          cell.detailLines.forEach((line) => {
            ctx.fillText(line, x + layout.textOffset, textY);
            textY += layout.detailSize * 1.28;
          });
        });
        y += row.height + layout.gap;
      });
    }

    function drawIcon(name, x, y, size, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + size / 2, y + size / 2, size / 2 - 0.2 * unit, 0, 7);
      ctx.fill();
      strokeOutline(ctx, 0.4 * unit);

      ctx.save();
      const iconScale = (size * 0.6) / 24;
      ctx.translate(x + size / 2 - 12 * iconScale, y + size / 2 - 12 * iconScale);
      ctx.scale(iconScale, iconScale);
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = INK;
      ctx.stroke(new Path2D(ICONS[name] || ICONS.drop));
      ctx.restore();
    }

    /** Linha, mensagem e contatos (reduz a fonte e depois corta contatos para caber). */
    function drawFooter(area) {
      ctx.fillStyle = INK;
      ctx.fillRect(area.x, height - stripeHeight - 9.6 * unit, area.width, 0.5 * unit);
      ctx.font = `700 ${2.8 * unit}px ${FONT_TEXT}`;
      if (state.msg) ctx.fillText(wrapText(ctx, state.msg, area.width)[0], area.x, height - stripeHeight - 5.8 * unit);

      ctx.fillStyle = MUTED;
      let parts = contactParts(brand);
      let fontSize = 2.35 * unit;
      ctx.font = `400 ${fontSize}px ${FONT_TEXT}`;
      while (parts.length && ctx.measureText(parts.join(CONTACT_SEPARATOR)).width > area.width) {
        if (fontSize > 2 * unit) {
          fontSize *= 0.95;
          ctx.font = `400 ${fontSize}px ${FONT_TEXT}`;
        } else {
          parts = parts.slice(0, -1);
        }
      }
      ctx.fillText(parts.join(CONTACT_SEPARATOR), area.x, height - stripeHeight - 2.6 * unit);
    }

    function drawColorStripe() {
      ACCENT_CYCLE.forEach((color, index) => {
        ctx.fillStyle = color;
        ctx.fillRect((index * width) / 5, height - stripeHeight, width / 5 + 1, stripeHeight);
      });
    }
  }

  /* ---------- PDF e texto ---------- */

  /** Folha A4 com cartões em grade e linhas de corte tracejadas. */
  function buildPdf() {
    const { jsPDF } = window.jspdf;
    const landscape = state.sz === "a6";
    const doc = new jsPDF({ unit: "mm", format: "a4", orientation: landscape ? "landscape" : "portrait" });
    const page = landscape ? { width: 297, height: 210 } : { width: 210, height: 297 };
    const card = cardSize();
    const columns = Math.floor(page.width / card.width);
    const rows = Math.floor(page.height / card.height);
    const perPage = columns * rows;
    const offsetX = (page.width - columns * card.width) / 2;
    const offsetY = (page.height - rows * card.height) / 2;

    const canvas = document.createElement("canvas");
    paint(canvas, PDF_SCALE);
    const image = canvas.toDataURL("image/png");
    const count = Math.max(1, Math.min(MAX_PDF_CARDS, Math.round(toAmount(state.qtd)) || 1));

    for (let index = 0; index < count; index += 1) {
      const slot = index % perPage;
      if (index && slot === 0) doc.addPage();
      const x = offsetX + (slot % columns) * card.width;
      const y = offsetY + Math.floor(slot / columns) * card.height;
      doc.addImage(image, "PNG", x, y, card.width, card.height, "cartao", "FAST");

      const pageFull = slot === perPage - 1 || index === count - 1;
      if (pageFull) {
        doc.setDrawColor(190, 190, 186);
        doc.setLineWidth(0.15);
        doc.setLineDashPattern([1.5, 1.5], 0);
        for (let column = 0; column <= columns; column += 1) {
          doc.line(offsetX + column * card.width, 0, offsetX + column * card.width, page.height);
        }
        for (let row = 0; row <= rows; row += 1) {
          doc.line(0, offsetY + row * card.height, page.width, offsetY + row * card.height);
        }
        doc.setLineDashPattern([], 0);
      }
    }
    return doc.output("blob");
  }

  function messageText() {
    return [
      `*Cuide bem da sua peça${state.nome ? ` – ${state.nome}` : ""}* (feita em ${state.mat})`,
      "",
      ...careItems().map((item) => `• *${item[1]}*: ${item[2]}`),
      "",
      state.msg,
      loadBrand().nome,
    ]
      .filter(Boolean)
      .join("\n");
  }

  /* ---------- Interface ---------- */

  const form = byId("ccform");
  const notify = createFlash(byId("ccmsg2"));

  function fillForm() {
    byId("ccmat").innerHTML = Object.keys(CARE_BY_MATERIAL)
      .map((material) => `<option>${material}</option>`)
      .join("");
    Object.entries(FIELD_TO_STATE).forEach(([id, key]) => (byId(id).value = state[key]));
    Object.keys(EXTRA_NOTES).forEach((key) => (byId(key).checked = !!state[key]));
  }

  function render() {
    const brand = loadBrand();
    const savedBrand = storage.get(STORAGE_KEYS.brand, null);
    ensureLogo(brand);
    byId("ccbrand").innerHTML =
      savedBrand && savedBrand.nome
        ? `Usando a marca <b>${escapeHtml(brand.nome)}</b>. Para trocar logo, cor e contatos, edite em <a href="#orcamento">Orçamento → Sua marca</a>.`
        : `Configure sua logo, cor e contatos em <a href="#orcamento">Orçamento → Sua marca</a>; o cartão usa os mesmos dados.`;
    paint(byId("ccv"), PREVIEW_SCALE);
  }

  form.addEventListener("input", (event) => {
    const { id } = event.target;
    if (FIELD_TO_STATE[id]) state[FIELD_TO_STATE[id]] = event.target.value;
    else if (EXTRA_NOTES[id]) state[id] = event.target.checked;
    else return;
    storage.set(STORAGE_KEYS.careCard, state);
    render();
  });

  byId("cccopy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(messageText());
      notify("Texto copiado. Dá para mandar junto com a confirmação do pedido.");
    } catch {
      notify("Não foi possível copiar aqui.");
    }
  });

  byId("ccpdf").addEventListener("click", () =>
    savePdf({
      fileName: toFileName(`Cartao de cuidados ${state.mat}${state.nome ? ` ${state.nome}` : ""}`),
      build: buildPdf,
      notify,
    }),
  );

  // A marca pode ter mudado no Orçamento: redesenha ao voltar para Guias.
  events.on("route:change", (view) => {
    if (view === "guias") render();
  });

  fillForm();
  render();

  // Redesenha quando as fontes da página terminarem de carregar.
  if (document.fonts && document.fonts.load) {
    const fonts = ["700 40px 'Space Grotesk'", "700 20px Inter", "400 20px Inter", "600 20px Inter"];
    Promise.all(fonts.map((font) => document.fonts.load(font).catch(() => {}))).then(render);
  }
})(window.App);
