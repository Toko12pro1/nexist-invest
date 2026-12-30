// Builds src/i18n/generated/<locale>.json from the dictionaries in src/i18n/dictionaries
// (one file per section, all five locales inside). Each output holds one locale with English
// merged underneath, key by key, so a missing translation still shows in English. The app then
// ships only French by default and loads another language when the visitor picks it.
// Runs automatically before `next dev` and `next build` (package.json pre-scripts).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const i18nDir = path.join(root, "src", "i18n");
const dictDir = path.join(i18nDir, "dictionaries");
const outDir = path.join(i18nDir, "generated");

function load(file) {
  const source = fs.readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: file,
  });
  const exports = {};
  const require = (id) => {
    throw new Error(`${path.basename(file)} imports "${id}" at runtime; dictionaries must be plain data.`);
  };
  new Function("exports", "require", outputText)(exports, require);
  return exports;
}

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** English first, then the locale on top, recursively. */
function merge(base, over) {
  const out = { ...base };
  for (const [key, value] of Object.entries(over ?? {})) {
    out[key] = isObject(value) && isObject(out[key]) ? merge(out[key], value) : value;
  }
  return out;
}

const { LOCALES } = load(path.join(i18nDir, "config.ts"));
if (!Array.isArray(LOCALES) || !LOCALES.includes("en")) throw new Error("config.ts must export LOCALES including en");

const namespaces = {};
for (const file of fs.readdirSync(dictDir).filter((f) => f.endsWith(".ts")).sort()) {
  for (const [name, value] of Object.entries(load(path.join(dictDir, file)))) {
    if (isObject(value) && isObject(value.en)) namespaces[name] = value;
  }
}

fs.mkdirSync(outDir, { recursive: true });
for (const locale of LOCALES) {
  const dict = {};
  for (const [name, ns] of Object.entries(namespaces)) {
    dict[name] = locale === "en" ? ns.en : merge(ns.en, ns[locale]);
  }
  const json = JSON.stringify(dict);
  const target = path.join(outDir, `${locale}.json`);
  const previous = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  if (previous !== json) fs.writeFileSync(target, json);
  console.log(`i18n: ${locale}.json ${(json.length / 1024).toFixed(0)} KB (${Object.keys(namespaces).length} sections)`);
}
