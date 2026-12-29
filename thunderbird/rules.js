/*
 * Slashtype for the browser: when a typed keyword expands, and how a snippet's placeholders are filled. The same rules
 * as the Mac app (mac/Sources/Matcher.swift and Placeholders.swift) and the website (apps/app/src/lib/slashtype/
 * keywords.ts and placeholders.ts), stated once more here because this file runs inside the browser extension as it is,
 * with no build step (the content script, the popup and the tests load it).
 *
 *   - A keyword expands the moment its last character is typed, when it starts the text or follows a space or
 *     punctuation, never inside a word or a path ("src/fix", "~/local", "http://x.com/cc"). Where words have no spaces
 *     between them (Chinese, Japanese, Thai) one that begins with a sign may follow a letter ("地址是/addr").
 *   - When one keyword is the start of another ("/mo" and "/monitor"), the shorter waits for the next key: a space,
 *     Return, Tab or punctuation expands it (and stays after the text); a letter or digit goes on towards the longer.
 *   - A keyword that is a plain word ("pt", "omw", "24h") always waits like that, so it never cuts into a longer word
 *     ("ptosis"). Typed with a capital ("Pt"), its text begins with one too; "PT" is left alone.
 *
 * Placeholders: {clipboard}, {cursor}, {date}, {time}, {datetime}, {day}, {uuid}, with Raycast's attributes
 * ({date format="yyyy-MM-dd" offset="+3d"}) or Alfred's spelling ({date:short}, {date +1w:dd.MM.yy}). Anything else in
 * braces types as written.
 *
 * Blanks (from 1.7.0; the Mac app from 0.3.19): words in square brackets stand for something to fill in ("[situation]",
 * "[first name]"). The first is selected once the snippet is in, and Tab goes to the next.
 */
