import { blanksIn, type Blank } from "./blanks";

/** All Tab-filled [blanks] in a text, in order: the one rule every Slashtype app keeps (blanks.ts). */
export const findBlanks = blanksIn;
export type BlankRange = Blank;

/** Sanitize an imported fill-in label so it always satisfies Slashtype's Tab-filled [blank] grammar (blanks.ts). */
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
