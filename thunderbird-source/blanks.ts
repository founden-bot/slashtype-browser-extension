/**
 * The blanks of a snippet: words in square brackets the person fills in ("Dear [name]"). The same rule as the browser
 * extension's (integrations/browser/src/rules.js, blanks), the Mac app's (mac/Sources/Placeholders.swift) and the
 * Windows app's (src/Blanks.cs): change them together.
 *
 * A bracket that starts with a letter (or a number in words, "[2 to 3]"), on one line, not part of a word
 * ("client[s]"), a link, a list index or code. A label in capitals that opens a line ("[URGENT] ...") is part of the
 * text, and so is "[sic]". Brackets that are the whole snippet are a mark the person writes ("[inaudible]" in a
 * transcript), never something to fill in.
 */
const BLANK =
  /(?<![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}_\])!\\[$])\[(?=\p{L}|\d[^[\]\n]* [^[\]\n]*\p{L}|\d[^[\]\n]*\p{L}[^[\]\n]* )([^[\]\n"`{}<>=\\|]{2,60})\](?![([]|: ?https?:)/gu;

export type Blank = { start: number; end: number; label: string };

export function blanksIn(text: string): Blank[] {
  if (!text?.includes('[')) return [];
  const found: Blank[] = [];
  for (const m of text.matchAll(BLANK)) {
    const start = m.index ?? 0;
    const label = m[1];
    if (m[0] === text.trim()) return [];
    const opensLine = start === 0 || text[start - 1] === '\n';
    if (label === 'sic' || (opensLine && label === label.toUpperCase() && label !== label.toLowerCase())) continue;
    found.push({ start, end: start + m[0].length, label });
  }
  return found;
}
