/**
 * Navegação: menu de subpastas (☰) e troca de páginas pelo endereço (#hash).
 *
 * Cada página é um bloco com a classe `v-<nome>`; o <body> recebe
 * `data-v=<nome>` e o CSS mostra só o bloco da página atual.
 * Carregado por último, depois que todos os módulos estão prontos.
 */
(function (App) {
  "use strict";

  const { byId } = App.core;

  const VIEW_SELECTOR = ".v-calc,.v-datas,.v-orc,.v-guias,.v-conv";
  const VIEW_PATTERN = /\bv-(calc|datas|orc|guias|conv)\b/;
  /** Endereços que abrem uma página inteira (vão para o topo). */
  const PAGE_ANCHORS = ["datas", "orcamento", "guias", "conversor"];

  const menuButton = byId("hb");
  const menu = byId("hbm");

  function setMenuOpen(open) {
    menu.hidden = !open;
    menuButton.setAttribute("aria-expanded", open);
  }

  function scrollToTarget(anchor, target) {
    if (target && !PAGE_ANCHORS.includes(anchor)) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }

  function route() {
    const anchor = location.hash.slice(1);
    const target = anchor ? byId(anchor) : null;
    const viewElement = target && target.closest(VIEW_SELECTOR);
    const view = viewElement ? viewElement.className.match(VIEW_PATTERN)[1] : "calc";

    document.body.dataset.v = view;
    document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("on", tab.dataset.v === view));
    menu
      .querySelectorAll("a")
      .forEach((link) => link.classList.toggle("cur", link.getAttribute("href") === `#${anchor}`));
    setMenuOpen(false);

    // Repete depois do layout para vencer a rolagem automática do navegador.
    const scroll = () => scrollToTarget(anchor, target);
    scroll();
    requestAnimationFrame(scroll);
    setTimeout(scroll, 60);

    App.core.events.emit("route:change", view);
  }

  menuButton.addEventListener("click", (event) => {
    event.stopPropagation();
    setMenuOpen(menu.hidden);
  });
  menu.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link) return;
    setMenuOpen(false);
    if (link.getAttribute("href") === location.hash) route();
  });
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !menu.contains(event.target)) setMenuOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      setMenuOpen(false);
      menuButton.focus();
    }
  });
  byId("thm").addEventListener("click", () => App.theme.toggle());

  window.addEventListener("hashchange", route);
  window.addEventListener("load", () => {
    if (PAGE_ANCHORS.includes(location.hash.slice(1))) setTimeout(() => window.scrollTo(0, 0), 0);
  });
  route();
})(window.App);
