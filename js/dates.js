/**
 * Datas comemorativas.
 *
 * Calcula as datas do ano atual e do próximo (inclusive as móveis), mostra o
 * calendário, os cartões "Nos próximos 2 meses" e o aviso no topo do site.
 */
(function (App) {
  "use strict";

  const { byId, capitalize, formatDate, today } = App.core;

  /** Antecedência, em dias, para uma data entrar no aviso. */
  const ALERT_WINDOW_DAYS = 60;
  /** A partir daqui a data é marcada como urgente. */
  const URGENT_DAYS = 21;
  const DAY_MS = 864e5;

  /* ---------- Cálculo de datas ---------- */

  /** N-ésimo dia da semana (0 = domingo) de um mês. */
  function nthWeekday(year, month, weekday, nth) {
    const first = new Date(year, month, 1).getDay();
    return new Date(year, month, 1 + ((weekday - first + 7) % 7) + 7 * (nth - 1));
  }

  const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

  /** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
  function easterSunday(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
  }

  const fixed = (month, day) => (year) => new Date(year, month - 1, day);

  /**
   * Datas comemorativas com ideias de peças.
   * `highDemand`: datas de muita procura. `approximate`: data varia por região.
   */
  const OCCASIONS = [
    {
      name: "Confraternização Universal",
      date: fixed(1, 1),
      ideas: "Topos de bolo com o ano, porta-taças, lembrancinhas de réveillon",
    },
    {
      name: "Volta às aulas",
      date: (y) => nthWeekday(y, 1, 1, 1),
      approximate: true,
      ideas: "Organizadores de mesa, porta-lápis, marcadores de página, etiquetas com nome",
    },
    {
      name: "Carnaval",
      date: (y) => addDays(easterSunday(y), -47),
      ideas: "Tiaras, adereços de fantasia, máscaras, apliques para abadá",
    },
    {
      name: "Dia Internacional da Mulher",
      date: fixed(3, 8),
      ideas: "Porta-joias, vasos pequenos, luminárias e plaquinhas personalizadas",
    },
    { name: "Dia do Consumidor", date: fixed(3, 15), ideas: "Boa data para promoções, kits e cupons na loja" },
    {
      name: "Páscoa",
      date: easterSunday,
      highDemand: true,
      ideas: "Suportes para ovos, cortadores de biscoito, moldes, enfeites de coelho",
    },
    {
      name: "Dia das Mães",
      date: (y) => nthWeekday(y, 4, 0, 2),
      highDemand: true,
      ideas: "Litofanias com foto, vasos, luminárias, porta-joias, porta-retratos",
    },
    {
      name: "Dia do Orgulho Nerd",
      date: fixed(5, 25),
      ideas: "Miniaturas, dados e organizadores para RPG, suportes de controle",
    },
    {
      name: "Dia dos Namorados",
      date: fixed(6, 12),
      highDemand: true,
      ideas: "Litofanias, luminária de lua, chaveiros de casal, porta-retratos",
    },
    { name: "São João", date: fixed(6, 24), ideas: "Enfeites juninos, cortadores, lembrancinhas para festas" },
    { name: "Dia do Amigo", date: fixed(7, 20), ideas: "Chaveiros, pulseiras, lembrancinhas em kit" },
    { name: "Dia dos Avós", date: fixed(7, 26), ideas: "Porta-retratos, litofanias, organizadores de remédios" },
    {
      name: "Dia dos Pais",
      date: (y) => nthWeekday(y, 7, 0, 2),
      highDemand: true,
      ideas: "Suportes de celular e controle, abridores de garrafa, porta-canetas, chaveiros",
    },
    { name: "Dia do Gamer", date: fixed(8, 29), ideas: "Suportes de headset e controle, organizadores de mesa gamer" },
    { name: "Dia do Cliente", date: fixed(9, 15), ideas: "Brindes para clientes fiéis, cupons, embalagens especiais" },
    {
      name: "Dia das Crianças",
      date: fixed(10, 12),
      highDemand: true,
      ideas: "Brinquedos articulados, quebra-cabeças, carrinhos, fidget toys",
    },
    { name: "Dia do Professor", date: fixed(10, 15), ideas: "Marcadores, porta-canetas e plaquinhas personalizadas" },
    { name: "Halloween", date: fixed(10, 31), ideas: "Abóboras, caveiras, morcegos e decoração temática" },
    {
      name: "Black Friday",
      date: (y) => addDays(nthWeekday(y, 10, 4, 4), 1),
      highDemand: true,
      ideas: "Kits e promoções; produza estoque dos itens mais vendidos",
    },
    {
      name: "Natal",
      date: fixed(12, 25),
      highDemand: true,
      ideas: "Enfeites de árvore, estrelas, presépios, porta-velas, lembrancinhas",
    },
  ];

  const startOfToday = today();
  const currentYear = startOfToday.getFullYear();
  const daysUntil = (date) => Math.round((date - startOfToday) / DAY_MS);

  /** Datas de um ano, em ordem cronológica. */
  const occasionsOf = (year) =>
    OCCASIONS.map((occasion) => ({ ...occasion, day: occasion.date(year) })).sort((a, b) => a.day - b.day);

  const remainingLabel = (days) => (days === 0 ? "é hoje" : days === 1 ? "falta 1 dia" : `faltam ${days} dias`);
  const inDaysLabel = (days) => (days === 0 ? "hoje" : `em ${days} ${days === 1 ? "dia" : "dias"}`);

  /* ---------- Avisos ---------- */

  const upcoming = [...occasionsOf(currentYear), ...occasionsOf(currentYear + 1)]
    .map((occasion) => ({ ...occasion, days: daysUntil(occasion.day) }))
    .filter((occasion) => occasion.days >= 0 && occasion.days <= ALERT_WINDOW_DAYS);

  function renderAlert() {
    byId("navCnt").textContent = upcoming.length || "";
    if (!upcoming.length) return;
    const highlights = upcoming
      .slice(0, 3)
      .map((occasion) => `<b>${occasion.name}</b> ${inDaysLabel(occasion.days)}`)
      .join(" · ");
    const more = upcoming.length > 3 ? ` e mais ${upcoming.length - 3}` : "";
    byId("alertTxt").innerHTML = `Prepare a produção: ${highlights}${more}.`;
    byId("alert").hidden = false;
  }

  function renderUpcoming() {
    if (!upcoming.length) {
      byId("soon").innerHTML = `<p class="empty">Nenhuma data comemorativa nos próximos 2 meses.</p>`;
      return;
    }
    byId("soon").innerHTML = upcoming
      .map((occasion) => {
        const longDate = capitalize(
          formatDate(occasion.day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
        );
        const progress = Math.round(((ALERT_WINDOW_DAYS - occasion.days) / ALERT_WINDOW_DAYS) * 100);
        return (
          `<article class="sc${occasion.days <= URGENT_DAYS ? " hot" : ""}">` +
          `<div class="d"><b>${occasion.days}</b><small>${occasion.days === 1 ? "dia" : "dias"}</small></div>` +
          `<h3>${occasion.name}</h3><div class="when">${longDate}${occasion.approximate ? " (aprox.)" : ""}</div>` +
          `<p class="ideas">${occasion.ideas}</p><div class="bar"><i style="width:${progress}%"></i></div></article>`
        );
      })
      .join("");
  }

  /* ---------- Calendário ---------- */

  let selectedYear = currentYear;

  function occasionTags(occasion, days) {
    const tags = [];
    if (occasion.highDemand) tags.push(`<span class="tag hi">Alta procura</span>`);
    if (days < 0) tags.push(`<span class="tag">Já passou</span>`);
    else if (days <= ALERT_WINDOW_DAYS)
      tags.push(`<span class="tag ${days <= URGENT_DAYS ? "ur" : "al"}">${capitalize(remainingLabel(days))}</span>`);
    if (occasion.approximate) tags.push(`<span class="tag">Data aproximada</span>`);
    return tags.join("");
  }

  function renderOccasion(occasion) {
    const days = daysUntil(occasion.day);
    const rowClass = days < 0 ? "past" : days <= ALERT_WINDOW_DAYS ? "warn" : "";
    const tags = occasionTags(occasion, days);
    const weekday = formatDate(occasion.day, { weekday: "short" }).replace(".", "");
    return (
      `<li class="${rowClass}"><div class="dn"><b>${occasion.day.getDate()}</b><small>${weekday}</small></div>` +
      `<div><div class="nm">${occasion.name}</div><div class="id">${occasion.ideas}</div>` +
      `${tags ? `<div class="tags">${tags}</div>` : ""}</div></li>`
    );
  }

  function renderCalendar() {
    byId("yrs").innerHTML = [currentYear, currentYear + 1]
      .map((year) => `<button type="button" data-y="${year}" aria-pressed="${year === selectedYear}">${year}</button>`)
      .join("");
    byId("calT").textContent = `Calendário ${selectedYear}`;

    const occasions = occasionsOf(selectedYear);
    byId("months").innerHTML = Array.from({ length: 12 }, (_, month) => {
      const inMonth = occasions.filter((occasion) => occasion.day.getMonth() === month);
      const isCurrentMonth = selectedYear === currentYear && month === startOfToday.getMonth();
      const monthName = capitalize(formatDate(new Date(selectedYear, month, 1), { month: "long" }));
      const items = inMonth.length
        ? inMonth.map(renderOccasion).join("")
        : `<li><div></div><div class="id">Sem datas de destaque. Bom mês para repor estoque e testar novos produtos.</div></li>`;
      return (
        `<section class="mon${isCurrentMonth ? " now" : ""}">` +
        `<h3>${monthName}${isCurrentMonth ? "<small>Mês atual</small>" : ""}</h3><ul>${items}</ul></section>`
      );
    }).join("");
  }

  byId("yrs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-y]");
    if (!button) return;
    selectedYear = +button.dataset.y;
    renderCalendar();
  });

  renderAlert();
  renderUpcoming();
  renderCalendar();
})(window.App);
