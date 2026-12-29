const fs = require("node:fs");
const path = require("node:path");
const out = path.join(__dirname, "../thunderbird");
const { batching, reader } = require("./compile-readers.cjs").compile(require("typescript"), __dirname, true);
const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");
fs.writeFileSync(path.join(out, "background.js"), batching + background.replace('"__STORE__"', '"thunderbird-addons"'));
if (reader) fs.writeFileSync(path.join(out, "reader.js"), reader);
