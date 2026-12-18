/**
 * Tema claro/escuro.
 *
 * Carregado de forma síncrona no <head> para aplicar o tema antes da primeira
 * pintura (evita o "piscar" de cores). A escolha do usuário fica em
 * `data-tema` no <html>, separada de `data-theme`, que o visualizador do
 * Claude controla. `data-eff` guarda o tema efetivo que o CSS usa.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "tema";
  const root = document.documentElement;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
  const isTheme = (value) => value === "light" || value === "dark";

  function readSavedTheme() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function updateEffectiveTheme() {
    let effective;
    if (isTheme(root.dataset.tema)) effective = root.dataset.tema;
    else if (isTheme(root.dataset.theme)) effective = root.dataset.theme;
    else effective = systemDark.matches ? "dark" : "light";
    if (root.dataset.eff !== effective) root.dataset.eff = effective;
  }

  function toggleTheme() {
    const next = root.dataset.eff === "dark" ? "light" : "dark";
    root.dataset.tema = next;
    updateEffectiveTheme();
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* armazenamento indisponível: o tema vale só nesta visita */
    }
  }

  const saved = readSavedTheme();
  if (isTheme(saved)) root.dataset.tema = saved;
  updateEffectiveTheme();

  new MutationObserver(updateEffectiveTheme).observe(root, {
    attributes: true,
    attributeFilter: ["data-theme", "data-tema"],
  });
  systemDark.addEventListener("change", updateEffectiveTheme);

  window.App = window.App || {};
  window.App.theme = { toggle: toggleTheme };
})();
