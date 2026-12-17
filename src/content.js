/*
 * Slashtype in every page: when a keyword of the person's library is typed in a text field, it becomes the snippet's
 * full text (the rules are rules.js, loaded before this file). Nothing typed leaves the page: the field's text before
 * the caret is read here, at the moment a keyword's last character is typed, and compared with the library this
 * extension keeps in its own storage (background.js fetches it from the person's Slashtype account).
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
  let idx = R.index([]);
  let texts = new Map();
  let inserting = false;
  let lastField = null;

  function useLibrary(library) {
    const snippets = Array.isArray(library?.snippets) ? library.snippets : [];
    texts = new Map(snippets.map((s) => [String(s.keyword), String(s.text ?? "")]));
    idx = R.index([...texts.keys()]);
  }

  api.storage.local.get(["library", "expand"]).then((stored) => {
    useLibrary(stored.library);
    expanding = stored.expand !== false;
  }, () => {});
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.library) useLibrary(changes.library.newValue);
    if (changes.expand) expanding = changes.expand.newValue !== false;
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

  async function expandInValue(el, typed) {
    await tick();
    if (!el.isConnected || deepActive() !== el) return;
    const caret = el.selectionStart;
    if (caret == null || caret !== el.selectionEnd) return;
    const from = Math.max(0, caret - LOOK_BACK);
    const before = el.value.slice(from, caret);
    if (!before.endsWith(typed)) return;
    const hit = R.match(idx, before, from === 0);
    if (!hit) return;
    const snippet = texts.get(hit.keyword);
    if (snippet == null) return;
    const start = from + hit.start;
    const end = from + hit.end;
    const value = await filled(snippet);
    if (el.value.slice(start, end) !== hit.keyword || el.value.slice(end, end + hit.after.length) !== hit.after) return;
    const inserted = replaceInValue(el, start, end, value.text);
    let caretAt = start + inserted.length + hit.after.length;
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

  function moveCaret(host, direction, count) {
    const sel = selectionIn(host);
    if (!sel || typeof sel.modify !== "function") return;
    for (let i = 0; i < count; i++) sel.modify("move", direction, "character");
  }

  async function expandInRich(host, typed) {
    await tick();
    const sel = selectionIn(host);
    if (!sel || !sel.isCollapsed) return;
    const node = sel.anchorNode;
    const offset = sel.anchorOffset;
    if (!node || node.nodeType !== Node.TEXT_NODE || !host.contains(node)) return;
    const from = Math.max(0, offset - LOOK_BACK);
    const before = node.data.slice(from, offset);
    if (!before.endsWith(typed)) return;
    const hit = R.match(idx, before, from === 0);
    if (!hit) return;
    const snippet = texts.get(hit.keyword);
    if (snippet == null) return;
    const value = await filled(snippet);
    if (!node.isConnected || node.data.slice(from + hit.start, from + hit.end) !== hit.keyword) return;
    const range = document.createRange();
    range.setStart(node, from + hit.start);
    range.setEnd(node, from + hit.end);
    const current = selectionIn(host);
    if (!current) return;
    current.removeAllRanges();
    current.addRange(range);
    await tick(); // editors that follow the selection (ProseMirror, Lexical, Slate) read it before the text comes in
    if (!insertRich(host, value.text)) return;
    await tick();
    if (value.cursorAt >= 0) moveCaret(host, "backward", R.graphemes(value.text.slice(value.cursorAt)));
    else if (hit.after) moveCaret(host, "forward", 1);
    counted();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Typing
  // ---------------------------------------------------------------------------------------------------------------

  document.addEventListener("input", (event) => {
    if (inserting || !expanding || idx.set.size === 0) return;
    if (event.isComposing || event.inputType !== "insertText" || typeof event.data !== "string") return;
    const typed = event.data;
    if (Array.from(typed).length !== 1 || !R.mayExpand(idx, typed)) return;
    const target = typeof event.composedPath === "function" ? event.composedPath()[0] : event.target;
    const field = fieldOf(target) ?? fieldOf(deepActive());
    if (!field) return;
    if (field.kind === "value") void expandInValue(field.el, typed);
    else void expandInRich(field.el, typed);
  }, true);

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
    if (message?.type !== "slashtype:insert") return undefined;
    const field = lastField;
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
