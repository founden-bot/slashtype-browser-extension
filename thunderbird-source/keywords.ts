/**
 * What a snippet keyword may be, and how keywords of one library relate. ONE source for the website's editor and its
 * server actions; the Mac app's matcher (mac/Sources/Matcher.swift) applies the same expansion rules when it types.
 *
 * How a Mac expands (stated here so the editor can explain it):
 *   - A keyword expands the moment its last character is typed, when it starts the text or follows a space or
 *     punctuation (never inside a word or a path such as "src/fix").
 *   - When one keyword is the start of another ("/mo" and "/monitor"), the shorter one waits for the next key: a
 *     space, Return or punctuation expands it; another letter keeps typing towards the longer one.
 *   - A keyword that is a plain word ("pt", "omw", "24h") always waits like that, so it never cuts into a longer word
 *     ("ptosis"). Typed with a capital ("Pt"), its text begins with one too; "PT" is left alone.
 *     (From 29 Dec 2026: Mac 0.3.24, Windows 1.5.0, the browser extension 1.8.4. Before them, and in the editions that
 *     are still to follow, a plain word expands at its last letter; knowledge node plain-words-wait-dec29 lists them.)
 */

export const KEYWORD_MAX = 64;
export const NAME_MAX = 200;
export const TEXT_MAX = 100_000;

export type SnippetFields = { keyword: string; name: string; text: string };

/** The demo's sample keywords start at the same boundaries as the Mac matcher. */
export function isKeywordBoundary(before: string): boolean {
  return !/[\p{Letter}\p{Mark}\p{Number}/\\.:_~@$%#&=+\-]$/u.test(before);
}

const LETTERISH = /[\p{Letter}\p{Mark}\p{Number}]/u;
/** Chinese, Japanese and Thai put no spaces between words, so there is no end to wait for. */
const SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー]/u;

/** Whether a keyword begins and ends as ordinary words do, so it waits for the end of the word. */
export function waitsForWordEnd(keyword: string): boolean {
  const letters = Array.from(keyword);
  return [letters[0], letters[letters.length - 1]].every((c) => c && LETTERISH.test(c) && !SPACELESS.test(c));
}

/** The text with its first letter as a capital. */
export function capitalized(text: string): string {
  const first = Array.from(text.slice(0, 2))[0] ?? "";
  const capital = first.toUpperCase();
  return Array.from(capital).length === 1 ? capital + text.slice(first.length) : text;
}

/** What the last typed character sets off in a demo, by the rules above. `before` is the text up to the cursor. The
 *  answer: the sample, the text ahead of its keyword, the character that ended it (it stays behind the snippet), and
 *  how the snippet's text goes in (with a capital when the keyword was typed with one). */
export function expansionAt<T extends { keyword: string }>(before: string, samples: readonly T[]): { sample: T; head: string; after: string; as: (text: string) => string } | null {
  const own = new Set(samples.map((s) => s.keyword).filter(Boolean));
  const spellings = samples.filter((s) => s.keyword).flatMap((sample) => {
    const { keyword } = sample;
    const capital = waitsForWordEnd(keyword) && keyword === keyword.toLowerCase() ? capitalized(keyword) : keyword;
    return [{ typed: keyword, sample, as: (text: string) => text }, ...(own.has(capital) ? [] : [{ typed: capital, sample, as: capitalized }])];
  }).sort((a, b) => b.typed.length - a.typed.length);
  const waits = (typed: string) => waitsForWordEnd(typed) || spellings.some((s) => s.typed !== typed && s.typed.startsWith(typed));
  const after = Array.from(before.slice(-2)).pop() ?? "";
  const ended = /\s/u.test(after) || !(LETTERISH.test(after) || ["_", "-", "/"].includes(after));
  for (const [text, waited] of [[before, false], [before.slice(0, before.length - after.length), true]] as const) {
    if (waited && !ended) break;
    for (const { typed, sample, as } of spellings) {
      const head = text.slice(0, text.length - typed.length);
      if (waits(typed) === waited && text.endsWith(typed) && isKeywordBoundary(head)) return { sample, head, after: waited ? after : "", as };
    }
  }
  return null;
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
