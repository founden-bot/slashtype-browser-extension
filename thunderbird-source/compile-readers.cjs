// Also shipped as source for store reviewers. Only earlier modules in this list can be referenced.
// Each import is resolved when we build. The add-on itself has no module loader.
const fs = require("node:fs");
const path = require("node:path");
const common = ["import-parts"];
const quicktext = ["keywords", "blanks", "import-blanks", "import-quicktext", ...common];

function sharedReader(ts, dir, name, files) {
  const built = new Map();
  const parts = files.map((file, i) => {
    const source = fs.readFileSync(path.join(dir, file + ".ts"), "utf8");
    const result = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, removeComments: true } });
    const js = result.outputText.replace(/\brequire\("\.\/([a-z-]+)"\)/g, (call, key) => built.get(key) ?? call);
    if (/\brequire\(/.test(js)) throw Error(file + " has an import outside the bundled modules");
    const id = "part" + i;
    built.set(file, id);
    return "// " + file + ".ts\nconst " + id + " = (() => {\nconst exports = {};\n" + js + "\nreturn exports;\n})();";
  });
  return "(() => {\n" + parts.join("\n") + "\nglobalThis." + name + " = Object.assign({}, " + [...built.values()].join(", ") + ");\n})();\n";
}

function compile(ts, dir, mail) {
  return {
    batching: sharedReader(ts, dir, "SlashtypeParts", common),
    reader: mail ? sharedReader(ts, dir, "SlashtypeReader", quicktext) : null,
  };
}
module.exports = { compile, common, quicktext };
