// From thunderbird-source/ run node build.cjs with the TypeScript compiler available.
const fs = require("node:fs");
const path = require("node:path");
function sharedReader(name, files) {
  const ts = require("typescript");
  const parts = files.map(file => {
    const source = fs.readFileSync(path.join(__dirname, file + ".ts"), "utf8");
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, removeComments: true } }).outputText;
    if (/\brequire\(/.test(js)) throw Error(file + " is no longer self-contained");
    return "// " + file + ".ts\n" + js;
  });
  return "(() => {\nconst exports = {};\n" + parts.join("\n") + "\nglobalThis." + name + " = exports;\n})();\n";
}
const batching = sharedReader("SlashtypeParts", ["import-parts"]);
const reader = sharedReader("SlashtypeReader", ["keywords", "import-quicktext", "import-parts"]);

const dest = path.resolve(__dirname, "../thunderbird");
fs.writeFileSync(path.join(dest, "reader.js"), reader);
const bg = fs.readFileSync(path.join(__dirname, "background.js"), "utf8").replace('"__STORE__"', '"thunderbird-addons"');
fs.writeFileSync(path.join(dest, "background.js"), batching + bg);
