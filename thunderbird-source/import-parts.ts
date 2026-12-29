import type { ImportRow } from "./import";
import type { ExportFile } from "./export";

export const IMPORT_MAX_BYTES = 1_000_000;
export const IMPORT_MAX_ROWS = 1000;
export const MAX_IMPORT_FILES = 10;
// A merged selection holds the contents of up to two source exports.
export const MAX_MERGE_ROWS = 2 * IMPORT_MAX_ROWS;
export const MAX_SELECTION_ROWS = MAX_MERGE_ROWS + (MAX_IMPORT_FILES - 1) * IMPORT_MAX_ROWS;

// An Alfred archive can expand to several times its compressed size. Keep each
// JSON part readable by the signed-in importer, counting UTF-8 bytes and commas.
// The parser already bounds a single row well below the per-file limit.
export function importBatches(rows: readonly ImportRow[]): ImportRow[][] {
  const encoder = new TextEncoder();
  const parts: ImportRow[][] = [];
  let size = 2;
  let entries: ImportRow[] = [];
  function finish() {
    if (entries.length) parts.push(entries);
    entries = [];
    size = 2;
  }
  for (const row of rows) {
    const json = JSON.stringify(row);
    const length = encoder.encode(json).byteLength;
    if (entries.length >= IMPORT_MAX_ROWS || size + length + Number(entries.length > 0) > IMPORT_MAX_BYTES) finish();
    size += length + Number(entries.length > 0);
    entries.push(row);
  }
  finish();
  return parts;
}

export function importParts(rows: readonly ImportRow[], base = "converted-snippets"): ExportFile[] {
  const parts = importBatches(rows);
  const encoder = new TextEncoder();
  return parts.map((batch, index) => ({
    bytes: encoder.encode(JSON.stringify(batch)),
    type: "application/json",
    fileName: `${base}${parts.length === 1 ? "" : `-${index + 1}`}.json`,
  }));
}
