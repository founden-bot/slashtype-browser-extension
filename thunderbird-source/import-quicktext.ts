/**
 * Quicktext, Thunderbird's best-known add-on for templates. Its storage export (Quicktext Manager, Storage
 * Locations, Export) is JSON, { templates: { groups: [{ name }], texts: [[{ name, text, type, keyword, ... }]] } },
 * and the files of version 5 and older are XML, <quicktext version="2"> with a <menu> per group (its source,
 * quicktext.mjs and manager.js of 7.0.3, read 24 Dec 2026).
 *
 * - Most of its people pick a template from a menu and give it no keyword, so one without gets its name as its keyword
 *   ("Payment reminder" is /payment-reminder). One with a keyword keeps it: Quicktext waits for Tab after it, so these
 *   come in as they are, and expand at the space after them (slashByDefault).
 * - An HTML template comes in as its text: Slashtype's snippets are plain text.
 * - [[CURSOR]], [[CLIPBOARD]], [[DATE]] and [[TIME]] become Slashtype's own, and [[TEXT=group|name]] the text of that
 *   template. Recipient and sender details, questions and selected text become manual Tab fields. A choice is a prompt
 *   for its value, never an automatic choice. An attachment (from version 7 a tag in the text), a recipient and a notice
 *   print nothing there and are taken out. Every other tag stays as written, and the import says so.
 * - A template that runs a script or fetches a file is left out with that reason.
 */
import { cleanBlankLabel, findBlanks } from "./import-blanks";

type Read = { entries: Record<string, unknown>[]; unsupported: { keyword: string; reason: string }[] };
type Template = { group: string; name: string; text: string; html: boolean; keyword: string };

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß",
  eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", euro: "€", copy: "©", reg: "®", ndash: "\u2013", mdash: "\u2014", hellip: "…",
  bdquo: "„", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", bull: "•", middot: "·", rarr: "→",
};
function unescaped(raw: string): string {
  return raw.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (whole, hex?: string, digits?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(digits);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** The text of an HTML template as a person reads it: lines where it breaks, a dash for a list, a link's address. */
export function plainText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->|<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*>(.*?)<\/a>/gi, (_, _q, href: string, label: string) => {
      const shown = label.replace(/<[^>]*>/g, "").trim();
      const address = href.replace(/^mailto:/i, "");
      return !shown || shown === address || address.replace(/^https?:\/\/|\/$/g, "") === shown.replace(/^https?:\/\/|\/$/g, "") ? shown || address : `${shown} (${address})`;
    })
    .replace(/<\/(?:div|tr|li)> ?(?=<(?:div|tr|li)\b)/gi, "") // one line break between two lines, not two
    .replace(/ ?<br\b[^>]*> ?/gi, "\n")
    .replace(/ ?<li\b[^>]*> ?/gi, "\n- ")
    .replace(/<\/t[dh]>/gi, "\t")
    .replace(/ ?<\/?(?:p|h[1-6]|ul|ol|table|blockquote)\b[^>]*> ?/gi, "\n\n")
    .replace(/ ?<\/?(?:div|tr|hr|li)\b[^>]*> ?/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return unescaped(text).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

// https://github.com/jobisoft/quicktext/wiki/List-of-all-supported-tags
// Only the label of an INPUT belongs in a draft. Leave its choices, defaults and separators in the source file.
const FIELD = /\[\[(TO|FROM|INPUT|SELECTION)(?:[=_]([^[\]\r\n|]*)(?:\|[^[\]\r\n]*)?)?\]\]/gi;
const CONTACT = new Map([
  ["firstname", "first name"], ["lastname", "last name"], ["fullname", "full name"],
  ["displayname", "display name"], ["nickname", "nickname"], ["email", "email"],
]);

function manualFields(text: string): string {
  const parts: string[] = [];
  let at = 0;
  for (const match of text.matchAll(FIELD)) {
    const type = match[1].toUpperCase();
    const original = (match[2] ?? "").trim();
    const detail = CONTACT.get(original.toLowerCase()) ?? original;
    const label = type === "INPUT" ? cleanBlankLabel(original, "text")
      : type === "SELECTION" ? "selection"
      : type === "FROM" ? cleanBlankLabel("sender " + detail, "sender")
      : cleanBlankLabel(detail, "recipient");
    const field = "[" + label + "]";
    const end = match.index + match[0].length;
    const between = text.slice(at, match.index);
    // Two consecutive fields need a separator to be selectable. Never insert spaces into a URL or word.
    // If a field would be literal there, leave its tag visible for review.
    const prefix = between === "" && at > 0 ? " " : between;
    const tail = text.slice(end, end + 9);
    // The line after it stands for the rest of the template: brackets that are a whole snippet are a mark, not a field.
    const context = prefix.slice(-2) + field + (tail.startsWith("[[") ? " " : tail) + "\n.";
    if (!findBlanks(context).some(b => b.start === prefix.slice(-2).length)) continue;
    parts.push(prefix, field);
    at = end;
  }
  return parts.join("") + text.slice(at);
}
const FETCHED = /\[\[(?:E?SCRIPT|CSCRIPT|URL|FILE|VFSFILE|IMAGE)\b/i;

/** Tags that print nothing: with the line break after them, as Quicktext itself takes them out. */
const SILENT = /\[\[(?:ATTACHMENT|HEADER|ALERT)=(?:\[\[[^\]\n]*\]\]|(?!\]\])[^\n])*\]\]\n?/gi;

function withPlaceholders(text: string): string {
  const out = text
    .replace(SILENT, "")
    .replace(/\[\[CURSOR\]\]/gi, "{cursor}")
    .replace(/\[\[CLIPBOARD(?:=[^\]\n]*)?\]\]/gi, "{clipboard}")
    .replace(/\[\[DATE(?:[=_](?:short))?\]\]/gi, "{date}")
    .replace(/\[\[DATE[=_]long\]\]/gi, "{date:long}")
    .replace(/\[\[DATE[=_]monthname\]\]/gi, '{date format="MMMM"}')
    .replace(/\[\[TIME(?:[=_]noseconds)?\]\]/gi, "{time}")
    .replace(/\[\[TIME[=_]seconds\]\]/gi, '{date format="HH:mm:ss"}');
  return manualFields(out);
}