(function (root) {
  "use strict";

  const LETTERISH = /[\p{L}\p{M}\p{N}]/u;
  const SPACE = /\s/u;
  /** Characters that keep a path, an address or a word going: a keyword never starts right after one of them. */
  const JOINERS = new Set(["/", "\\", ".", ":", "_", "-", "~", "@", "$", "%", "#", "&", "=", "+"]);

  /** The letters of languages written without spaces between words. */
  const SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー]/u;

  /** Whether a keyword may start right after `previous`; `sign`: it begins with a sign, such as "/". */
  function startsAfter(previous, sign = false) {
    if (SPACE.test(previous) || (sign && SPACELESS.test(previous))) return true;
    if (LETTERISH.test(previous)) return false;
    return !JOINERS.has(previous);
  }

  /** Whether `character` ends a word, so a keyword waiting for its next key expands. */
  function ends(character) {
    if (SPACE.test(character)) return true;
    if (LETTERISH.test(character)) return false;
    return !["_", "-", "/"].includes(character);
  }

  function lastCodePoint(text) {
    const tail = Array.from(text.slice(-2));
    return tail[tail.length - 1] || "";
  }

  /** Whether a keyword begins and ends as ordinary words do, in a language that puts spaces between words. */
  function isPlainWord(keyword) {
    const chars = Array.from(keyword);
    return [chars[0], chars[chars.length - 1]].every((c) => c && LETTERISH.test(c) && !SPACELESS.test(c));
  }

  /** The text with its first letter as a capital. */
  function capitalized(text) {
    const first = Array.from(text.slice(0, 2))[0] || "";
    const capital = first.toUpperCase();
    return Array.from(capital).length === 1 ? capital + text.slice(first.length) : text;
  }

  /** The library's keywords, ready to match: the keywords, every start of one (and each plain word itself, which waits
   *  for its end), each keyword's last character, the signs keywords begin with ("/", ";"), where the list of offers may
   *  start, and every way a keyword may be typed, the longest first ("Pt" for "pt", unless "Pt" is one of its own). */
  function index(keywords) {
    const set = new Set();
    for (const raw of keywords || []) {
      const keyword = String(raw || "");
      if (keyword && !SPACE.test(keyword)) set.add(keyword);
    }
    const capitals = new Map();
    for (const keyword of set) {
      if (!isPlainWord(keyword) || keyword !== keyword.toLowerCase()) continue;
      const capital = capitalized(keyword);
      if (capital !== keyword && !set.has(capital)) capitals.set(capital, keyword);
    }
    const prefixes = new Set();
    const lastChars = new Set();
    const firstSigns = new Set();
    for (const keyword of [...set, ...capitals.keys()]) {
      const chars = Array.from(keyword);
      for (let i = 1; i < chars.length; i++) prefixes.add(chars.slice(0, i).join(""));
      if (isPlainWord(keyword)) prefixes.add(keyword);
      lastChars.add(chars[chars.length - 1]);
      if (!LETTERISH.test(chars[0])) firstSigns.add(chars[0]);
    }
    const byLength = (a, b) => b.length - a.length;
    const longestFirst = [...set].sort(byLength);
    const spellings = [...set, ...capitals.keys()].sort(byLength);
    return { set, capitals, prefixes, lastChars, firstSigns, longestFirst, spellings };
  }

  /** Whether a typed character could finish a keyword or end a waiting one (cheap test before reading the field). */
  function mayExpand(idx, character) {
    return idx.set.size > 0 && (idx.lastChars.has(character) || ends(character));
  }

  /**
   * What to expand, given the text before the caret (ending with the character just typed). `atStart` says whether
   * that text begins where the field (or the block) begins. Answers { keyword, start, end, after }: replace
   * text[start, end) with the snippet; `after` is the character that ended a waiting keyword, which stays after it.
   * `capital: true` beside them when a plain word was typed with a capital, so its text begins with one.
   * `late`: the text before that character came through an input method (Korean, Japanese, Chinese, an accent made of
   * two keys), which hands a word over only with the key after it, so any keyword may have waited for this one.
   */
  function match(idx, text, atStart, late = false) {
    if (!text || idx.set.size === 0) return null;
    const boundaryAt = (source, start) =>
      start === 0 ? atStart : startsAfter(lastCodePoint(source.slice(0, start)), !LETTERISH.test(source[start]));
    const found = (typed, end, after) => {
      const keyword = idx.capitals.get(typed);
      return { keyword: keyword ?? typed, start: end - typed.length, end, after, ...(keyword ? { capital: true } : {}) };
    };
    for (const typed of idx.spellings) {
      if (!idx.prefixes.has(typed) && text.endsWith(typed) && boundaryAt(text, text.length - typed.length)) return found(typed, text.length, "");
    }
    const last = lastCodePoint(text);
    if (!ends(last)) return null;
    const head = text.slice(0, text.length - last.length);
    for (const typed of idx.spellings) {
      if (!late && !idx.prefixes.has(typed)) continue;
      if (head.endsWith(typed) && boundaryAt(head, head.length - typed.length)) return found(typed, head.length, last);
    }
    return null;
  }

  /**
   * The snippets a person may be on their way to: the keywords that start with what stands before the caret, once two
   * characters of one are there ("/s"), where a keyword may start. Only keywords that begin with a sign, so no ordinary
   * word is ever answered with a list. Answers { typed, keywords } (at most `most`, the shortest first), or null.
   */
  function offers(idx, text, atStart, most = 5) {
    if (!text || idx.set.size === 0) return null;
    const longest = Math.min(text.length, idx.longestFirst[0].length);
    for (let n = longest; n >= 2; n--) {
      const typed = text.slice(-n);
      if (SPACE.test(typed) || LETTERISH.test(typed[0])) continue;
      if (typed.length === text.length ? !atStart : !startsAfter(lastCodePoint(text.slice(0, -n)), true)) continue;
      const keywords = [...idx.set].filter((k) => k.startsWith(typed)).sort((a, b) => a.length - b.length || a.localeCompare(b));
      if (keywords.length) return { typed, keywords: keywords.slice(0, most) };
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Placeholders
  // ---------------------------------------------------------------------------------------------------------------

  const NAMES = "clipboard|cursor|datetime|date|time|day|uuid";
  const TOKEN = new RegExp(
    `(?<!\\{)\\{(${NAMES})((?:\\s+[+-]\\d+[mhdwMy])*)(?::([^{}\\n]+))?((?:\\s+[a-z]+=(?:"[^"\\n]*"|[^\\s"{}]+))*)\\s*\\}(?!\\})`,
    "g",
  );
  const ATTRIBUTE = /([a-z]+)=(?:"([^"\n]*)"|([^\s"{}]+))/g;
  const OFFSET = /([+-])(\d+)([mhdwMy])/g;
  const STYLES = ["short", "medium", "long", "full"];
  const CURSOR = "\u0000cursor\u0000";

  function parts(match) {
    const name = match[1];
    const offsets = match[2] || "";
    const colon = match[3] === undefined ? undefined : match[3].trim();
    const attributes = {};
    for (const a of (match[4] || "").matchAll(ATTRIBUTE)) attributes[a[1]] = a[2] ?? a[3] ?? "";
    const isDate = ["date", "time", "datetime", "day"].includes(name);
    const keys = Object.keys(attributes);
    let filled = true;
    if (!isDate && (offsets.trim() || colon !== undefined || keys.length > 0)) filled = false;
    if (keys.some((k) => k !== "format" && k !== "offset")) filled = false;
    if (colon !== undefined && attributes.format !== undefined) filled = false;
    return { name, offsets, colon, attributes, filled };
  }

  /** Whether the text holds a {clipboard} Slashtype fills (so the clipboard is read only when it is needed). */
  function needsClipboard(text) {
    if (!text || !text.includes("{clipboard")) return false;
    for (const m of text.matchAll(TOKEN)) {
      const p = parts(m);
      if (p.filled && p.name === "clipboard") return true;
    }
    return false;
  }

  function addMonths(date, months) {
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + months);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
  }

  function shift(now, terms) {
    const date = new Date(now.getTime());
    for (const t of terms.matchAll(OFFSET)) {
      const n = (t[1] === "-" ? -1 : 1) * Number(t[2]);
      switch (t[3]) {
        case "m": date.setMinutes(date.getMinutes() + n); break;
        case "h": date.setHours(date.getHours() + n); break;
        case "d": date.setDate(date.getDate() + n); break;
        case "w": date.setDate(date.getDate() + 7 * n); break;
        case "M": addMonths(date, n); break;
        default: addMonths(date, 12 * n);
      }
    }
    return date;
  }

  const pad = (n, width) => String(n).padStart(width, "0");

  /** A date in a Unicode pattern (the patterns macOS, Raycast and Alfred use): yyyy-MM-dd, d MMM, HH:mm, EEEE ... */
  function formatPattern(date, pattern, locale) {
    const name = (options) => new Intl.DateTimeFormat(locale, options).format(date);
    const part = (options, type) => new Intl.DateTimeFormat(locale, options).formatToParts(date).find((p) => p.type === type)?.value ?? "";
    let out = "";
    for (let i = 0; i < pattern.length; ) {
      const c = pattern[i];
      if (c === "'") {
        if (pattern[i + 1] === "'") { out += "'"; i += 2; continue; }
        const close = pattern.indexOf("'", i + 1);
        out += close < 0 ? pattern.slice(i + 1) : pattern.slice(i + 1, close);
        i = close < 0 ? pattern.length : close + 1;
        continue;
      }
      if (!/[A-Za-z]/.test(c)) { out += c; i++; continue; }
      let n = 1;
      while (pattern[i + n] === c) n++;
      i += n;
      const h = date.getHours();
      switch (c) {
        case "G": out += n >= 4 ? "Anno Domini" : "AD"; break;
        case "y": case "Y": case "u": out += n === 2 ? pad(date.getFullYear() % 100, 2) : pad(date.getFullYear(), n); break;
        case "M": case "L":
          out += n === 1 ? String(date.getMonth() + 1) : n === 2 ? pad(date.getMonth() + 1, 2)
            : name({ month: n === 3 ? "short" : n === 4 ? "long" : "narrow" });
          break;
        case "d": out += pad(date.getDate(), n); break;
        case "D": {
          const start = new Date(date.getFullYear(), 0, 0);
          out += pad(Math.floor((date - start) / 86400000), n);
          break;
        }
        case "E": case "e": case "c":
          if ((c === "e" || c === "c") && n <= 2) { out += pad(date.getDay() + 1, n); break; }
          out += name({ weekday: n === 4 ? "long" : n >= 5 ? "narrow" : "short" });
          break;
        case "a": case "b": case "B": out += part({ hour: "numeric", hour12: true }, "dayPeriod") || (h < 12 ? "AM" : "PM"); break;
        case "h": out += pad(h % 12 === 0 ? 12 : h % 12, n); break;
        case "H": out += pad(h, n); break;
        case "k": out += pad(h === 0 ? 24 : h, n); break;
        case "K": out += pad(h % 12, n); break;
        case "m": out += pad(date.getMinutes(), n); break;
        case "s": out += pad(date.getSeconds(), n); break;
        case "S": out += pad(date.getMilliseconds(), 3).slice(0, n).padEnd(n, "0"); break;
        case "z": case "v": case "V": case "O":
          out += part({ timeZoneName: n >= 4 ? "long" : "short" }, "timeZoneName");
          break;
        case "Z": case "x": case "X": {
          const offset = -date.getTimezoneOffset();
          const sign = offset >= 0 ? "+" : "-";
          const abs = Math.abs(offset);
          out += `${sign}${pad(Math.floor(abs / 60), 2)}${n >= 3 && c !== "Z" ? ":" : ""}${pad(abs % 60, 2)}`;
          break;
        }
        default: out += c.repeat(n);
      }
    }
    return out;
  }

  function uuid() {
    if (root.crypto?.randomUUID) return root.crypto.randomUUID();
    const b = root.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  function valueOf(match, now, clipboard, locale) {
    const p = parts(match);
    if (!p.filled) return null;
    if (p.name === "clipboard") return clipboard || "";
    if (p.name === "cursor") return CURSOR;
    if (p.name === "uuid") return uuid().toUpperCase();
    const moment = shift(now, `${p.offsets} ${p.attributes.offset ?? ""}`);
    const pattern = p.attributes.format ?? (p.colon !== undefined && !STYLES.includes(p.colon) ? p.colon : undefined);
    if (pattern) return formatPattern(moment, pattern, locale);
    if (p.name === "day") return new Intl.DateTimeFormat(locale, { weekday: "long" }).format(moment);
    const style = p.colon !== undefined && STYLES.includes(p.colon) ? p.colon : undefined;
    const options = {};
    if (p.name !== "time") options.dateStyle = style ?? "medium";
    if (p.name !== "date") options.timeStyle = style ?? "short";
    return new Intl.DateTimeFormat(locale, options).format(moment);
  }

  // The same pattern as the Mac app's (mac/Sources/Placeholders.swift, blanks): a bracket that starts with a letter (or
  // a number in words, "[2 to 3]"), on one line, not part of a word ("client[s]"), a link, a list index or code. Scripts
  // that put words together without a space ("お客様[名前]", "ל[שם]") may have one right after a letter.
  const BLANK = /(?<![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}_\])!\\[$])\[(?=\p{L}|\d[^[\]\n]* [^[\]\n]*\p{L}|\d[^[\]\n]*\p{L}[^[\]\n]* )([^[\]\n"`{}<>=\\|]{2,60})\](?![([]|: ?https?:)/gu;

  /** The blanks of a snippet's text, in order: { start, end }. A label in capitals that opens a line ("[URGENT] ...") is
   *  part of the text, and so is "[sic]". Brackets that are the whole snippet are a mark the person writes ("[inaudible]",
   *  "[crosstalk]" in a transcript), never something to fill in. */
  function blanks(text) {
    if (!text || !text.includes("[")) return [];
    const found = [];
    for (const m of text.matchAll(BLANK)) {
      const opensLine = m.index === 0 || text[m.index - 1] === "\n";
      if (m[1] === "sic" || (opensLine && m[1] === m[1].toUpperCase() && m[1] !== m[1].toLowerCase())) continue;
      if (m[0] === text.trim()) return [];
      found.push({ start: m.index, end: m.index + m[0].length });
    }
    return found;
  }

  /** The person's own day, as "2026-12-24". */
  const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  /** The characters a snippet (as `fill` answers it) typed for the person: its text without the blanks they fill in,
   *  less the keyword. */
  function typedFor({ text, blanks: open = [] }, keyword = "") {
    return Math.max(0, graphemes(text) - open.reduce((n, b) => n + graphemes(text.slice(b.start, b.end)), 0) - graphemes(keyword));
  }

  /**
   * The snippet's text with its placeholders filled. `cursorAt` is where the first {cursor} leaves the cursor (an index
   * into `text`), or -1 when it has none. `blanks` are the places to fill in, in order ({ start, end } in `text`): only
   * those the snippet itself was written with, never brackets that came out of the clipboard.
   */
  function fill(text, { now = new Date(), clipboard = "", locale } = {}) {
    if (!text) return { text: "", cursorAt: -1, blanks: [] };
    let out = "";
    let last = 0;
    let cursorAt = -1;
    const written = blanks(text);
    const found = [];
    const take = (until) => {
      for (const b of written) if (b.start >= last && b.end <= until) found.push({ start: out.length + b.start - last, end: out.length + b.end - last });
      out += text.slice(last, until);
    };
    for (const m of text.matchAll(TOKEN)) {
      const value = valueOf(m, now, clipboard, locale);
      if (value === null) continue;
      take(m.index);
      if (value === CURSOR) {
        if (cursorAt < 0) cursorAt = out.length;
      } else {
        out += value;
      }
      last = m.index + m[0].length;
    }
    take(text.length);
    return { text: out, cursorAt, blanks: found };
  }

  /** How many characters a person sees in `text` (so the cursor moves back by what they see). */
  function graphemes(text) {
    if (!text) return 0;
    if (root.Intl?.Segmenter) return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].length;
    return Array.from(text).length;
  }

  root.SlashtypeRules = { startsAfter, ends, isPlainWord, capitalized, index, mayExpand, match, offers, needsClipboard, fill, blanks, typedFor, dayOf, formatPattern, graphemes };
})(typeof globalThis !== "undefined" ? globalThis : this);
