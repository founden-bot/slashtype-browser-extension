// The companion reader is the exact reader.js in the Thunderbird 1.8.3 package.
// Only the count report leaves this process. No network, writes or template execution.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import './reader.js';

const reader = globalThis.SlashtypeReader;
const fail = message => { console.error(message); process.exit(1); };
const [file, occupied, ...extra] = process.argv.slice(2);
if (!file || extra.length || (occupied !== undefined && !/^(?:[0-9]|1[0-9]|20)$/.test(occupied)))
  fail('Usage: node check.mjs <Quicktext JSON or XML file> [occupied local slots 0-20]');

function load() {
  const fd = openSync(file, 'r');
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > reader.IMPORT_MAX_BYTES)
      fail('Choose a regular file up to 1,000,000 bytes.');
    const data = Buffer.alloc(stat.size);
    for (let at = 0; at < data.length;) {
      const n = readSync(fd, data, at, data.length - at);
      if (!n) throw Error();
      at += n;
    }
    return data.toString('utf8').trim();
  } finally { closeSync(fd); }
}

let raw;
try { raw = load(); } catch { fail('Cannot read the local file. Check its location and permissions.'); }
const xml = /^(?:<\?xml[^>]*>\s*)?<quicktext\b/i.test(raw);
let report;
try {
  if (xml) report = reader.quicktextXmlEntries(raw);
  else {
    const data = JSON.parse(raw);
    if (!reader.isQuicktext(data)) throw Error();
    report = reader.quicktextEntries(data);
  }
} catch { fail('Choose a Quicktext storage export in JSON or legacy XML.'); }
const parsed = report.entries.length + report.unsupported.length;
if (!parsed || parsed > reader.IMPORT_MAX_ROWS) fail('Expected between 1 and 1,000 replies recognized by the importer.');
const seen = new Set();
let invalid = 0, duplicates = 0, leftoverTags = 0, clipboard = 0, fieldCount = 0;
for (const row of report.entries) {
  const { snippet } = reader.checkSnippet({
    ...row, keyword: reader.importKeyword(row.keyword, true), text: row.text.replace(/\r\n?/g, '\n')
  });
  if (!snippet) { invalid++; continue; }
  if (seen.has(snippet.keyword)) { duplicates++; continue; }
  seen.add(snippet.keyword);
  fieldCount += reader.findBlanks(snippet.text).length;
  if (snippet.text.includes('[[')) leftoverTags++;
  if (snippet.text.includes('{clipboard}')) clipboard++;
}
const available = occupied === undefined ? undefined : 20 - Number(occupied);
console.log(JSON.stringify({
  format: xml ? 'xml' : 'json', recognized: parsed, previewable: seen.size,
  skipped: { unsupported: report.unsupported.length, invalid, duplicates },
  manualFields: fieldCount,
  checkInPreview: { possibleRemainingTags: leftoverTags, usesClipboard: clipboard },
  ...(available === undefined ? {} : { beforeExistingKeywordConflicts: {
    fitsNow: Math.min(seen.size, available), waitsLocally: Math.max(0, seen.size - available)
  } })
}, null, 2));
