(() => {
// keywords.ts
const part0 = (() => {
const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEXT_MAX = exports.NAME_MAX = exports.KEYWORD_MAX = void 0;
exports.isKeywordBoundary = isKeywordBoundary;
exports.waitsForWordEnd = waitsForWordEnd;
exports.capitalized = capitalized;
exports.expansionAt = expansionAt;
exports.checkKeyword = checkKeyword;
exports.checkSnippet = checkSnippet;
exports.overlaps = overlaps;
exports.isPlainKeyword = isPlainKeyword;
exports.importKeyword = importKeyword;
exports.KEYWORD_MAX = 64;
exports.NAME_MAX = 200;
exports.TEXT_MAX = 100_000;
function isKeywordBoundary(before) {
    return !/[\p{Letter}\p{Mark}\p{Number}/\\.:_~@$%#&=+\-]$/u.test(before);
}
const LETTERISH = /[\p{Letter}\p{Mark}\p{Number}]/u;
const SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー]/u;
function waitsForWordEnd(keyword) {
    const letters = Array.from(keyword);
    return [letters[0], letters[letters.length - 1]].every((c) => c && LETTERISH.test(c) && !SPACELESS.test(c));
}
function capitalized(text) {
    const first = Array.from(text.slice(0, 2))[0] ?? "";
    const capital = first.toUpperCase();
    return Array.from(capital).length === 1 ? capital + text.slice(first.length) : text;
}
function expansionAt(before, samples) {
    const own = new Set(samples.map((s) => s.keyword).filter(Boolean));
    const spellings = samples.filter((s) => s.keyword).flatMap((sample) => {
        const { keyword } = sample;
        const capital = waitsForWordEnd(keyword) && keyword === keyword.toLowerCase() ? capitalized(keyword) : keyword;
        return [{ typed: keyword, sample, as: (text) => text }, ...(own.has(capital) ? [] : [{ typed: capital, sample, as: capitalized }])];
    }).sort((a, b) => b.typed.length - a.typed.length);
    const waits = (typed) => waitsForWordEnd(typed) || spellings.some((s) => s.typed !== typed && s.typed.startsWith(typed));
    const after = Array.from(before.slice(-2)).pop() ?? "";
    const ended = /\s/u.test(after) || !(LETTERISH.test(after) || ["_", "-", "/"].includes(after));
    for (const [text, waited] of [[before, false], [before.slice(0, before.length - after.length), true]]) {
        if (waited && !ended)
            break;
        for (const { typed, sample, as } of spellings) {
            const head = text.slice(0, text.length - typed.length);
            if (waits(typed) === waited && text.endsWith(typed) && isKeywordBoundary(head))
                return { sample, head, after: waited ? after : "", as };
        }
    }
    return null;
}
function checkKeyword(raw) {
    const keyword = raw.trim();
    if (!keyword)
        return { error: "Give the snippet a keyword, such as /sig." };
    if (/\s/.test(keyword))
        return { error: "A keyword has no spaces." };
    if (keyword.length > exports.KEYWORD_MAX)
        return { error: `A keyword is at most ${exports.KEYWORD_MAX} characters.` };
    if (keyword.length < 2)
        return { error: "Use at least two characters, such as /x, so it does not expand by accident." };
    return { keyword };
}
function checkSnippet(fields) {
    const keyword = checkKeyword(fields.keyword);
    if ("error" in keyword)
        return keyword;
    const name = fields.name.trim();
    if (name.length > exports.NAME_MAX)
        return { error: `A name is at most ${exports.NAME_MAX} characters.` };
    if (!fields.text.length)
        return { error: "The snippet needs text to type." };
    if (fields.text.length > exports.TEXT_MAX)
        return { error: `A snippet is at most ${exports.TEXT_MAX.toLocaleString("en-US")} characters.` };
    return { snippet: { keyword: keyword.keyword, name, text: fields.text } };
}
function overlaps(keyword, all) {
    const longer = all.filter((k) => k !== keyword && k.startsWith(keyword)).sort();
    const shorter = all.filter((k) => k !== keyword && keyword.startsWith(k)).sort();
    return { longer, shorter };
}
function isPlainKeyword(keyword) {
    return /^[\p{Letter}\p{Number}]/u.test(keyword);
}
function importKeyword(keyword, slash) {
    return slash && isPlainKeyword(keyword) && keyword.length < exports.KEYWORD_MAX ? `/${keyword}` : keyword;
}

return exports;
})();
// blanks.ts
const part1 = (() => {
const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.blanksIn = blanksIn;
const BLANK = /(?<![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}_\])!\\[$])\[(?=\p{L}|\d[^[\]\n]* [^[\]\n]*\p{L}|\d[^[\]\n]*\p{L}[^[\]\n]* )([^[\]\n"`{}<>=\\|]{2,60})\](?![([]|: ?https?:)/gu;
function blanksIn(text) {
    if (!text?.includes('['))
        return [];
    const found = [];
    for (const m of text.matchAll(BLANK)) {
        const start = m.index ?? 0;
        const label = m[1];
        if (m[0] === text.trim())
            return [];
        const opensLine = start === 0 || text[start - 1] === '\n';
        if (label === 'sic' || (opensLine && label === label.toUpperCase() && label !== label.toLowerCase()))
            continue;
        found.push({ start, end: start + m[0].length, label });
    }
    return found;
}

return exports;
})();
// import-blanks.ts
const part2 = (() => {
const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findBlanks = void 0;
exports.cleanBlankLabel = cleanBlankLabel;
const blanks_1 = part1;
exports.findBlanks = blanks_1.blanksIn;
function cleanBlankLabel(raw, fallback) {
    const cleaned = raw
        .replace(/[[\]\n"`{}<>=\\|]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60)
        .replace(/[\uD800-\uDBFF]$/, "");
    const allCaps = cleaned === cleaned.toUpperCase() && cleaned !== cleaned.toLowerCase();
    return [...cleaned].length >= 2 && /^\p{L}/u.test(cleaned) && cleaned.toLowerCase() !== "sic"
        ? (allCaps ? cleaned.toLowerCase() : cleaned)
        : fallback;
}

return exports;
})();
// import-quicktext.ts
const part3 = (() => {
const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.plainText = plainText;
exports.isQuicktext = isQuicktext;
exports.quicktextEntries = quicktextEntries;
exports.quicktextXmlEntries = quicktextXmlEntries;
exports.keywordNamer = keywordNamer;
const import_blanks_1 = part2;
const ENTITIES = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß",
    eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", euro: "€", copy: "©", reg: "®", ndash: "\u2013", mdash: "\u2014", hellip: "…",
    bdquo: "„", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", bull: "•", middot: "·", rarr: "→",
};
function unescaped(raw) {
    return raw.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (whole, hex, digits, name) => {
        if (name)
            return ENTITIES[name] ?? whole;
        const code = hex ? parseInt(hex, 16) : Number(digits);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
}
function plainText(html) {
    const text = html
        .replace(/<!--[\s\S]*?-->|<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "")
        .replace(/\s+/g, " ")
        .replace(/<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*>(.*?)<\/a>/gi, (_, _q, href, label) => {
        const shown = label.replace(/<[^>]*>/g, "").trim();
        const address = href.replace(/^mailto:/i, "");
        return !shown || shown === address || address.replace(/^https?:\/\/|\/$/g, "") === shown.replace(/^https?:\/\/|\/$/g, "") ? shown || address : `${shown} (${address})`;
    })
        .replace(/<\/(?:div|tr|li)> ?(?=<(?:div|tr|li)\b)/gi, "")
        .replace(/ ?<br\b[^>]*> ?/gi, "\n")
        .replace(/ ?<li\b[^>]*> ?/gi, "\n- ")
        .replace(/<\/t[dh]>/gi, "\t")
        .replace(/ ?<\/?(?:p|h[1-6]|ul|ol|table|blockquote)\b[^>]*> ?/gi, "\n\n")
        .replace(/ ?<\/?(?:div|tr|hr|li)\b[^>]*> ?/gi, "\n")
        .replace(/<[^>]*>/g, "");
    return unescaped(text).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
const FIELD = /\[\[(TO|FROM|INPUT|SELECTION)(?:[=_]([^[\]\r\n|]*)(?:\|[^[\]\r\n]*)?)?\]\]/gi;
const CONTACT = new Map([
    ["firstname", "first name"], ["lastname", "last name"], ["fullname", "full name"],
    ["displayname", "display name"], ["nickname", "nickname"], ["email", "email"],
]);
function manualFields(text) {
    const parts = [];
    let at = 0;
    for (const match of text.matchAll(FIELD)) {
        const type = match[1].toUpperCase();
        const original = (match[2] ?? "").trim();
        const detail = CONTACT.get(original.toLowerCase()) ?? original;
        const label = type === "INPUT" ? (0, import_blanks_1.cleanBlankLabel)(original, "text")
            : type === "SELECTION" ? "selection"
                : type === "FROM" ? (0, import_blanks_1.cleanBlankLabel)("sender " + detail, "sender")
                    : (0, import_blanks_1.cleanBlankLabel)(detail, "recipient");
        const field = "[" + label + "]";
        const end = match.index + match[0].length;
        const between = text.slice(at, match.index);
        const prefix = between === "" && at > 0 ? " " : between;
        const tail = text.slice(end, end + 9);
        const context = prefix.slice(-2) + field + (tail.startsWith("[[") ? " " : tail) + "\n.";
        if (!(0, import_blanks_1.findBlanks)(context).some(b => b.start === prefix.slice(-2).length))
            continue;
        parts.push(prefix, field);
        at = end;
    }
    return parts.join("") + text.slice(at);
}
const FETCHED = /\[\[(?:E?SCRIPT|CSCRIPT|URL|FILE|VFSFILE|IMAGE)\b/i;
const SILENT = /\[\[(?:ATTACHMENT|HEADER|ALERT)=(?:\[\[[^\]\n]*\]\]|(?!\]\])[^\n])*\]\]\n?/gi;
function withPlaceholders(text) {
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
const word = (value) => (typeof value === "string" ? value : "");
function isQuicktext(data) {
    const templates = data && typeof data === "object" ? data.templates : null;
    return !!templates && Array.isArray(templates.groups) && Array.isArray(templates.texts);
}
function quicktextEntries(data) {
    return read(data.templates.texts.flatMap((texts, i) => (Array.isArray(texts) ? texts : []).map((t) => ({
        group: word(data.templates.groups[i]?.name),
        name: word(t?.name).trim(), text: word(t?.text), html: t?.type === "text/html" || String(t?.type) === "1", keyword: word(t?.keyword).trim(),
    }))));
}
function quicktextXmlEntries(content) {
    const xml = content.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, raw) => raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
    const field = (part, tag) => unescaped(part.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? "");
    return read([...xml.matchAll(/<menu>([\s\S]*?)<\/menu>/g)].flatMap(([, menu]) => [...menu.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map(([, attributes, part]) => ({
        group: field(menu, "title"), name: field(part, "name").trim(), text: field(part, "body"),
        html: !/\btype="0"/.test(attributes), keyword: field(part, "keyword").trim(),
    }))));
}
function keywordNamer(used = []) {
    const taken = new Set(used);
    return (name) => {
        const slug = name.normalize("NFC").toLowerCase().replace(/[^\p{Letter}\p{Mark}\p{Number}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
        if (!slug)
            return "";
        let keyword = `/${slug}`;
        for (let i = 2; taken.has(keyword); i++)
            keyword = `/${slug}-${i}`;
        taken.add(keyword);
        return keyword;
    };
}
function read(templates) {
    const out = { entries: [], unsupported: [] };
    const key = (group, name) => JSON.stringify([group.trim().toLowerCase(), name.trim().toLowerCase()]);
    const byName = new Map();
    for (const t of templates) {
        const id = key(t.group, t.name);
        if (!byName.has(id))
            byName.set(id, t);
    }
    const normalized = new Map();
    let budget = 5_000_000;
    function textOf(template, stack = []) {
        if (stack.length > 5 || stack.includes(template))
            return null;
        if (!normalized.has(template))
            normalized.set(template, template.html ? plainText(template.text) : template.text);
        const raw = normalized.get(template);
        budget -= raw.length + 1;
        if (budget < 0)
            return null;
        const pieces = [];
        let start = 0;
        for (const match of raw.matchAll(/\[\[TEXT=([^|\]\n]*)\|([^|\]\n]*)(?:\|[^\]\n]*)?\]\]/gi)) {
            const found = byName.get(key(match[1], match[2]));
            if (!found)
                continue;
            const body = textOf(found, [...stack, template]);
            if (body === null)
                return null;
            pieces.push(raw.slice(start, match.index), body);
            start = match.index + match[0].length;
        }
        return pieces.length ? pieces.join("") + raw.slice(start) : raw;
    }
    const named = keywordNamer(templates.map((t) => t.keyword).filter(Boolean));
    for (const template of templates) {
        const text = textOf(template);
        const keyword = template.keyword || named(template.name);
        if (text === null)
            out.unsupported.push({ keyword: keyword.slice(0, 40), reason: "The linked templates repeat or are too large to expand." });
        else if (FETCHED.test(text))
            out.unsupported.push({ keyword: keyword.slice(0, 40), reason: "It runs a script or fetches a file, which Slashtype does not do." });
        else
            out.entries.push({ keyword, name: template.name, text: withPlaceholders(text) });
    }
    return out;
}

return exports;
})();
// import-parts.ts
const part4 = (() => {
const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SELECTION_ROWS = exports.MAX_MERGE_ROWS = exports.MAX_IMPORT_FILES = exports.IMPORT_MAX_ROWS = exports.IMPORT_MAX_BYTES = void 0;
exports.importBatches = importBatches;
exports.importParts = importParts;
exports.IMPORT_MAX_BYTES = 1_000_000;
exports.IMPORT_MAX_ROWS = 1000;
exports.MAX_IMPORT_FILES = 10;
exports.MAX_MERGE_ROWS = 2 * exports.IMPORT_MAX_ROWS;
exports.MAX_SELECTION_ROWS = exports.MAX_MERGE_ROWS + (exports.MAX_IMPORT_FILES - 1) * exports.IMPORT_MAX_ROWS;
function importBatches(rows) {
    const encoder = new TextEncoder();
    const parts = [];
    let size = 2;
    let entries = [];
    function finish() {
        if (entries.length)
            parts.push(entries);
        entries = [];
        size = 2;
    }
    for (const row of rows) {
        const json = JSON.stringify(row);
        const length = encoder.encode(json).byteLength;
        if (entries.length >= exports.IMPORT_MAX_ROWS || size + length + Number(entries.length > 0) > exports.IMPORT_MAX_BYTES)
            finish();
        size += length + Number(entries.length > 0);
        entries.push(row);
    }
    finish();
    return parts;
}
function importParts(rows, base = "converted-snippets") {
    const parts = importBatches(rows);
    const encoder = new TextEncoder();
    return parts.map((batch, index) => ({
        bytes: encoder.encode(JSON.stringify(batch)),
        type: "application/json",
        fileName: `${base}${parts.length === 1 ? "" : `-${index + 1}`}.json`,
    }));
}

return exports;
})();
globalThis.SlashtypeReader = Object.assign({}, part0, part1, part2, part3, part4);
})();
