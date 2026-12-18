/**
 * Importação de arquivos do fatiador (G-code e 3MF).
 *
 * Lê peso, tempo, material, cores, modelo da impressora e miniatura dos
 * arquivos do Creality Print, OrcaSlicer, PrusaSlicer e Cura, e envia peso e
 * tempo para a calculadora. Tudo acontece no navegador.
 */
(function (App) {
  "use strict";

  const { byId, escapeHtml, loadJsZip } = App.core;

  /** Densidade (g/cm³) usada quando o arquivo só informa comprimento. */
  const DENSITY = { PLA: 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07, TPU: 1.21, PC: 1.2, PA: 1.14, NYLON: 1.14 };
  const DEFAULT_DIAMETER_MM = 1.75;
  /** Bytes lidos do início e do fim de G-codes grandes (onde ficam os metadados). */
  const HEAD_BYTES = 3e6;
  const TAIL_BYTES = 2e6;

  const MESSAGES = {
    notSliced:
      "Este 3MF ainda não foi fatiado, então não tem peso nem tempo. No Creality Print, clique em Fatiar e depois exporte o G-code ou salve o projeto fatiado.",
    binaryGcode: "G-code binário (.bgcode) não é suportado. Exporte em G-code de texto.",
    noData:
      "Não encontrei peso nem tempo nesse arquivo. Confira se é um G-code gerado pelo Creality Print, OrcaSlicer, PrusaSlicer ou Cura.",
    zipFailed: "Não foi possível carregar o leitor de 3MF. Verifique a conexão e tente de novo.",
    readFailed: "Não foi possível ler esse arquivo.",
  };

  const ui = {
    dropZone: byId("dz"),
    fileInput: byId("gfile"),
    result: byId("ires"),
    error: byId("ierr"),
  };

  /* ---------- Leitura de texto ---------- */

  /** Primeiro grupo capturado de `regex`, sem espaços nas pontas. */
  function firstMatch(text, regex) {
    const match = regex.exec(text);
    return match ? match[1].trim() : null;
  }

  /** Soma uma lista de números separada por vírgula ou ponto e vírgula. */
  const sumList = (text) =>
    String(text)
      .split(/[,;]/)
      .map(parseFloat)
      .filter(Number.isFinite)
      .reduce((sum, number) => sum + number, 0);

  /** "1d 2h 3m 4s", "2h 3m" ou segundos → segundos. */
  function parseDuration(text) {
    if (!text) return null;
    const value = String(text);
    let seconds = 0;
    let found = false;
    for (const [regex, factor] of [
      [/(\d+)\s*d/, 86400],
      [/(\d+)\s*h/, 3600],
      [/(\d+)\s*m(?!m)/, 60],
      [/(\d+)\s*s/, 1],
    ]) {
      const match = regex.exec(value);
      if (match) {
        seconds += +match[1] * factor;
        found = true;
      }
    }
    if (!found && /^\s*\d+(\.\d+)?\s*$/.test(value)) return +value;
    return found ? seconds : null;
  }

  /** Segundos → "3h53". */
  function formatDuration(seconds) {
    const minutes = Math.ceil(seconds / 60);
    return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
  }

  /* ---------- G-code ---------- */

  function parseGcode(text) {
    const result = {};

    // Tempo: prefere o total estimado, que inclui aquecimento e calibração.
    const durations = [
      firstMatch(text, /total estimated time\s*[:=]\s*([^;\n]+)/i),
      firstMatch(text, /;\s*estimated printing time \(normal mode\)\s*=\s*([^\n]+)/i),
      firstMatch(text, /model printing time\s*[:=]\s*([^;\n]+)/i),
      firstMatch(text, /;\s*PRINT_TIME\s*[:=]\s*([^\n]+)/i),
      firstMatch(text, /;TIME:\s*(\d+(?:\.\d+)?)/),
    ];
    for (const candidate of durations) {
      const seconds = parseDuration(candidate);
      if (seconds) {
        result.seconds = seconds;
        break;
      }
    }

    const typeList =
      firstMatch(text, /;\s*filament_type\s*=\s*([^\n]+)/i) || firstMatch(text, /;\s*MATERIAL\s*[:=]\s*([^\n]+)/i);
    const types = typeList
      ? typeList
          .split(/[;,]/)
          .map((type) => type.trim())
          .filter(Boolean)
      : [];

    // Peso: total informado, soma por filamento ou conversão a partir do comprimento.
    const totalWeight = firstMatch(text, /total filament weight \[g\]\s*[:=]\s*([\d.]+)/i);
    const weightList = firstMatch(text, /;\s*filament used \[g\]\s*=\s*([^\n]+)/i);
    if (totalWeight) result.grams = +totalWeight;
    else if (weightList) result.grams = sumList(weightList);

    const usedCount = weightList
      ? String(weightList)
          .split(/[,;]/)
          .filter((amount) => parseFloat(amount) > 0).length
      : 0;

    if (!result.grams) {
      const lengthList = firstMatch(text, /;\s*filament used \[mm\]\s*=\s*([^\n]+)/i);
      let lengthMm = lengthList ? sumList(lengthList) : null;
      const lengthMeters = firstMatch(text, /;\s*Filament used:\s*([\d.,\s]+)m/i);
      if (!lengthMm && lengthMeters) lengthMm = sumList(lengthMeters) * 1000;
      if (lengthMm) {
        const diameter = parseFloat(firstMatch(text, /;\s*filament_diameter\s*=\s*([\d.]+)/i)) || DEFAULT_DIAMETER_MM;
        const density =
          parseFloat(firstMatch(text, /;\s*filament_density\s*=\s*([\d.]+)/i)) ||
          DENSITY[(types[0] || "PLA").toUpperCase()] ||
          DENSITY.PLA;
        result.grams = ((lengthMm * Math.PI * (diameter / 2) ** 2) / 1000) * density;
        result.estimated = true;
      }
    }

    result.material = types.length ? [...new Set(types.slice(0, Math.max(usedCount, 1)))].join(" + ") : null;
    result.colors = usedCount > 1 ? usedCount : null;
    result.printer =
      firstMatch(text, /;\s*printer_model\s*=\s*([^\n]+)/i) ||
      firstMatch(text, /;\s*printer_settings_id\s*=\s*"?([^\n"]+)/i) ||
      firstMatch(text, /;\s*MACHINE_NAME\s*[:=]\s*([^\n]+)/i);

    const thumbnail = largestThumbnail(text);
    if (thumbnail) result.thumbnail = thumbnail;
    return result;
  }

  /** Miniatura PNG/JPG embutida no G-code (escolhe a maior). */
  function largestThumbnail(text) {
    const regex =
      /;\s*(thumbnail|thumbnail_JPG|png|jpg)\s+begin\s+(\d+)\s*x\s*(\d+)[^\n]*\n([\s\S]*?);\s*(?:thumbnail|thumbnail_JPG|png|jpg)\s+end/gi;
    let best = null;
    let match;
    while ((match = regex.exec(text))) {
      const area = +match[2] * +match[3];
      if (!best || area > best.area) {
        best = {
          area,
          isJpeg: /jpg/i.test(match[1]),
          base64: match[4].replace(/^;\s?/gm, "").replace(/\s+/g, ""),
        };
      }
    }
    return best ? `data:image/${best.isJpeg ? "jpeg" : "png"};base64,${best.base64}` : null;
  }

  /* ---------- 3MF ---------- */

  async function read3mf(file) {
    const JSZip = await loadJsZip();
    const zip = await JSZip.loadAsync(file);
    const findFiles = (regex) => Object.keys(zip.files).filter((name) => regex.test(name));
    const readImage = async (name) => {
      const entry = zip.file(name);
      return entry ? `data:image/png;base64,${await entry.async("base64")}` : null;
    };

    // 3MF fatiado pelo Creality Print/OrcaSlicer: resumo por placa em slice_info.config.
    const sliceInfoName = findFiles(/(^|\/)slice_info\.config$/i)[0];
    if (sliceInfoName) {
      const xml = new DOMParser().parseFromString(await zip.file(sliceInfoName).async("string"), "application/xml");
      const metadata = (element, key) => {
        const node = [...element.children].find(
          (child) => child.tagName === "metadata" && child.getAttribute("key") === key,
        );
        return node ? node.getAttribute("value") : null;
      };
      const plates = [...xml.getElementsByTagName("plate")]
        .map((plate) => {
          const index = metadata(plate, "index") || "1";
          const used = [...plate.getElementsByTagName("filament")].filter(
            (f) => parseFloat(f.getAttribute("used_g")) > 0,
          );
          const grams =
            parseFloat(metadata(plate, "weight")) ||
            used.reduce((sum, f) => sum + parseFloat(f.getAttribute("used_g")), 0);
          return {
            index,
            seconds: parseFloat(metadata(plate, "prediction")) || null,
            grams: grams || null,
            material: [...new Set(used.map((f) => f.getAttribute("type")).filter(Boolean))].join(" + ") || null,
            colors: used.length > 1 ? used.length : null,
          };
        })
        .filter((plate) => plate.grams || plate.seconds);
      if (plates.length) {
        for (const plate of plates) plate.thumbnail = await readImage(`Metadata/plate_${plate.index}.png`);
        return { plates };
      }
    }

    // Projeto com G-code embutido.
    const gcodeNames = findFiles(/\.gcode$/i);
    const plates = [];
    for (const name of gcodeNames) {
      const text = await zip.file(name).async("string");
      const plate = parseGcode(text.slice(0, HEAD_BYTES) + "\n" + text.slice(-TAIL_BYTES));
      if (plate.grams || plate.seconds) {
        const index = (/plate_(\d+)/i.exec(name) || [])[1] || String(plates.length + 1);
        plate.index = index;
        plate.thumbnail = plate.thumbnail || (await readImage(`Metadata/plate_${index}.png`));
        plates.push(plate);
      }
    }
    return plates.length ? { plates } : { error: MESSAGES.notSliced };
  }

  async function readFile(file) {
    const extension = (file.name.split(".").pop() || "").toLowerCase();
    if (extension === "3mf") return read3mf(file);
    if (extension === "bgcode") return { error: MESSAGES.binaryGcode };
    const head = await file.slice(0, HEAD_BYTES).text();
    const tail = file.size > HEAD_BYTES ? await file.slice(Math.max(HEAD_BYTES, file.size - TAIL_BYTES)).text() : "";
    const plate = parseGcode(head + "\n" + tail);
    if (!plate.grams && !plate.seconds) return { error: MESSAGES.noData };
    return { plates: [plate] };
  }

  /* ---------- Interface ---------- */

  let plates = [];
  let fileName = "";

  const partNameFrom = (name) =>
    name
      .replace(/\.(gcode|gco|g|3mf)$/i, "")
      .replace(/\.gcode$/i, "")
      .replace(/[_]+/g, " ")
      .trim();

  function applyPlate(plateIndex) {
    const plate = plates[plateIndex];
    if (!plate) return;
    App.calculator.applyImport({
      grams: plate.grams,
      seconds: plate.seconds,
      name: partNameFrom(fileName),
      material: plate.material,
    });
    renderResult(plate, plateIndex);
  }

  function renderResult(plate, plateIndex) {
    const roundedGrams = Math.round(plate.grams * 10) / 10;
    const chips = [
      plate.grams
        ? `<span>Peso <b>${roundedGrams.toLocaleString("pt-BR")} g</b>${plate.estimated ? " (estimado)" : ""}</span>`
        : "",
      plate.seconds ? `<span>Tempo <b>${formatDuration(plate.seconds)}</b></span>` : "",
      plate.material ? `<span>Material <b>${escapeHtml(plate.material)}</b></span>` : "",
      plate.colors ? `<span><b>${plate.colors}</b> cores</span>` : "",
      plate.printer ? `<span>${escapeHtml(plate.printer)}</span>` : "",
    ].join("");
    const missing = [!plate.grams && "peso", !plate.seconds && "tempo"].filter(Boolean);
    const status = missing.length
      ? `Preenchido parcialmente. Informe o ${missing.join(" e ")} manualmente.`
      : "Peso e tempo preenchidos na calculadora.";
    const purgeNote = plate.grams && plate.colors ? " O peso já inclui a purga." : "";
    const plateSelect =
      plates.length > 1
        ? `<select id="plateSel" aria-label="Placa">${plates
            .map(
              (p, i) =>
                `<option value="${i}"${i === plateIndex ? " selected" : ""}>Placa ${escapeHtml(p.index)}</option>`,
            )
            .join("")}</select>`
        : "";
    const thumbnail = plate.thumbnail
      ? `<div class="th" style="background-image:url('${plate.thumbnail}')"></div>`
      : `<div class="th">sem prévia</div>`;

    ui.result.innerHTML =
      `${thumbnail}<div><h3>${escapeHtml(fileName)}</h3><p class="ok">${status}${purgeNote}</p>` +
      `<div class="chips">${chips}</div></div>` +
      `<div class="side">${plateSelect}<button class="ghost" id="trocar">Trocar arquivo</button></div>`;
    ui.result.hidden = false;
    ui.dropZone.hidden = true;
    ui.error.hidden = true;
  }

  function showError(message) {
    ui.error.textContent = message;
    ui.error.hidden = false;
  }

  async function handleFile(file) {
    if (!file) return;
    const title = ui.dropZone.querySelector("b");
    ui.error.hidden = true;
    title.textContent = "Lendo arquivo…";
    try {
      const result = await readFile(file);
      if (result.error) {
        showError(result.error);
        return;
      }
      plates = result.plates;
      fileName = file.name;
      applyPlate(0);
    } catch (error) {
      showError(/JSZip/.test(error && error.message) ? MESSAGES.zipFailed : MESSAGES.readFailed);
    } finally {
      title.textContent = "Importar do fatiador";
    }
  }

  const openFilePicker = () => ui.fileInput.click();

  ui.dropZone.addEventListener("click", openFilePicker);
  ui.dropZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openFilePicker();
    }
  });
  ui.fileInput.addEventListener("change", () => {
    handleFile(ui.fileInput.files[0]);
    ui.fileInput.value = "";
  });
  ["dragenter", "dragover"].forEach((type) =>
    ui.dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      ui.dropZone.classList.add("over");
    }),
  );
  ["dragleave", "drop"].forEach((type) =>
    ui.dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      ui.dropZone.classList.remove("over");
    }),
  );
  ui.dropZone.addEventListener("drop", (event) => handleFile(event.dataTransfer.files[0]));
  ui.result.addEventListener("click", (event) => {
    if (event.target.id === "trocar") openFilePicker();
  });
  ui.result.addEventListener("change", (event) => {
    if (event.target.id === "plateSel") applyPlate(+event.target.value);
  });
})(window.App);