const word = (value: unknown) => (typeof value === "string" ? value : "");

/** Whether a JSON file is Quicktext's, by the two lists its templates are kept in. */
export function isQuicktext(data: unknown): data is { templates: { groups: unknown[]; texts: unknown[] } } {
  const templates = data && typeof data === "object" ? (data as { templates?: { groups?: unknown; texts?: unknown } | null }).templates : null;
  return !!templates && Array.isArray(templates.groups) && Array.isArray(templates.texts);
}

export function quicktextEntries(data: { templates: { groups: unknown[]; texts: unknown[] } }): Read {
  return read(data.templates.texts.flatMap((texts, i) => (Array.isArray(texts) ? texts : []).map((t: Record<string, unknown> | null): Template => ({
    group: word((data.templates.groups[i] as { name?: unknown } | undefined)?.name),
    name: word(t?.name).trim(), text: word(t?.text), html: t?.type === "text/html" || String(t?.type) === "1", keyword: word(t?.keyword).trim(),
  }))));
}

/** The XML of version 5 and older. What it keeps in CDATA is escaped first, so a tag in a template's text is no tag of the file. */
export function quicktextXmlEntries(content: string): Read {
  const xml = content.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, raw: string) => raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
  const field = (part: string, tag: string) => unescaped(part.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? "");
  return read([...xml.matchAll(/<menu>([\s\S]*?)<\/menu>/g)].flatMap(([, menu]) =>
    [...menu.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map(([, attributes, part]): Template => ({
      group: field(menu, "title"), name: field(part, "name").trim(), text: field(part, "body"),
      html: !/\btype="0"/.test(attributes), keyword: field(part, "keyword").trim(),
    }))));
}

/** Makes a keyword of a template's name, each one once: "Payment reminder" is /payment-reminder, a second one -2. */
export function keywordNamer(used: Iterable<string> = []): (name: string) => string {
  const taken = new Set(used);
  return (name) => {
    const slug = name.normalize("NFC").toLowerCase().replace(/[^\p{Letter}\p{Mark}\p{Number}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
    if (!slug) return "";
    let keyword = `/${slug}`;
    for (let i = 2; taken.has(keyword); i++) keyword = `/${slug}-${i}`;
    taken.add(keyword);
    return keyword;
  };
}

function read(templates: Template[]): Read {
  const out: Read = { entries: [], unsupported: [] };
  // A small group can reference the same reply thousands of times. Bound the work and the
  // expanded text before joining it, and reject circular templates instead of typing tags into mail.
  const key = (group: string, name: string) => JSON.stringify([group.trim().toLowerCase(), name.trim().toLowerCase()]);
  const byName = new Map<string, Template>();
  for (const t of templates) {
    const id = key(t.group, t.name);
    if (!byName.has(id)) byName.set(id, t);
  }
  const normalized = new Map<Template, string>();
  let budget = 5_000_000;
  function textOf(template: Template, stack: Template[] = []): string | null {
    if (stack.length > 5 || stack.includes(template)) return null;
    if (!normalized.has(template)) normalized.set(template, template.html ? plainText(template.text) : template.text);
    const raw = normalized.get(template)!;
    budget -= raw.length + 1;
    if (budget < 0) return null;
    const pieces: string[] = [];
    let start = 0;
    for (const match of raw.matchAll(/\[\[TEXT=([^|\]\n]*)\|([^|\]\n]*)(?:\|[^\]\n]*)?\]\]/gi)) {
      const found = byName.get(key(match[1], match[2]));
      if (!found) continue;
      const body = textOf(found, [...stack, template]);
      if (body === null) return null;
      pieces.push(raw.slice(start, match.index), body);
      start = match.index! + match[0].length;
    }
    return pieces.length ? pieces.join("") + raw.slice(start) : raw;
  }
  const named = keywordNamer(templates.map((t) => t.keyword).filter(Boolean));
  for (const template of templates) {
    const text = textOf(template);
    const keyword = template.keyword || named(template.name);
    if (text === null) out.unsupported.push({ keyword: keyword.slice(0, 40), reason: "The linked templates repeat or are too large to expand." });
    else if (FETCHED.test(text)) out.unsupported.push({ keyword: keyword.slice(0, 40), reason: "It runs a script or fetches a file, which Slashtype does not do." });
    else out.entries.push({ keyword, name: template.name, text: withPlaceholders(text) });
  }
  return out;
}
