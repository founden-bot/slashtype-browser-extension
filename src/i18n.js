/* The words of the extension's own pages (popup.html, welcome.html), in the browser's language: _locales, with $1, $2
 * filled, and English where a language has none. */
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;

  const t = (key, ...subs) => api.i18n?.getMessage(key, subs.map(String)) || key;

  /** A message whose $1, $2 are nodes (a link, a code sample), as the nodes and the text around them. */
  function parts(key, ...nodes) {
    const marked = t(key, ...nodes.map((_, i) => `\u0001${i}\u0001`));
    return marked.split(/\u0001(\d)\u0001/).map((piece, i) => (i % 2 ? nodes[Number(piece)] : piece)).filter((piece) => piece !== "");
  }

  /** The page's own words, from data-i18n (text), data-i18n-placeholder, -title and -aria-label. */
  function translate() {
    document.documentElement.lang = (api.i18n?.getMessage("@@ui_locale") || "en").replace("_", "-");
    for (const el of document.querySelectorAll("[data-i18n]")) {
      const code = el.querySelector("code");
      el.replaceChildren(...(code ? parts(el.dataset.i18n, code) : [t(el.dataset.i18n)]));
    }
    for (const [attr, name] of [["i18nPlaceholder", "placeholder"], ["i18nTitle", "title"], ["i18nAriaLabel", "aria-label"]]) {
      for (const el of document.querySelectorAll(`[data-${attr.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`)) el.setAttribute(name, t(el.dataset[attr]));
    }
  }

  globalThis.SlashtypeWords = { t, parts, translate };
})();
