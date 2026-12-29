/** Same Tab-filled blank grammar as integrations/browser/src/rules.js & mac/Sources/Placeholders.swift. */
const BLANK = /(?<![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}_\])!\\[$])\[(?=\p{L}|\d[^[\]\n]* [^[\]\n]*\p{L}|\d[^[\]\n]*\p{L}[^[\]\n]* )([^[\]\n"`{}<>=\\|]{2,60})\](?![([]|: ?https?:)/gu;

export type BlankRange = { start: number; end: number; label: string };

/** All Tab-filled [blanks] in `text`, in order (exact same rules as Mac 0.3.20 / Windows 1.3.0 / Browser Extension 1.7.0). */
export function findBlanks(text: string): BlankRange[] {
  if (!text || !text.includes("[")) return [];
  const found: BlankRange[] = [];
  for (const m of text.matchAll(BLANK)) {
    const idx = m.index ?? 0;
    const opensLine = idx === 0 || text[idx - 1] === "\n";
    if (m[1] === "sic" || (opensLine && m[1] === m[1].toUpperCase() && m[1] !== m[1].toLowerCase())) continue;
    found.push({ start: idx, end: idx + m[0].length, label: m[1] });
  }
  return found;
}

/** Sanitize an imported fill-in label so it always satisfies Slashtype's Tab-filled [blank] grammar (BLANK). */
export function cleanBlankLabel(raw: string, fallback: string): string {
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
