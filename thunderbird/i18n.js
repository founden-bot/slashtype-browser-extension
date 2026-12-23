/* The words of the extension's own pages (popup.html, welcome.html), in the browser's language: _locales, with $1, $2
 * filled, and English where a language has none. */
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;

  /** The language these words are really in ("locale", which build.mjs adds to each one's messages): the browser's own
   *  may be one the extension does not have, and shows English then. */
  const lang = (api.i18n?.getMessage("locale") || "en").replace("_", "-");
  /** In a language written from right to left, what is filled in (a keyword, a store's name) keeps its own direction. */
  const rtl = ["ar", "he"].includes(lang);
  const own = (text) => (rtl ? `\u2068${text}\u2069` : text);

  const t = (key, ...subs) => api.i18n?.getMessage(key, subs.map((s) => own(String(s)))) || key;

  /** A message whose $1, $2 are nodes (a link, a code sample), as the nodes and the text around them. */
  function parts(key, ...nodes) {
    for (const n of nodes) if (n.tagName === "CODE") n.dir = "auto";
    const marked = t(key, ...nodes.map((_, i) => `\u0001${i}\u0001`));
    return marked.split(/\u0001(\d)\u0001/).map((piece, i) => (i % 2 ? nodes[Number(piece)] : piece)).filter((piece) => piece !== "");
  }

  /** The page's own words, from data-i18n (text), data-i18n-placeholder, -title and -aria-label. */
  function translate() {
    if (rtl) {
      document.documentElement.dir = "rtl";
      // An empty field, or a lone "/", stands on the right as well; what is written in Latin letters turns it round.
      for (const el of document.querySelectorAll(':is(input, textarea)[dir="auto"]')) {
        const turn = () => { el.dir = /^\P{L}*\p{Script=Latin}/u.test(el.value) ? "ltr" : "rtl"; };
        for (const event of ["input", "focus"]) el.addEventListener(event, turn);
        turn();
      }
    }
    document.documentElement.lang = lang;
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
