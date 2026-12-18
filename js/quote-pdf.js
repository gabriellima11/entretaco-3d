/**
 * PDF do orçamento (A4), no estilo visual do site.
 *
 * `App.quotePdf.build(data)` desenha o documento com jsPDF e devolve um Blob.
 * Precisa que a biblioteca já esteja carregada (`App.core.loadJsPdf`).
 */
(function (App) {
  "use strict";

  const { toAmount, formatCurrency, formatDate, parseIsoDate, hexToRgb, textColorOn, COLORS } = App.core;

  const PAGE = { width: 210, height: 297, margin: 17 };
  const RIGHT = PAGE.width - PAGE.margin;
  const CONTENT_WIDTH = RIGHT - PAGE.margin;
  /** Limite inferior do conteúdo (acima da faixa e do rodapé). */
  const CONTENT_BOTTOM = PAGE.height - 24;

  const RGB = {
    ink: [17, 17, 17],
    yellow: [255, 212, 59],
    orange: [255, 90, 54],
    teal: [46, 196, 182],
    pink: [255, 143, 177],
    lilac: [140, 123, 255],
    white: [255, 255, 255],
    gray: [85, 85, 85],
    divider: [236, 231, 216],
    pageNumber: [170, 170, 170],
  };
  const ACCENT_CYCLE = [RGB.teal, RGB.pink, RGB.lilac, RGB.orange, RGB.yellow];

  /** Colunas da tabela de itens (posição x do alinhamento à direita). */
  const COLUMNS = { quantity: 128, unitPrice: 157, total: RIGHT - 4 };
  const DESCRIPTION_WIDTH = 88;

  function build({ quote, brand, totals, items, contacts, paymentText, discountLabel }) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const brandColor = brand.cor || COLORS.yellow;
    const brandText = textColorOn(brandColor) === "#ffffff" ? RGB.white : RGB.ink;

    const setInk = (color) => doc.setTextColor(...color);
    const setFont = (weight, size) => {
      doc.setFont("helvetica", weight);
      doc.setFontSize(size);
    };

    let y = 0;
    const newPage = () => {
      doc.addPage();
      y = 18;
    };

    drawHeader();
    drawInfoBoxes();
    drawItemsTable();
    drawConditionsAndTotals();
    drawFooters();
    return doc.output("blob");

    /* ---------- Cabeçalho ---------- */

    function drawHeader() {
      doc.setFillColor(...hexToRgb(brandColor));
      doc.rect(0, 0, PAGE.width, 40, "F");
      doc.setFillColor(...RGB.ink);
      doc.rect(0, 40, PAGE.width, 1.1, "F");

      let textX = PAGE.margin;
      if (brand.logo && brand.lw) {
        const width = Math.min(40, (16 * brand.lw) / brand.lh);
        const height = (width * brand.lh) / brand.lw;
        doc.setFillColor(...RGB.white);
        doc.roundedRect(PAGE.margin - 1, 11, width + 2, height + 2, 2, 2, "F");
        doc.addImage(brand.logo, "PNG", PAGE.margin, 12, width, height);
        textX = PAGE.margin + width + 5;
      } else {
        drawLayerLogo(PAGE.margin, 9, 17);
        textX = PAGE.margin + 19;
      }

      setInk(brandText);
      setFont("bold", 16);
      doc.text(doc.splitTextToSize(brand.nome || "Sua marca", 95)[0], textX, 19.5);
      setFont("normal", 9);
      if (brand.slogan) doc.text(doc.splitTextToSize(brand.slogan, 95)[0], textX, 25);

      setFont("bold", 28);
      doc.text("Orçamento", RIGHT, 21, { align: "right" });

      const pill = `nº ${quote.num} · ${formatDate(parseIsoDate(quote.data))}`;
      setFont("bold", 9);
      const pillWidth = doc.getTextWidth(pill) + 8;
      doc.setFillColor(...RGB.ink);
      doc.roundedRect(RIGHT - pillWidth, 25.5, pillWidth, 6.6, 3.3, 3.3, "F");
      setInk(RGB.yellow);
      doc.text(pill, RIGHT - pillWidth / 2, 29.9, { align: "center" });
      y = 50;
    }

    /** Ícone de camadas usado quando a marca não tem logo. */
    function drawLayerLogo(x, top, size) {
      const scale = size / 26;
      [
        [3, 19, 20, RGB.ink],
        [5, 14, 16, RGB.orange],
        [7, 9, 12, RGB.teal],
        [9, 4, 8, RGB.white],
      ].forEach(([left, layerTop, width, color]) => {
        doc.setFillColor(...color);
        doc.rect(x + left * scale, top + layerTop * scale, width * scale, 4 * scale, "F");
      });
    }

    /* ---------- Cliente, validade e prazo ---------- */

    function drawInfoBoxes() {
      doc.setDrawColor(...RGB.ink);
      doc.setLineWidth(0.7);
      const boxes = [
        { label: "Para", value: quote.cli || "-", detail: quote.tel, width: 70 },
        { label: "Válido até", value: formatDate(totals.validUntil), width: 51 },
        { label: "Produção", value: `${toAmount(quote.prazo)} dias úteis`, width: CONTENT_WIDTH - 70 - 51 - 8 },
      ];
      let x = PAGE.margin;
      boxes.forEach(({ label, value, detail, width }) => {
        doc.roundedRect(x, y, width, 18, 3, 3, "S");
        setInk(RGB.gray);
        setFont("bold", 8);
        doc.text(label, x + 4, y + 5.2);
        setInk(RGB.ink);
        setFont("bold", 11.5);
        doc.text(doc.splitTextToSize(value, width - 8)[0], x + 4, y + 10.8);
        if (detail) {
          setInk(RGB.gray);
          setFont("normal", 8.5);
          doc.text(detail, x + 4, y + 15.2);
        }
        x += width + 4;
      });
      y += 26;
    }

    /* ---------- Tabela de itens ---------- */

    function measureRows() {
      return items.map((item, index) => {
        setFont("bold", 10);
        const descriptionLines = doc.splitTextToSize(item.d || "Item", DESCRIPTION_WIDTH);
        setFont("normal", 8.5);
        const detailLines = item.det ? doc.splitTextToSize(item.det, DESCRIPTION_WIDTH) : [];
        const height = 6 + descriptionLines.length * 4.6 + detailLines.length * 3.9 + 2;
        return { item, index, descriptionLines, detailLines, height };
      });
    }

    function drawItemsTable() {
      const rows = measureRows();
      let next = 0;
      while (next < rows.length) {
        // Cabe o máximo de linhas na página; sempre pelo menos uma.
        const segment = [];
        let height = 9;
        while (next < rows.length && (y + height + rows[next].height <= CONTENT_BOTTOM || !segment.length)) {
          segment.push(rows[next]);
          height += rows[next].height;
          next += 1;
        }
        drawTableSegment(segment, height);
        y += height + 9;
        if (next < rows.length) newPage();
      }
    }

    function drawTableSegment(segment, height) {
      const left = PAGE.margin;
      doc.setFillColor(...RGB.ink);
      doc.roundedRect(left + 1.6, y + 1.6, CONTENT_WIDTH, height, 4, 4, "F");
      doc.setFillColor(...RGB.white);
      doc.roundedRect(left, y, CONTENT_WIDTH, height, 4, 4, "F");
      doc.setFillColor(...RGB.ink);
      doc.roundedRect(left, y, CONTENT_WIDTH, 9, 4, 4, "F");
      doc.rect(left, y + 4.5, CONTENT_WIDTH, 4.5, "F");

      setInk(RGB.yellow);
      setFont("bold", 9);
      doc.text("Item", left + 5, y + 6);
      doc.text("Qtd", COLUMNS.quantity, y + 6, { align: "right" });
      doc.text("Unitário", COLUMNS.unitPrice, y + 6, { align: "right" });
      doc.text("Total", COLUMNS.total, y + 6, { align: "right" });

      let rowY = y + 9;
      segment.forEach((row, position) => {
        const baseline = rowY + 5.8;
        doc.setFillColor(...ACCENT_CYCLE[row.index % ACCENT_CYCLE.length]);
        doc.roundedRect(left + 5, rowY + 3.2, 3, 3, 0.7, 0.7, "F");
        setInk(RGB.ink);
        setFont("bold", 10);
        doc.text(row.descriptionLines, left + 10, baseline);
        setFont("normal", 10);
        doc.text(String(toAmount(row.item.q)), COLUMNS.quantity, baseline, { align: "right" });
        doc.text(formatCurrency(toAmount(row.item.u)), COLUMNS.unitPrice, baseline, { align: "right" });
        setFont("bold", 10);
        doc.text(formatCurrency(toAmount(row.item.q) * toAmount(row.item.u)), COLUMNS.total, baseline, {
          align: "right",
        });
        if (row.detailLines.length) {
          setInk(RGB.gray);
          setFont("normal", 8.5);
          doc.text(row.detailLines, left + 10, baseline + row.descriptionLines.length * 4.6);
        }
        rowY += row.height;
        if (position < segment.length - 1) {
          doc.setDrawColor(...RGB.divider);
          doc.setLineWidth(0.35);
          doc.line(left + 3, rowY, RIGHT - 3, rowY);
        }
      });

      doc.setDrawColor(...RGB.ink);
      doc.setLineWidth(0.8);
      doc.roundedRect(left, y, CONTENT_WIDTH, height, 4, 4, "S");
    }

    /* ---------- Condições e totais ---------- */

    function drawConditionsAndTotals() {
      setFont("normal", 8.5);
      const notes = quote.obs ? doc.splitTextToSize(quote.obs, 100) : [];
      if (y + Math.max(46, 30 + notes.length * 3.8) > CONTENT_BOTTOM) newPage();

      const conditions = [
        toAmount(quote.sinal)
          ? [
              "Entrada",
              RGB.yellow,
              `${toAmount(quote.sinal)}% (${formatCurrency(totals.downPayment)}) para iniciar a produção`,
            ]
          : null,
        ["Pagamento", RGB.teal, paymentText],
        ["Prazo", RGB.pink, `${toAmount(quote.prazo)} dias úteis após a confirmação`],
      ].filter(Boolean);

      let conditionY = y;
      conditions.forEach(([label, color, text]) => {
        setFont("bold", 8.5);
        const pillWidth = doc.getTextWidth(label) + 7;
        doc.setFillColor(...color);
        doc.setDrawColor(...RGB.ink);
        doc.setLineWidth(0.5);
        doc.roundedRect(PAGE.margin, conditionY - 4.2, pillWidth, 6, 3, 3, "FD");
        setInk(RGB.ink);
        doc.text(label, PAGE.margin + 3.5, conditionY);
        setFont("normal", 9.5);
        doc.text(doc.splitTextToSize(text, 100 - pillWidth - 3)[0], PAGE.margin + pillWidth + 3, conditionY);
        conditionY += 8.5;
      });
      if (notes.length) {
        setInk(RGB.gray);
        setFont("normal", 8.5);
        conditionY += 1;
        notes.forEach((line) => {
          doc.text(line, PAGE.margin, conditionY);
          conditionY += 3.8;
        });
      }

      const left = 126;
      let totalY = y;
      const totalLine = (label, amount) => {
        setInk(RGB.ink);
        setFont("normal", 10);
        doc.text(label, left + 2, totalY);
        doc.text(amount, RIGHT - 2, totalY, { align: "right" });
        totalY += 6;
      };
      totalLine("Subtotal", formatCurrency(totals.subtotal));
      if (totals.discount) totalLine(discountLabel, `- ${formatCurrency(totals.discount)}`);
      if (totals.shipping) totalLine("Frete", formatCurrency(totals.shipping));

      totalY += 1;
      doc.setFillColor(...RGB.orange);
      doc.roundedRect(left + 1.6, totalY + 1.6, RIGHT - left, 14, 4, 4, "F");
      doc.setFillColor(...RGB.ink);
      doc.roundedRect(left, totalY, RIGHT - left, 14, 4, 4, "F");
      setInk(RGB.white);
      setFont("bold", 11);
      doc.text("Total", left + 4, totalY + 9);
      setInk(RGB.yellow);
      setFont("bold", 17);
      doc.text(formatCurrency(totals.total), RIGHT - 4, totalY + 9.6, { align: "right" });
    }

    /* ---------- Rodapé (todas as páginas) ---------- */

    function drawFooters() {
      const pageCount = doc.getNumberOfPages();
      const contactLine = contacts.join("  ·  ");
      for (let page = 1; page <= pageCount; page += 1) {
        doc.setPage(page);
        ACCENT_CYCLE.forEach((color, index) => {
          doc.setFillColor(...color);
          doc.rect((index * PAGE.width) / 5, PAGE.height - 19, PAGE.width / 5 + 0.2, 3, "F");
        });
        doc.setFillColor(...RGB.ink);
        doc.rect(0, PAGE.height - 16, PAGE.width, 16, "F");
        setInk(RGB.yellow);
        setFont("bold", 10);
        doc.text("Obrigado pela preferência!", PAGE.margin, PAGE.height - 6.5);
        setInk(RGB.white);
        setFont("normal", 8.5);
        if (contactLine)
          doc.text(doc.splitTextToSize(contactLine, 110)[0], RIGHT, PAGE.height - 6.5, { align: "right" });
        if (pageCount > 1) {
          setInk(RGB.pageNumber);
          setFont("normal", 7.5);
          doc.text(`${page}/${pageCount}`, PAGE.width / 2, PAGE.height - 2.5, { align: "center" });
        }
      }
    }
  }

  App.quotePdf = { build };
})(window.App);
