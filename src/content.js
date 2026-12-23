/*
 * Slashtype in every page: when a keyword of the person's snippets is typed in a text field, it becomes the snippet's
 * full text (the rules are rules.js, loaded before this file). Nothing typed leaves the page: at most LOOK_BACK
 * characters before the caret are read here, when a typed character begins a keyword, while one is being typed and when
 * a character could end one, only to compare them with the snippets this extension keeps in its own storage
 * (background.js).
 *
 * While a keyword is being typed, a small list by the caret offers the snippets it may become (from 1.3.0): a click
 * takes one, Tab takes the first, Escape closes it, and typing on works as if it were not there. It stays away while the
 * page shows a list of its own for the same field, and the toolbar window turns it off.
 *
 * Only what a person types counts (pressedAt): a page that writes a keyword into a field by itself, to see what it turns
 * into, gets nothing.
 *
 * Password fields, email fields (they have no caret position) and fields that cannot be edited are never read.
 *
 * On a Mac that also runs the Slashtype app, the app catches a keyword's last key before the browser sees it, so the
 * same keyword is never expanded twice.
 */
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;
  const R = globalThis.SlashtypeRules;
  if (!api?.storage?.local || !R || globalThis.__slashtypeContent) return;
  globalThis.__slashtypeContent = true;

  const LOOK_BACK = 128;
  const VALUE_TYPES = new Set(["", "text", "search", "url", "tel"]);

  let expanding = true;
  let offering = true;
  let idx = R.index([]);
  let texts = new Map();
  let names = new Map();
  let inserting = false;
  let lastField = null;
  /** In Thunderbird this runs in the window a mail is written in, whose document is the mail itself: what stands in it is
   *  saved and sent. So the list of offers carries LIST there, and is gone before the mail is sent (background.js). */
  const inMail = document.URL.startsWith("about:blank?compose");
  const LIST = "data-slashtype-list";

  function useLibrary(library) {
    const snippets = Array.isArray(library?.snippets) ? library.snippets : [];
    texts = new Map(snippets.map((s) => [String(s.keyword), String(s.text ?? "")]));
    names = new Map(snippets.map((s) => [String(s.keyword), String(s.name || s.text || "").replace(/\s+/g, " ").trim()]));
    idx = R.index([...texts.keys()]);
  }

  api.storage.local.get(["library", "expand", "offer"]).then((stored) => {
    useLibrary(stored.library);
    expanding = stored.expand !== false;
    offering = stored.offer !== false;
  }, () => {});
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.library) useLibrary(changes.library.newValue);
    if (changes.expand) expanding = changes.expand.newValue !== false;
    if (changes.offer) offering = changes.offer.newValue !== false;
    closeOffers();
  });

  /** The editable field a node is, or null: a text input or textarea, or a rich text editor (contenteditable). */
  function fieldOf(node) {
    if (!node || node.nodeType !== 1) return null;
    const tag = node.tagName;
    if (tag === "TEXTAREA") return node.readOnly || node.disabled ? null : { kind: "value", el: node };
    if (tag === "INPUT") {
      const type = (node.getAttribute("type") || "").toLowerCase();
      return VALUE_TYPES.has(type) && !node.readOnly && !node.disabled ? { kind: "value", el: node } : null;
    }
    if (node.isContentEditable) return { kind: "rich", el: node };
    return null;
  }

  function deepActive() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  /** One more snippet put in, counted in this extension's storage on this device and never sent: after real use the
   *  toolbar window asks once for a rating (background.js, RATE_AFTER). */
  function counted() {
    api.storage.local.get("used").then((s) => api.storage.local.set({ used: (Number(s.used) || 0) + 1 })).catch(() => {});
  }

  async function readClipboard() {
    // The mail's window has no clipboard of its own to ask (it is no secure page), so the background reads it.
    if (inMail) return (await api.runtime.sendMessage({ type: "slashtype:clipboard" }).catch(() => null))?.text ?? "";
    try {
      return await Promise.race([navigator.clipboard.readText(), new Promise((resolve) => setTimeout(() => resolve(""), 400))]);
    } catch {
      return "";
    }
  }

  async function filled(text) {
    const clipboard = R.needsClipboard(text) ? await readClipboard() : "";
    return R.fill(text, { clipboard });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Text inputs and textareas
  // ---------------------------------------------------------------------------------------------------------------

  function replaceInValue(el, start, end, text) {
    el.setSelectionRange(start, end);
    inserting = true;
    let done = false;
    try {
      done = document.execCommand("insertText", false, text);
    } catch {
      done = false;
    } finally {
      inserting = false;
    }
    if (!done) {
      el.setRangeText(text, start, end, "end");
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
    // A one-line input drops line breaks from what it is given.
    return el.tagName === "INPUT" ? text.replace(/[\r\n]/g, "") : text;
  }

  /** The text just before the caret of a text input or textarea, or null (text is selected, or it lost the focus). */
  function beforeCaretInValue(el) {
    if (!el.isConnected || deepActive() !== el) return null;
    const caret = el.selectionStart;
    if (caret == null || caret !== el.selectionEnd) return null;
    const from = Math.max(0, caret - LOOK_BACK);
    return { text: el.value.slice(from, caret), from };
  }

  /** Puts the snippet in place of its keyword, el.value[start, end). */
  async function putInValue(el, { keyword, start, end, typed = keyword, after = "" }) {
    const snippet = texts.get(keyword);
    if (snippet == null) return;
    const value = await filled(snippet);
    if (el.value.slice(start, end) !== typed || el.value.slice(end, end + after.length) !== after) return;
    const inserted = replaceInValue(el, start, end, value.text);
    let caretAt = start + inserted.length + after.length;
    if (value.cursorAt >= 0) {
      const head = value.text.slice(0, value.cursorAt);
      caretAt = start + (el.tagName === "INPUT" ? head.replace(/[\r\n]/g, "") : head).length;
    }
    el.setSelectionRange(caretAt, caretAt);
    counted();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Rich text editors (Gmail, Slack, Notion, LinkedIn, help desks ...)
  // ---------------------------------------------------------------------------------------------------------------

  function selectionIn(host) {
    const root = host.getRootNode();
    const sel = typeof root.getSelection === "function" ? root.getSelection() : document.getSelection();
    return sel && sel.rangeCount > 0 ? sel : null;
  }

  /** Puts text where the selection is, the way each editor takes it: a paste for several lines (every editor reads a
   *  paste of plain text as its own lines), typing for one line; plain insertion when the editor takes neither. */
  function insertRich(host, text) {
    inserting = true;
    try {
      if (text.includes("\n")) {
        const data = new DataTransfer();
        data.setData("text/plain", text);
        const paste = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true, composed: true });
        if (!host.dispatchEvent(paste)) return true;
      }
      if (document.execCommand("insertText", false, text)) return true;
      const sel = selectionIn(host);
      if (!sel) return false;
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const node = document.createTextNode(text);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      host.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      return true;
    } catch {
      return false;
    } finally {
      inserting = false;
    }
  }

  function removeSelected() {
    inserting = true;
    try {
      document.execCommand("delete");
    } finally {
      inserting = false;
    }
  }

  function moveCaret(host, direction, count) {
    const sel = selectionIn(host);
    if (!sel || typeof sel.modify !== "function") return;
    for (let i = 0; i < count; i++) sel.modify("move", direction, "character");
  }

  /** The text just before the caret in a rich editor (of the text node it stands in), or null. */
  function beforeCaretInRich(host) {
    const sel = selectionIn(host);
    if (!sel || !sel.isCollapsed) return null;
    const node = sel.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE || !host.contains(node)) return null;
    const from = Math.max(0, sel.anchorOffset - LOOK_BACK);
    return { text: node.data.slice(from, sel.anchorOffset), from, node };
  }

  /** Puts the snippet in place of its keyword, node.data[start, end). */
  async function putInRich(host, { node, keyword, start, end, typed = keyword, after = "" }) {
    const snippet = texts.get(keyword);
    if (snippet == null) return;
    const value = await filled(snippet);
    if (!node.isConnected || node.data.slice(start, end) !== typed) return;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    const current = selectionIn(host);
    if (!current) return;
    current.removeAllRanges();
    current.addRange(range);
    await tick(); // editors that follow the selection (ProseMirror, Lexical, Slate) read it before the text comes in
    // Thunderbird's editor loses the line break before a keyword that is its line's only text when both change at once.
    if (inMail && !node.data.slice(0, start).trim() && !node.data.slice(end).trim()) removeSelected();
    if (!insertRich(host, value.text)) return;
    await tick();
    if (value.cursorAt >= 0) moveCaret(host, "backward", R.graphemes(value.text.slice(value.cursorAt)));
    else if (after) moveCaret(host, "forward", 1);
    counted();
  }

  const beforeCaret = (field) => (field.kind === "value" ? beforeCaretInValue(field.el) : beforeCaretInRich(field.el));
  const putIn = (field, at) => (field.kind === "value" ? putInValue(field.el, at) : putInRich(field.el, at));

  // ---------------------------------------------------------------------------------------------------------------
  // The list of snippets a keyword being typed may become
  // ---------------------------------------------------------------------------------------------------------------

  /** Whether a keyword is being typed: from the sign it begins with, until nothing starts that way any more. */
  let begun = false;
  /** The list on show: { host, field, typed, keywords, at } or null. */
  let shown = null;

  function closeOffers() {
    shown?.host.remove();
    shown = null;
  }

  /** Whether the page itself has a list open for this field (its own commands, mentions, suggestions). */
  function pageHasList(el) {
    return el.getAttribute("aria-expanded") === "true" || Boolean(el.getAttribute("aria-activedescendant"))
      || Boolean(el.closest('[role="combobox"][aria-expanded="true"]'));
  }

  const MIRRORED = ["boxSizing", "width", "borderTopWidth", "borderLeftWidth", "borderRightWidth", "borderTopStyle", "borderLeftStyle",
    "borderRightStyle", "paddingTop", "paddingLeft", "paddingRight", "fontFamily", "fontSize", "fontWeight", "fontStyle",
    "fontStretch", "letterSpacing", "wordSpacing", "lineHeight", "textTransform", "textIndent", "tabSize", "direction", "textAlign"];

  /** Where the keyword being typed stands on the screen. An input does not say it, so its text is laid out once more. */
  function placeOf(field, at, root) {
    if (field.kind === "rich") {
      const range = document.createRange();
      range.setStart(at.node, at.start);
      range.setEnd(at.node, at.end);
      const r = range.getBoundingClientRect();
      return { left: r.left, top: r.top, bottom: r.bottom };
    }
    const el = field.el;
    const box = el.getBoundingClientRect();
    if (el.tagName === "INPUT" && box.height < 60) {
      const inside = laidOut(el, at.start, root, "pre");
      return { left: Math.min(Math.max(box.left + inside.left - el.scrollLeft, box.left), box.right - 40), top: box.top, bottom: box.bottom };
    }
    const inside = laidOut(el, at.start, root, "pre-wrap");
    const top = box.top + inside.top - el.scrollTop;
    return { left: box.left + inside.left - el.scrollLeft, top, bottom: Math.min(top + inside.height, box.bottom) };
  }

  function laidOut(el, upTo, root, whiteSpace) {
    const style = getComputedStyle(el);
    const mirror = document.createElement("div");
    for (const p of MIRRORED) mirror.style[p] = style[p];
    Object.assign(mirror.style, { position: "absolute", visibility: "hidden", top: "0", left: "0", whiteSpace, overflowWrap: "break-word" });
    if (whiteSpace === "pre") mirror.style.width = "auto";
    mirror.textContent = el.value.slice(0, upTo);
    const mark = document.createElement("span");
    mark.textContent = "\u200b";
    mirror.append(mark);
    root.append(mirror);
    const at = { left: mark.offsetLeft, top: mark.offsetTop, height: mark.offsetHeight };
    mirror.remove();
    return at;
  }

  function node(tag, style, text) {
    const el = document.createElement(tag);
    Object.assign(el.style, style);
    if (text) el.textContent = text;
    return el;
  }

  /** Every style is set on the elements themselves, inside a closed shadow root: a page's own styles and its content
   *  security policy leave it as it is. */
  function showOffers(field, found, at) {
    const dark = matchMedia("(prefers-color-scheme: dark)").matches;
    const c = dark ? { paper: "#1C1917", ink: "#F2EFE9", muted: "#A59D93", line: "#3A3531", key: "#F0795F", first: "#2A2522" }
      : { paper: "#FFFFFF", ink: "#1C1917", muted: "#6B645C", line: "#E2DDD3", key: "#BE301A", first: "#F7F5F0" };
    closeOffers();
    const host = node("div", inMail ? {} : { all: "initial" });
    if (inMail) host.setAttribute(LIST, "");
    Object.assign(host.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", display: "block" });
    const root = host.attachShadow({ mode: "closed" });
    (field.el.closest("dialog[open]") ?? document.fullscreenElement ?? document.documentElement).append(host);
    const place = placeOf(field, at, root);
    const list = node("div", {
      boxSizing: "border-box", width: "320px", maxWidth: "calc(100vw - 16px)", padding: "4px", background: c.paper, color: c.ink,
      border: `1px solid ${c.line}`, borderRadius: "8px", boxShadow: "0 8px 24px rgba(28,25,23,.18)", font: '13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif',
      textAlign: "left", direction: "ltr", cursor: "default", userSelect: "none",
    });
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Slashtype");
    found.keywords.forEach((keyword, i) => {
      const row = node("div", { display: "flex", alignItems: "baseline", gap: "10px", padding: "7px 8px", borderRadius: "5px", cursor: "pointer", background: i === 0 ? c.first : "transparent" });
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(i === 0));
      const [key, name] = [
        node("span", { flex: "none", maxWidth: "50%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: c.key, font: "600 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" }, keyword),
        node("span", { flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: c.muted }, names.get(keyword)?.slice(0, 90) || ""),
      ];
      key.dir = name.dir = "auto";
      row.append(key, name);
      if (i === 0) row.append(node("span", { flex: "none", color: c.muted, border: `1px solid ${c.line}`, borderRadius: "4px", padding: "0 5px", fontSize: "11px" }, "Tab"));
      row.addEventListener("mouseenter", () => { for (const r of list.children) r.style.background = r === row ? c.first : "transparent"; });
      row.addEventListener("mousedown", (event) => {
        if (event.isTrusted && event.button === 0) take(keyword);
      });
      list.append(row);
    });
    // The field keeps the focus: a press on the list is the list's alone. (pointerdown is only stopped, never cancelled:
    // cancelling it takes the mousedown away as well.)
    for (const type of ["pointerdown", "mousedown", "mouseup", "click", "touchstart"]) {
      host.addEventListener(type, (event) => {
        if (type === "mousedown") event.preventDefault();
        event.stopPropagation();
      });
    }
    root.append(list);
    const size = list.getBoundingClientRect();
    const below = place.bottom + 6 + size.height <= innerHeight || place.top - 6 - size.height < 0;
    const want = { left: Math.max(8, Math.min(place.left, innerWidth - size.width - 8)), top: below ? place.bottom + 6 : place.top - 6 - size.height };
    // Inside a dialog that is moved by a transform, "fixed" counts from the dialog: what the browser made of 0, 0 is taken off.
    host.style.left = `${want.left - size.left}px`;
    host.style.top = `${want.top - size.top}px`;
    shown = { host, field, at };
    shown.keywords = found.keywords;
    if (inMail) {
      const { host: mine } = shown;
      setTimeout(() => { if (shown?.host === mine) closeOffers(); }, 10000);
    }
  }

  function take(keyword) {
    if (!shown) return;
    const { field, at } = shown;
    closeOffers();
    begun = false;
    void putIn(field, { ...at, keyword });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Typing
  // ---------------------------------------------------------------------------------------------------------------

  let looks = 0;
  /** When a key was last really pressed: a page can make input events, never a trusted key press. */
  let pressedAt = -Infinity;
  const PRESSED_WITHIN = 1000;

  /** Whether what was typed last came through an input method (rules.js, match: `late`). */
  let composed = false;

  /** After a key: a keyword that is complete becomes its snippet; one still being typed is offered what it may become. */
  async function look(field, typed, complete, late = false) {
    const turn = ++looks;
    await tick();
    const before = beforeCaret(field);
    if (!before) return closeOffers();
    if (complete && before.text.endsWith(typed)) {
      const hit = R.match(idx, before.text, before.from === 0, late);
      if (hit) {
        begun = false;
        closeOffers();
        await putIn(field, { ...hit, node: before.node, start: before.from + hit.start, end: before.from + hit.end });
        return;
      }
    }
    if (turn !== looks || !begun) return;
    const found = offering && !pageHasList(field.el) ? R.offers(idx, before.text, before.from === 0) : null;
    if (!found) {
      closeOffers();
      begun = idx.firstSigns.has(typed);
      return;
    }
    const end = before.from + before.text.length;
    showOffers(field, found, { node: before.node, start: end - found.typed.length, end, typed: found.typed });
  }

  function typedInto(event, typed, late) {
    const complete = typed !== "" && R.mayExpand(idx, typed);
    if (offering && idx.firstSigns.has(typed)) begun = true;
    if (!complete && !begun) return;
    const target = typeof event.composedPath === "function" ? event.composedPath()[0] : event.target;
    const field = fieldOf(target) ?? fieldOf(deepActive());
    if (field) void look(field, typed, complete, late);
  }
  const mayLook = () => !inserting && expanding && idx.set.size > 0 && performance.now() - pressedAt <= PRESSED_WITHIN;

  document.addEventListener("input", (event) => {
    // What an input method puts in is read when it hands the word over (compositionend, below), not while it is made.
    if (event.isComposing || event.inputType === "insertCompositionText") return;
    const late = composed;
    composed = false;
    if (!event.isTrusted || !mayLook()) return;
    typedInto(event, event.inputType === "insertText" && typeof event.data === "string" && Array.from(event.data).length === 1 ? event.data : "", late);
  }, true);

  // Chrome marks compositionend as if a page had made it, so the word is taken from the last real compositionupdate, and
  // each is looked at once: a page's own events still show it nothing.
  let making = "";
  document.addEventListener("compositionupdate", (event) => {
    if (event.isTrusted) making = event.data;
  }, true);
  document.addEventListener("compositionend", (event) => {
    composed = making !== "" && event.data === making;
    making = "";
    if (composed && mayLook()) typedInto(event, Array.from(event.data).at(-1), false);
  }, true);

  window.addEventListener("keydown", (event) => {
    if (!event.isTrusted) return;
    pressedAt = performance.now();
    if (!shown || event.isComposing) return;
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    if (plain && (event.key === "Tab" || event.key === "Escape")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === "Tab") take(shown.keywords[0]);
      else {
        begun = false;
        closeOffers();
      }
    } else if (/^(Arrow|Page|Home|End|Enter)/.test(event.key) || (inMail && (event.ctrlKey || event.metaKey))) {
      begun = false;
      closeOffers();
    }
  }, true);
  document.addEventListener("focusout", closeOffers, true);
  document.addEventListener("mousedown", (event) => {
    if (shown && event.target !== shown.host) closeOffers();
  }, true);
  document.addEventListener("scroll", (event) => {
    if (shown && event.target?.contains?.(shown.field.el)) closeOffers();
  }, true);
  window.addEventListener("resize", closeOffers);
  if (inMail) {
    window.addEventListener("blur", closeOffers);
    // One that a draft was saved with, while it was open.
    for (const left of document.querySelectorAll(`[${LIST}]`)) left.remove();
  }

  document.addEventListener("focusin", (event) => {
    const target = typeof event.composedPath === "function" ? event.composedPath()[0] : event.target;
    const field = fieldOf(target);
    if (field) lastField = field;
  }, true);

  // ---------------------------------------------------------------------------------------------------------------
  // A snippet chosen in the toolbar's search, put into the field this frame had in focus
  // ---------------------------------------------------------------------------------------------------------------

  async function insertChosen(field, text) {
    const value = await filled(text);
    field.el.focus();
    await tick();
    if (field.kind === "value") {
      const el = field.el;
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? start;
      const inserted = replaceInValue(el, start, end, value.text);
      const head = value.cursorAt >= 0 ? value.text.slice(0, value.cursorAt) : null;
      const caretAt = start + (head === null ? inserted.length : (el.tagName === "INPUT" ? head.replace(/[\r\n]/g, "") : head).length);
      el.setSelectionRange(caretAt, caretAt);
    } else {
      if (!insertRich(field.el, value.text)) return;
      await tick();
      if (value.cursorAt >= 0) moveCaret(field.el, "backward", R.graphemes(value.text.slice(value.cursorAt)));
    }
    counted();
  }

  api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "slashtype:sending") {
      begun = false;
      closeOffers();
      sendResponse({ closed: true });
      return undefined;
    }
    if (message?.type !== "slashtype:insert") return undefined;
    const field = lastField ?? fieldOf(deepActive());
    if (!field || !field.el.isConnected || deepActive() !== field.el) return undefined;
    const text = texts.get(String(message.keyword));
    if (text == null) return undefined;
    sendResponse({ inserted: true });
    setTimeout(() => void insertChosen(field, text), 120);
    return undefined;
  });

  // ---------------------------------------------------------------------------------------------------------------
  // The page where the person connects this browser: tell the extension to look for its key while it is open
  // ---------------------------------------------------------------------------------------------------------------

  if (location.hostname === "slashtype.co" && location.pathname.startsWith("/app/link/") && window === window.top) {
    let asks = 0;
    const ask = () => {
      if (document.visibilityState === "visible") api.runtime.sendMessage({ type: "slashtype:poll" }).catch(() => {});
      if (++asks < 300) setTimeout(ask, 2000);
    };
    setTimeout(ask, 1500);
  }
})();
