/**
 * Núcleo compartilhado: utilitários usados por todos os módulos.
 *
 * Expõe `App.core` com acesso ao DOM, formatação, armazenamento local,
 * cores, eventos entre módulos e carregamento sob demanda de bibliotecas.
 */
(function (App) {
  "use strict";

  /* ---------- DOM ---------- */

  /** Atalho para document.getElementById. */
  const byId = (id) => document.getElementById(id);

  /** Escapa texto antes de entrar em HTML ou atributos. */
  const HTML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);

  /**
   * Mostra uma mensagem temporária num elemento.
   * Retorna a função que exibe o texto e o apaga depois de `duration` ms.
   */
  function createFlash(element, duration = 4000) {
    let timer;
    return (text) => {
      element.textContent = text;
      clearTimeout(timer);
      timer = setTimeout(() => (element.textContent = ""), duration);
    };
  }

  /* ---------- Números e formatação ---------- */

  /** Converte para número não negativo; valores inválidos viram 0. */
  function toAmount(value) {
    const number = parseFloat(value);
    return Number.isFinite(number) && number >= 0 ? number : 0;
  }

  const currencyFormat = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  /** Formata em reais (R$). */
  const formatCurrency = (value) => currencyFormat.format(+value || 0);

  /** Formata número com `decimals` casas, no padrão brasileiro. */
  const formatNumber = (value, decimals = 0) =>
    (+value || 0).toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  const padNumber = (value, length = 2) => String(value).padStart(length, "0");
  const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

  /** Formata minutos como "2h05" ou "45 min". */
  const formatMinutes = (minutes) =>
    minutes >= 60 ? `${Math.floor(minutes / 60)}h${padNumber(minutes % 60)}` : `${minutes} min`;

  /** Remove acentos e caracteres que não servem em nome de arquivo. */
  const toFileName = (text) =>
    String(text)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9 _-]/g, "")
      .replace(/\s+/g, " ")
      .trim();

  /* ---------- Datas ---------- */

  /** Data de hoje à meia-noite, no fuso local. */
  function today() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  /** Data local no formato AAAA-MM-DD (sem passar por UTC). */
  const toIsoDate = (date) => `${date.getFullYear()}-${padNumber(date.getMonth() + 1)}-${padNumber(date.getDate())}`;

  /** Lê AAAA-MM-DD como data local; valores inválidos viram hoje. */
  function parseIsoDate(text) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || "");
    return match ? new Date(+match[1], match[2] - 1, +match[3]) : today();
  }

  const formatDate = (date, options) => date.toLocaleDateString("pt-BR", options);

  /* ---------- Armazenamento local ---------- */

  /** Chaves usadas no localStorage (mantidas para não perder dados salvos). */
  const STORAGE_KEYS = {
    calculator: "calc3d-v1",
    brand: "orc-marca",
    quoteDraft: "orc-atual",
    quoteSequence: "orc-seq",
    recentQuotes: "orc-recentes",
    channels: "canais",
    converter: "conv",
    finishing: "acab",
    careCard: "cartao",
  };

  const storage = {
    /** Lê um valor JSON; devolve `fallback` se não existir ou falhar. */
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    },
    /** Grava um valor JSON; devolve false se o navegador recusar. */
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
  };

  /* ---------- Cores ---------- */

  /** Paleta da identidade visual. */
  const COLORS = {
    ink: "#111111",
    yellow: "#FFD43B",
    orange: "#FF5A36",
    teal: "#2EC4B6",
    pink: "#FF8FB1",
    lilac: "#8C7BFF",
    blue: "#4D9DE0",
    amber: "#F2A541",
    lime: "#B8E986",
  };
  /** Ordem das cores usadas em listas (bolinhas, ícones, faixas). */
  const ACCENT_CYCLE = [COLORS.teal, COLORS.pink, COLORS.lilac, COLORS.orange, COLORS.yellow];

  /** "#RRGGBB" → [r, g, b]. */
  function hexToRgb(hex) {
    const match = /^#?([0-9a-f]{6})$/i.exec(hex || "");
    const value = parseInt(match ? match[1] : "c99a2e", 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }

  /** Luminância relativa (WCAG). */
  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map((channel) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /** Cor de texto legível sobre um fundo. */
  const textColorOn = (hex) => (luminance(hex) > 0.45 ? "#16181a" : "#ffffff");

  /** Iniciais de um nome (até duas letras). */
  const initials = (name) =>
    (name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();

  /* ---------- Eventos entre módulos ---------- */

  const events = {
    emit: (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail })),
    on: (name, handler) => document.addEventListener(name, (event) => handler(event.detail)),
  };

  /* ---------- Bibliotecas sob demanda ---------- */

  const scriptCache = new Map();
  /** Carrega um script externo uma única vez e resolve com `window[globalName]`. */
  function loadScript(url, globalName) {
    if (!scriptCache.has(url)) {
      const promise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = url;
        script.onload = () => resolve(window[globalName]);
        script.onerror = () => {
          scriptCache.delete(url);
          reject(new Error(`Falha ao carregar ${globalName}`));
        };
        document.head.appendChild(script);
      });
      scriptCache.set(url, promise);
    }
    return scriptCache.get(url);
  }

  const LIBRARIES = {
    jspdf: "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
    jszip: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
  };
  const loadJsPdf = () => loadScript(LIBRARIES.jspdf, "jspdf");
  const loadJsZip = () => loadScript(LIBRARIES.jszip, "JSZip");

  /** Capacidade de download da plataforma (null quando indisponível). */
  const downloads =
    window.claude && window.claude.use ? window.claude.use("downloads").catch(() => null) : Promise.resolve(null);

  /** Baixa um Blob com o nome indicado, pelo link de download do navegador. */
  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /**
   * Gera e oferece um PDF para download, com mensagens padronizadas.
   * `build` só é chamado depois que a biblioteca de PDF carregou.
   */
  async function savePdf({ fileName, build, notify, onSaved }) {
    notify("Gerando PDF…");
    try {
      await loadJsPdf();
    } catch {
      notify("Não foi possível carregar o gerador de PDF. Verifique a conexão.");
      return;
    }
    const downloader = await downloads;
    if (!downloader) {
      // Fora do claude.ai (ex.: Vercel): download comum do navegador.
      try {
        downloadBlob(build(), `${fileName}.pdf`);
        if (onSaved) onSaved();
        notify("PDF salvo.");
      } catch {
        notify("Não foi possível gerar o PDF.");
      }
      return;
    }
    try {
      const result = await downloader.save({ filename: `${fileName}.pdf`, data: build() });
      if (onSaved) onSaved();
      notify(result.status === "delivered" ? "PDF enviado." : "PDF salvo.");
    } catch (error) {
      const code = error && error.code;
      if (code === "declined") notify("Download cancelado.");
      else if (code === "rate_limited") notify("Aguarde um instante e tente de novo.");
      else notify("Não foi possível salvar o PDF aqui.");
    }
  }

  /* ---------- Desenho em canvas ---------- */

  /** Traça um retângulo com cantos arredondados no contexto 2D. */
  function roundedRectPath(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  /** Quebra o texto em linhas que cabem em `maxWidth` (fonte atual do contexto). */
  function wrapText(ctx, text, maxWidth) {
    const lines = [];
    let current = "";
    for (const word of String(text).split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  App.core = {
    byId,
    escapeHtml,
    createFlash,
    toAmount,
    formatCurrency,
    formatNumber,
    formatMinutes,
    padNumber,
    capitalize,
    toFileName,
    today,
    toIsoDate,
    parseIsoDate,
    formatDate,
    STORAGE_KEYS,
    storage,
    COLORS,
    ACCENT_CYCLE,
    hexToRgb,
    textColorOn,
    initials,
    events,
    loadJsPdf,
    loadJsZip,
    savePdf,
    roundedRectPath,
    wrapText,
  };
})(window.App);
