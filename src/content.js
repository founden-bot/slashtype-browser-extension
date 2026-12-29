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
 * A snippet with blanks ("[situation]") comes with the first one selected, and Tab goes to the next (from 1.7.0): the
 * person fills it in right in the page's field, and what they type there is neither kept nor sent. Only while blanks are
 * left does this look for them in that field.
 *
 * Only what a person types counts (pressedAt): a page that writes a keyword into a field by itself, to see what it turns
 * into, gets nothing.
 *
 * Password fields, email fields (they have no caret position) and fields that cannot be edited are never read.
 *
 * Google Docs and Slides draw their text themselves, so there is no field to read (from 1.6.0): there the last characters
 * typed are remembered in this page, no more than the longest keyword needs, until the caret goes elsewhere.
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
  /** In Thunderbird this runs in the window a mail is written in, whose document is the mail itself: what stands in it is
   *  saved and sent. So the list of offers carries LIST there, and is gone before the mail is sent (background.js). */
  const inMail = document.URL.startsWith("about:blank?compose");
  const LIST = "data-slashtype-list";
  /** In Google Docs and Slides this runs in the hidden frame their editors take the keys in; the text and the caret are
   *  drawn in the page around it, so the list of offers is shown there. */
  const inDocs = (() => {
    try {
      return window.parent !== window && window.parent.location.hostname === "docs.google.com"
        && Boolean(window.frameElement?.classList.contains("docs-texteventtarget-iframe"));
    } catch {
      return false;
    }
  })();
  const view = inDocs ? window.parent : window;
  /** In Safari on an iPhone or iPad, where this same file is part of the Slashtype app (github.com/founden-bot/slashtype-ios,
   *  Safari/): there is a keyboard on the screen, and no Tab on it. */
  const onPhone = navigator.maxTouchPoints > 1 && api.runtime.getURL("").startsWith("safari-web-extension:");
  const page = view.document;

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
    // Thunderbird 140 edits the whole document. The HTML element receives input and
    // focus, but isContentEditable is false even while designMode is on.
    if (inMail && document.designMode === "on" && document.body) return { kind: "rich", el: document.body };
    if (!node || node.nodeType !== 1) return null;
    const tag = node.tagName;
    if (tag === "TEXTAREA") return node.readOnly || node.disabled ? null : { kind: "value", el: node };
    if (tag === "INPUT") {
      const type = (node.getAttribute("type") || "").toLowerCase();
      return VALUE_TYPES.has(type) && !node.readOnly && !node.disabled ? { kind: "value", el: node } : null;
    }
    if (node.isContentEditable) return { kind: inDocs ? "docs" : "rich", el: node };
    return null;
  }

  function deepActive() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  /** Whether what is typed goes into this field. In a mail it always does: the whole document is the editor. */
  const isIn = (field) => inMail || deepActive() === field.el;

  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  /** One more snippet put in, counted in this extension's storage on this device and never sent: after real use the
   *  toolbar window asks once for a rating (background.js, RATE_AFTER), and `today` is what it shows the person of the
   *  day: how many snippets, and how many characters they did not have to type. */
  function counted(value, keyword = "") {
    api.storage.local.get(["used", "today"]).then((s) => {
      const day = R.dayOf(new Date());
      const today = s.today?.day === day ? s.today : { day, snippets: 0, characters: 0 };
      return api.storage.local.set({
        used: (Number(s.used) || 0) + 1,
        today: { day, snippets: today.snippets + 1, characters: today.characters + R.typedFor(value, keyword) },
      });
    }).catch(() => {});
  }

  async function readClipboard() {
    // (On an iPhone Safari shows its own Paste button first, so the person gets the time to press it.)
    // The mail's window has no clipboard of its own to ask (it is no secure page), so the background reads it.
    if (inMail) return (await api.runtime.sendMessage({ type: "slashtype:clipboard" }).catch(() => null))?.text ?? "";
    try {
      return await Promise.race([navigator.clipboard.readText(), new Promise((resolve) => setTimeout(() => resolve(""), onPhone ? 8000 : 400))]);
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

  /** A keyword's text, as it goes in: with a capital when the keyword was typed with one (rules.js, match). */
  function textFor(keyword, capital) {
    const text = texts.get(keyword);
    return capital && text != null ? R.capitalized(text) : text;
  }

  /** Puts the snippet in place of its keyword, el.value[start, end). */
  async function putInValue(el, { keyword, capital, start, end, typed = keyword, after = "" }) {
    const snippet = textFor(keyword, capital);
    if (snippet == null) return;
    const value = await filled(snippet);
    if (el.value.slice(start, end) !== typed || el.value.slice(end, end + after.length) !== after) return;
    const inserted = replaceInValue(el, start, end, value.text);
    let caretAt = start + inserted.length + after.length;
    if (value.cursorAt >= 0) {
      const head = value.text.slice(0, value.cursorAt);
      caretAt = start + (el.tagName === "INPUT" ? head.replace(/[\r\n]/g, "") : head).length;
    }
    if (!fillIn({ kind: "value", el }, value, start)) el.setSelectionRange(caretAt, caretAt);
    else filling.fresh = typed.toLowerCase() === keyword.toLowerCase();
    counted(value, typed);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Blanks
  // ---------------------------------------------------------------------------------------------------------------

  /** The snippet whose blanks are being filled in: { field, blanks: their texts, tail: what follows the last one, end:
   *  how much of that the caret passes when they are done, fresh: the keyword typed to its end has only just selected the
   *  first one, and the space many people type after a word is not its answer }, or null. */
  let filling = null;

  function stopFilling() {
    filling = null;
  }

  /** After a snippet went in: selects its first blank. Answers whether it has one that was found. In a rich editor
   *  `start` is not known; the snippet is the text before the caret. */
  function fillIn(field, value, start = null) {
    filling = null;
    // A one-line field drops the snippet's line breaks.
    const oneLine = field.el.tagName === "INPUT";
    const flat = (part) => (oneLine ? part.replace(/[\r\n]/g, "") : part);
    const text = flat(value.text);
    const found = value.blanks.map((b) => ({ start: flat(value.text.slice(0, b.start)).length, end: flat(value.text.slice(0, b.end)).length }));
    if (!found.length || field.kind === "docs") return false;
    const last = found[found.length - 1].end;
    const cursor = text === value.text && value.cursorAt >= last ? value.cursorAt - last : text.length - last;
    const next = { field, blanks: found.map((b) => text.slice(b.start, b.end)), tail: text.slice(last), end: cursor };
    if (field.kind === "value") field.el.setSelectionRange(start + found[0].start, start + found[0].end);
    else if (!selectFirstInRich(field.el, next.blanks)) return false;
    filling = next;
    return true;
  }

  /** The text nodes of a rich editor as one text, and where the selection stands in it. */
  function textIn(host) {
    const sel = selectionIn(host);
    if (!sel) return null;
    const nodes = [];
    let text = "";
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      nodes.push({ node: walker.currentNode, at: text.length });
      text += walker.currentNode.data;
    }
    const range = sel.getRangeAt(0);
    const offsetOf = (container, offset) => {
      if (!host.contains(container)) return -1;
      if (container.nodeType === Node.TEXT_NODE) return (nodes.find((n) => n.node === container)?.at ?? -1) + offset;
      const until = document.createRange();
      until.setStart(host, 0);
      until.setEnd(container, offset);
      return nodes.filter((n) => until.comparePoint(n.node, 0) <= 0).reduce((sum, n) => sum + n.node.data.length, 0);
    };
    return { sel, nodes, text, start: offsetOf(range.startContainer, range.startOffset), end: offsetOf(range.endContainer, range.endOffset) };
  }

  function selectInRich({ sel, nodes }, from, to) {
    const at = (offset, ending) => {
      const n = nodes.findLast((x) => (ending ? x.at < offset : x.at <= offset) && x.at + x.node.data.length >= offset) ?? nodes[0];
      return [n.node, offset - n.at];
    };
    const range = document.createRange();
    range.setStart(...at(from, false));
    range.setEnd(...at(to, true));
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /** The first blank of the snippet that ends at the caret: of the texts like it, as many back as the snippet has. */
  function selectFirstInRich(host, blanks) {
    const all = textIn(host);
    if (!all || all.end < 0) return false;
    let at = all.end;
    for (let left = blanks.filter((b) => b === blanks[0]).length; left > 0; left--) {
      at = all.text.slice(0, at).lastIndexOf(blanks[0]);
      if (at < 0) return false;
    }
    selectInRich(all, at, at + blanks[0].length);
    return true;
  }

  /** Tab while blanks are left: selects the next one after the caret, or after the last one puts the caret where the
   *  snippet ends. Answers whether it did, so that Tab does what the page makes of it when there is nothing left to do. */
  function nextBlank() {
    const { field, blanks, tail, end } = filling;
    if (!field.el.isConnected || !isIn(field)) return stopFilling(), false;
    const all = field.kind === "value" ? { text: field.el.value, end: field.el.selectionEnd } : textIn(field.el);
    if (!all || all.end == null || all.end < 0) return stopFilling(), false;
    const select = (from, to) => (field.kind === "value" ? field.el.setSelectionRange(from, to) : selectInRich(all, from, to));
    let next = null;
    for (const blank of new Set(blanks)) {
      const at = all.text.indexOf(blank, all.end);
      if (at >= 0 && (!next || at < next.at)) next = { at, blank };
    }
    if (next) {
      select(next.at, next.at + next.blank.length);
      return true;
    }
    stopFilling();
    const plain = field.kind === "value" ? tail : tail.replace(/\n/g, "");
    if (!plain.trim() || !all.text.startsWith(plain, all.end)) return false;
    const to = all.end + (field.kind === "value" ? end : tail.slice(0, end).replace(/\n/g, "").length);
    select(to, to);
    return true;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Rich text editors (Gmail, Slack, Notion, LinkedIn, help desks ...)
  // ---------------------------------------------------------------------------------------------------------------

  function selectionIn(host) {
    const root = host.getRootNode();
    const sel = typeof root.getSelection === "function" ? root.getSelection() : document.getSelection();
    return sel && sel.rangeCount > 0 ? sel : null;
  }

  /** The page's own world in Firefox, which lets a page read nothing of an object an extension made; Chrome needs none. */
  const theirs = window.wrappedJSObject ?? window;
  const theirObject = (values) => Object.assign(new theirs.Object(), values);

  /** A paste of plain text, as the page itself would get one. Firefox takes no data with a new event, so it is filled
   *  afterwards (from 1.6.0: before, an editor that reads a paste itself got an empty one there). */
  function pasteOf(text) {
    const paste = new theirs.ClipboardEvent("paste", theirObject({ bubbles: true, cancelable: true, composed: true, clipboardData: new theirs.DataTransfer() }));
    paste.clipboardData.setData("text/plain", text);
    return paste;
  }

  /** Tells an editor what is about to go in, as the browser does when a person types, and answers whether the editor put
   *  it in itself. Chrome says nothing of what an extension puts in, and editors that keep the text in a model of their
   *  own (CKEditor, Slate, Lexical) act on nothing else: up to 1.5.0 they lost the snippet or mixed up the text.
   *  `over`: what is selected on the page is to be replaced, which the editor may not know of yet. */
  function takenByEditor(host, inputType, data, over = false) {
    const init = theirObject({ bubbles: true, cancelable: true, composed: true, inputType, data });
    if (over) {
      const { startContainer, startOffset, endContainer, endOffset } = selectionIn(host).getRangeAt(0);
      init.targetRanges = theirs.Array.of(new theirs.StaticRange(theirObject({ startContainer, startOffset, endContainer, endOffset })));
    }
    return !host.dispatchEvent(new theirs.InputEvent("beforeinput", init));
  }

  /** Until the page has drawn what an editor just took (at most 50 ms: a window behind others draws nothing). */
  const drawn = () => new Promise((resolve) => { requestAnimationFrame(() => setTimeout(resolve, 0)); setTimeout(resolve, 50); });

  /** Puts text where the selection is, the way each editor takes it: its first line announced as typing, for the editors
   *  that put it in themselves, and what follows as a paste (every editor reads a paste of plain text as its own lines),
   *  or line by line in one that takes typing but leaves a paste to the browser; plain insertion where the editor takes
   *  neither. */
  async function insertRich(host, text) {
    inserting = true;
    try {
      const end = text.indexOf("\n");
      const line = end < 0 ? text : text.slice(0, end);
      const hadRange = Boolean(selectionIn(host) && !selectionIn(host).isCollapsed);
      const taken = Boolean(
        line && !inMail && selectionIn(host)
          && (takenByEditor(host, "insertText", line, true) || (hadRange && (!selectionIn(host) || selectionIn(host).isCollapsed))),
      );
      if (taken) {
        if (end < 0) return true;
        text = text.slice(end);
        await drawn();
      }
      if (end >= 0 && !host.dispatchEvent(pasteOf(text))) return true;
      if (taken) {
        const rest = text.split("\n").slice(1);
        while (rest.length && takenByEditor(host, "insertLineBreak", null)) {
          const next = rest.shift();
          if (next) takenByEditor(host, "insertText", next);
        }
        if (!rest.length) return true;
        text = `\n${rest.join("\n")}`;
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

  /** The text just before the caret in a rich editor (of the text node it stands in), or null. A space typed at the end of
   *  a line stands there as a non-breaking one, and is read as the space it is. */
  function beforeCaretInRich(host) {
    const sel = selectionIn(host);
    if (!sel || !sel.isCollapsed) return null;
    const node = sel.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE || !host.contains(node)) return null;
    const from = Math.max(0, sel.anchorOffset - LOOK_BACK);
    return { text: node.data.slice(from, sel.anchorOffset).replaceAll("\u00a0", " "), from, node };
  }

  /** Puts the snippet in place of its keyword, node.data[start, end). */
  async function putInRich(host, { node, keyword, capital, start, end, typed = keyword, after = "" }) {
    const snippet = textFor(keyword, capital);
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
    if (!await insertRich(host, value.text)) return;
    await caretInRich(host, value, after);
    if (filling) filling.fresh = typed.toLowerCase() === keyword.toLowerCase();
    counted(value, typed);
  }

  /** The caret after a snippet in a rich editor: in its first blank, at `{cursor}`, or behind `after`. An editor that draws
   *  its text itself puts the caret at the end when it does, so it is moved after that, or at the person's next key. */
  async function caretInRich(host, value, after = "") {
    if (value.blanks.length) {
      await tick();
      if (await fillInRich(host, value)) return;
    }
    const back = value.cursorAt >= 0 ? R.graphemes(value.text.slice(value.cursorAt)) : 0;
    if (value.cursorAt >= 0 ? back : after) await place(drawn, () => moveCaret(host, back ? "backward" : "forward", back || 1));
  }

  /** Moves the caret after a snippet that has just gone in, once the page has it (`ready`), or at the person's next key if
   *  that comes first: a letter typed meanwhile would stand in the wrong place. */
  let placeCaret = null;
  async function place(ready, move) {
    const now = () => { placeCaret = null; move(); };
    placeCaret = now;
    await ready();
    if (placeCaret === now) now();
  }

  /** fillIn() in a rich editor, which may draw what it took a moment later. */
  async function fillInRich(host, value) {
    for (let tries = 0; tries < 3; tries++) {
      await drawn();
      if (fillIn({ kind: "rich", el: host }, value)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Google Docs and Slides
  // ---------------------------------------------------------------------------------------------------------------

  /** The last characters typed since the caret was last put somewhere, and how many before them were let go. */
  let recent = "";
  let gone = 0;

  function forget() {
    recent = "";
    gone = 0;
  }

  /** Remembers what was typed: as much as the longest keyword needs, and what may be typed while a snippet goes in. */
  function remember(text) {
    const keep = (idx.longestFirst[0]?.length ?? 0) + 16;
    recent += text;
    if (recent.length > keep) {
      gone += recent.length - keep;
      recent = recent.slice(-keep);
    }
  }

  function pressInDocs(el, key, keyCode, shiftKey = false) {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, keyCode, which: keyCode, shiftKey, bubbles: true, cancelable: true, composed: true }));
  }

  /** Erases `erase` characters before `behind`, puts `text` there as a paste, and leaves the caret at `{cursor}` (`back`
   *  before the end of `text`) or back behind `behind`. When `behind` ends with a space (e.g. a keyword followed by Space),
   *  stepping left over `behind` instead of erasing and re-pasting it keeps the space intact, because real Google Docs
   *  strips trailing spaces from plain-text pastes; the caret moves in a later task (place), once Docs has the paste. */
  async function replaceInDocs(el, erase, text, back, behind = "") {
    const keepBehind = behind.endsWith(" ");
    const step = keepBehind ? R.graphemes(behind) : 0;
    const pasteText = keepBehind ? text : text + behind;
    const toErase = keepBehind ? erase : erase + R.graphemes(behind);
    const toBack = keepBehind ? back : (back > 0 ? back + R.graphemes(behind) : 0);
    for (let i = 0; i < step; i++) pressInDocs(el, "ArrowLeft", 37);
    for (let i = 0; i < toErase; i++) pressInDocs(el, "Backspace", 8);
    el.dispatchEvent(pasteOf(pasteText));
    forget();
    const move = () => {
      if (toBack > 0) {
        for (let i = 0; i < toBack; i++) pressInDocs(el, "ArrowLeft", 37);
      } else {
        for (let i = 0; i < step; i++) pressInDocs(el, "ArrowRight", 39);
        remember(text + behind);
      }
    };
    if (toBack > 0 || step > 0) await place(tick, move);
    else move();
    counted({ text });
  }

  /** Puts the snippet in place of its keyword, characters [start, end) since the caret was last put somewhere. What was
   *  typed after it meanwhile goes in again behind it (or stays untouched when ending in a trailing space). */
  async function putInDocs(el, { keyword, capital, start, end, typed = keyword }, trail = "") {
    const snippet = textFor(keyword, capital);
    if (snippet == null) return;
    const value = await filled(snippet);
    if (start < gone || recent.slice(start - gone, end - gone) !== typed) return;
    const behind = recent.slice(end - gone);
    const back = value.cursorAt >= 0 ? R.graphemes(value.text.slice(value.cursorAt) + trail) : 0;
    await replaceInDocs(el, R.graphemes(typed), value.text + trail, back, behind);
  }

  /** A real key press in the hidden frame that types nothing by itself, or moves the caret away from what was typed. */
  function keyInDocs(event) {
    const { key } = event;
    if (["Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock", "Dead", "Process", "Unidentified"].includes(key) || event.isComposing) return;
    const shortcut = event.metaKey || (event.ctrlKey && !event.getModifierState("AltGraph"));
    if (key.length === 1 && !shortcut) return; // the character comes with its keypress
    if (key === "Backspace" && !shortcut && !event.altKey) {
      recent = Array.from(recent).slice(0, -1).join("");
      return;
    }
    // Return and Tab end a keyword that waits, and move the caret to a line or a table cell of its own: plain Return
    // goes into the same paste as the snippet (after tick(), so Docs doesn't drop the paste during keydown).
    if ((key === "Enter" || key === "Tab") && !shortcut && expanding) {
      const hit = R.match(idx, `${recent}\n`, gone === 0, composed);
      const field = hit?.after ? fieldOf(deepActive()) : null;
      if (field) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeOffers();
        const { shiftKey, keyCode } = event;
        const at = { ...hit, typed: recent.slice(hit.start, hit.end), start: gone + hit.start, end: gone + hit.end };
        if (key === "Enter" && !shiftKey) {
          void tick().then(() => putInDocs(field.el, at, "\n")).then(forget);
        } else {
          void tick().then(() => putInDocs(field.el, at)).then(() => {
            forget();
            pressInDocs(field.el, key, keyCode, shiftKey);
          });
        }
        return;
      }
    }
    forget();
  }

  const beforeCaret = (field) => (field.kind === "value" ? beforeCaretInValue(field.el)
    : field.kind === "docs" ? { text: recent, from: gone } : beforeCaretInRich(field.el));
  const putIn = (field, at) => (field.kind === "value" ? putInValue(field.el, at)
    : field.kind === "docs" ? putInDocs(field.el, at) : putInRich(field.el, at));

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

  /** Where the keyword being typed stands on the screen, or null. An input does not say it, so its text is laid out once
   *  more; Google Docs draws the person's own caret as an element of the page. */
  function placeOf(field, at, root) {
    if (field.kind === "docs") {
      const r = page.getElementById("kix-current-user-cursor-caret")?.getBoundingClientRect();
      return r?.height ? { left: r.left, top: r.top, bottom: r.bottom } : null;
    }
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
    const dark = !inDocs && matchMedia("(prefers-color-scheme: dark)").matches; // Docs' paper is white either way
    const c = dark ? { paper: "#1C1917", ink: "#F2EFE9", muted: "#A59D93", line: "#3A3531", key: "#F0795F", first: "#2A2522" }
      : { paper: "#FFFFFF", ink: "#1C1917", muted: "#6B645C", line: "#E2DDD3", key: "#BE301A", first: "#F7F5F0" };
    closeOffers();
    const host = node("div", inMail ? {} : { all: "initial" });
    if (inMail) host.setAttribute(LIST, "");
    Object.assign(host.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", display: "block" });
    const root = host.attachShadow({ mode: "closed" });
    ((inDocs ? null : field.el.closest("dialog[open]")) ?? page.fullscreenElement ?? page.documentElement).append(host);
    const place = placeOf(field, at, root);
    if (!place) return host.remove();
    const list = node("div", {
      boxSizing: "border-box", width: "320px", maxWidth: "calc(100vw - 16px)", padding: "4px", background: c.paper, color: c.ink,
      border: `1px solid ${c.line}`, borderRadius: "8px", boxShadow: "0 8px 24px rgba(28,25,23,.18)", font: '13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif',
      textAlign: "left", direction: "ltr", cursor: "default", userSelect: "none",
    });
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Slashtype");
    found.keywords.forEach((keyword, i) => {
      const row = node("div", { display: "flex", alignItems: "baseline", gap: "10px", padding: onPhone ? "13px 10px" : "7px 8px", borderRadius: "5px", cursor: "pointer", background: i === 0 ? c.first : "transparent" });
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(i === 0));
      const [key, name] = [
        node("span", { flex: "none", maxWidth: "50%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: c.key, font: "600 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" }, keyword),
        node("span", { flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: c.muted }, names.get(keyword)?.slice(0, 90) || ""),
      ];
      key.dir = name.dir = "auto";
      row.append(key, name);
      if (i === 0 && !onPhone) row.append(node("span", { flex: "none", color: c.muted, border: `1px solid ${c.line}`, borderRadius: "4px", padding: "0 5px", fontSize: "11px" }, "Tab"));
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
    // On a phone the keyboard covers the lower part of the page; what is left of it is the visual viewport.
    const seen = onPhone && view.visualViewport ? view.visualViewport.offsetTop + view.visualViewport.height : view.innerHeight;
    const below = place.bottom + 6 + size.height <= seen || place.top - 6 - size.height < 0;
    const want = { left: Math.max(8, Math.min(place.left, view.innerWidth - size.width - 8)), top: below ? place.bottom + 6 : place.top - 6 - size.height };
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

  /** A phone's keyboard may make the first letter of a sentence a capital, so "/addr" comes out as "/Addr": here the text
   *  as the person keeps the keyword, where no keyword begins with that capital. */
  function asKept(text) {
    const at = onPhone ? /[^\p{L}\p{M}\p{N}\s](\p{Lu})\S*\s?$/u.exec(text) : null;
    if (!at) return text;
    const small = at[1].toLowerCase();
    const known = (start) => idx.prefixes.has(start) || idx.set.has(start);
    if (small.length !== at[1].length || known(at[0][0] + at[1]) || !known(at[0][0] + small)) return text;
    return text.slice(0, at.index + 1) + small + text.slice(at.index + 1 + small.length);
  }

  /** After a key: a keyword that is complete becomes its snippet; one still being typed is offered what it may become. */
  async function look(field, typed, complete, late = false, waitDraw = false) {
    const turn = ++looks;
    await (waitDraw ? drawn() : tick());
    const read = beforeCaret(field);
    if (!read) return closeOffers();
    const before = { ...read, text: asKept(read.text) };
    if (complete && before.text.endsWith(typed)) {
      const hit = R.match(idx, before.text, before.from === 0, late);
      if (hit) {
        begun = false;
        closeOffers();
        await putIn(field, { ...hit, typed: read.text.slice(hit.start, hit.end), node: before.node, start: before.from + hit.start, end: before.from + hit.end });
        return;
      }
    }
    if (turn !== looks || !begun) return;
    const found = offering && !pageHasList(field.el) ? R.offers(idx, before.text, before.from === 0) : null;
    if (!found || (inDocs && found.typed[0] === "@")) { // Google Docs opens a list of its own for "@"
      closeOffers();
      begun = idx.firstSigns.has(typed);
      return;
    }
    const end = before.from + before.text.length;
    showOffers(field, found, { node: before.node, start: end - found.typed.length, end, typed: read.text.slice(-found.typed.length) });
  }

  function typedInto(event, typed, late, { target = null, waitDraw = false } = {}) {
    const complete = !inDocs && typed !== "" && R.mayExpand(idx, typed);
    if (offering && idx.firstSigns.has(typed)) begun = true;
    if (!complete && !begun) return;
    const node = target ?? (typeof event.composedPath === "function" ? event.composedPath()[0] : event.target);
    const field = fieldOf(node) ?? fieldOf(deepActive());
    if (field) void look(field, typed, complete, late, waitDraw);
  }

  /** In Google Docs what was typed is known at the key itself, so a keyword is found there, however fast the next key
   *  comes; the snippet goes in once Docs has the key. */
  function typedInDocs(event, typed, late) {
    const hit = R.mayExpand(idx, typed) ? R.match(idx, recent, gone === 0, late) : null;
    const field = hit ? fieldOf(deepActive()) : null;
    if (!field) return typedInto(event, typed, late);
    begun = false;
    looks++;
    closeOffers();
    const at = { ...hit, typed: recent.slice(hit.start, hit.end), start: gone + hit.start, end: gone + hit.end };
    void tick().then(() => putInDocs(field.el, at));
  }

  const mayLook = () => !inserting && expanding && idx.set.size > 0 && performance.now() - pressedAt <= PRESSED_WITHIN;

  document.addEventListener("input", (event) => {
    // What an input method puts in is read when it hands the word over (compositionend, below), not while it is made.
    if (inDocs || event.isComposing || event.inputType === "insertCompositionText") return;
    const late = composed;
    composed = false;
    if (!event.isTrusted || !mayLook()) return;
    typedInto(event, event.inputType === "insertText" && typeof event.data === "string" && Array.from(event.data).length === 1 ? event.data : "", late);
  }, true);

  // Editors that keep the text in a model of their own (CKEditor, Slate, Lexical, Trix) cancel beforeinput and draw
  // the text themselves, so the browser never fires input: watch for a cancelled beforeinput and read once drawn.
  document.addEventListener("beforeinput", (event) => {
    if (inDocs || !event.isTrusted || event.isComposing || event.inputType === "insertCompositionText") return;
    const target = typeof event.composedPath === "function" ? event.composedPath()[0] : event.target;
    const typed = event.inputType === "insertText" && typeof event.data === "string" && Array.from(event.data).length === 1 ? event.data : "";
    const late = composed;
    setTimeout(() => {
      if (!event.defaultPrevented || !mayLook()) return;
      composed = false;
      typedInto(event, typed, late, { target, waitDraw: true });
    }, 0);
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
    if (inDocs && composed && expanding) remember(event.data);
    if (composed && mayLook()) (inDocs ? typedInDocs : typedInto)(event, Array.from(event.data).at(-1), false);
  }, true);

  window.addEventListener("keydown", (event) => {
    if (!event.isTrusted) return;
    placeCaret?.();
    pressedAt = performance.now();
    if (inDocs && !(shown && (event.key === "Tab" || event.key === "Escape"))) keyInDocs(event);
    if (event.isComposing) return;
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    const fresh = filling?.fresh && isIn(filling.field);
    if (filling) filling.fresh = false;
    if (fresh && plain && event.key === " ") {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // A blank is selected or being filled in: Tab goes to the next, Escape leaves the rest as they are (and closes
    // nothing on the page: an unsaved note may stand in a window that Escape closes).
    if (!shown && filling && plain && (event.key === "Tab" || event.key === "Escape")) {
      if (event.key === "Escape" ? !isIn(filling.field) : !nextBlank()) return stopFilling();
      if (event.key === "Escape") stopFilling();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!shown) return;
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
  if (inDocs) {
    window.addEventListener("keypress", (event) => {
      if (!event.isTrusted || event.isComposing || Array.from(event.key).length !== 1) return;
      const late = composed;
      composed = false;
      if (!expanding) return forget();
      remember(event.key);
      if (mayLook()) typedInDocs(event, event.key, late);
    }, true);
    page.addEventListener("mousedown", (event) => {
      if (event.target === shown?.host) return;
      placeCaret?.();
      forget();
      closeOffers();
    }, true);
    page.addEventListener("scroll", closeOffers, true);
    view.addEventListener("resize", closeOffers);
    window.addEventListener("blur", forget);
  }
  document.addEventListener("focusout", (event) => {
    closeOffers();
    // Another field of the page, not another window (looking something up and coming back goes on with the same note).
    if (filling && event.relatedTarget) stopFilling();
  }, true);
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

  // ---------------------------------------------------------------------------------------------------------------
  // A snippet chosen in the toolbar's search, put into the field the cursor is in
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
      if (!fillIn(field, value, start)) el.setSelectionRange(caretAt, caretAt);
    } else if (field.kind === "docs") {
      return replaceInDocs(field.el, 0, value.text, value.cursorAt >= 0 ? R.graphemes(value.text.slice(value.cursorAt)) : 0);
    } else {
      if (!await insertRich(field.el, value.text)) return;
      await caretInRich(field.el, value);
    }
    counted(value);
  }

  /* The choice reaches every frame of the page, and the cursor is in one of them. A frame cannot tell by itself: an
   * editor's frame (TinyMCE's, the hidden one of Google Docs) names its body as the active element whether the person is
   * in it, has left it or never was. Only the page around it knows. So the top page starts, and a page whose active
   * element is a frame hands the choice's `pass` to that frame, down to the one the cursor is in: it alone takes the
   * snippet, or says that it has no field for it. The pass is a random word of that one choice (popup.js), and it is all
   * a page could see of this. */
  let chosen = null;
  let reached = "";

  function takeChosen() {
    const { keyword, pass, until, sendResponse } = chosen;
    chosen = null;
    if (Date.now() > until) return;
    const active = deepActive();
    if (/^I?FRAME$/.test(active?.tagName)) {
      active.contentWindow?.postMessage({ slashtypePass: pass }, "*");
      return;
    }
    const field = fieldOf(active);
    const text = texts.get(String(keyword));
    const inserted = field !== null && text != null;
    sendResponse({ inserted });
    if (inserted) setTimeout(() => void insertChosen(field, text), 120);
  }

  if (window !== window.top) {
    window.addEventListener("message", (event) => {
      const pass = event.source === window.parent && event.data?.slashtypePass;
      if (typeof pass !== "string") return;
      event.stopImmediatePropagation();
      reached = pass;
      if (chosen?.pass === pass) takeChosen();
    }, true);
  }

  api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "slashtype:sending") {
      begun = false;
      closeOffers();
      sendResponse({ closed: true });
      return undefined;
    }
    if (message?.type !== "slashtype:insert") return undefined;
    chosen = { ...message, sendResponse };
    if (window === window.top || reached === chosen.pass) takeChosen();
    return true;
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

  // The website's importer (background.js, IMPORT_PAGE): it reads another app's file in this tab, and hands the snippets
  // over when the person presses its button. The background answers that page alone; no page is ever told a snippet.
  if (location.hostname === "slashtype.co" && location.pathname === "/import-snippets" && window === window.top) {
    const tell = (words) => window.postMessage({ from: "slashtype-extension", ...words }, location.origin);
    const here = async () => {
      // An extension that was updated or removed since this page opened throws here: the page then hears nothing.
      try {
        const room = await api.runtime.sendMessage({ type: "slashtype:room" });
        if (room) tell({ says: "here", ...room });
      } catch { /* the page goes on without the extension */ }
    };
    window.addEventListener("message", async (event) => {
      if (event.source !== window || event.origin !== location.origin || event.data?.from !== "slashtype-site") return;
      if (event.data.says === "hello") void here();
      if (event.data.says !== "bring") return;
      let answer = null;
      try { answer = await api.runtime.sendMessage({ type: "slashtype:bring", snippets: event.data.snippets }); } catch { /* as above */ }
      tell({ says: "brought", ...(answer ?? { ok: false }) });
    });
    void here();
  }
})();
