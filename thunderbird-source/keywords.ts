/**
 * What a snippet keyword may be, and how keywords of one library relate. ONE source for the website's editor and its
 * server actions; the Mac app's matcher (mac/Sources/Matcher.swift) applies the same expansion rules when it types.
 *
 * How a Mac expands (stated here so the editor can explain it):
 *   - A keyword expands the moment its last character is typed, when it starts the text or follows a space or
 *     punctuation (never inside a word or a path such as "src/fix").
 *   - When one keyword is the start of another ("/mo" and "/monitor"), the shorter one waits for the next key: a
 *     space, Return or punctuation expands it; another letter keeps typing towards the longer one.
 */

export const KEYWORD_MAX = 64;
export const NAME_MAX = 200;
export const TEXT_MAX = 100_000;

export type SnippetFields = { keyword: string; name: string; text: string };

/** The demo's sample keywords start at the same boundaries as the Mac matcher. */
export function isKeywordBoundary(before: string): boolean {
  return !/[\p{Letter}\p{Mark}\p{Number}/\\.:_~@$%#&=+\-]$/u.test(before);
}

/** The keyword as stored: trimmed. Null with a reason when it cannot be a keyword. */
export function checkKeyword(raw: string): { keyword: string } | { error: string } {
  const keyword = raw.trim();
  if (!keyword) return { error: "Give the snippet a keyword, such as /sig." };
  if (/\s/.test(keyword)) return { error: "A keyword has no spaces." };
  if (keyword.length > KEYWORD_MAX) return { error: `A keyword is at most ${KEYWORD_MAX} characters.` };
  if (keyword.length < 2) return { error: "Use at least two characters, such as /x, so it does not expand by accident." };
  return { keyword };
}

export function checkSnippet(fields: SnippetFields): { snippet: SnippetFields } | { error: string } {
  const keyword = checkKeyword(fields.keyword);
  if ("error" in keyword) return keyword;
  const name = fields.name.trim();
  if (name.length > NAME_MAX) return { error: `A name is at most ${NAME_MAX} characters.` };
  if (!fields.text.length) return { error: "The snippet needs text to type." };
  if (fields.text.length > TEXT_MAX) return { error: `A snippet is at most ${TEXT_MAX.toLocaleString("en-US")} characters.` };
  return { snippet: { keyword: keyword.keyword, name, text: fields.text } };
}

/** The other keywords of the library this one is the start of, or that are the start of it. */
export function overlaps(keyword: string, all: string[]): { longer: string[]; shorter: string[] } {
  const longer = all.filter((k) => k !== keyword && k.startsWith(keyword)).sort();
  const shorter = all.filter((k) => k !== keyword && keyword.startsWith(k)).sort();
  return { longer, shorter };
}

/** A keyword that starts with a letter or a number, so it is also the start of ordinary words. */
export function isPlainKeyword(keyword: string): boolean {
  return /^[\p{Letter}\p{Number}]/u.test(keyword);
}

/** A keyword as it is imported: with a / in front when asked and it is a plain word (addr becomes /addr). */
export function importKeyword(keyword: string, slash: boolean): string {
  return slash && isPlainKeyword(keyword) && keyword.length < KEYWORD_MAX ? `/${keyword}` : keyword;
}
