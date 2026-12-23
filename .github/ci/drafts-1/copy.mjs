// Copies the drafted entries into drafts.json: for each, its tool, entry, options and the two sides of its pair,
// and nothing else of the folder (no notes, no tests, no prose). Run by hand, again whenever a draft changes.
//
//   node copy.mjs <rulework folder>...
//
// skip.txt beside this file leaves entries out, one a line: a rule id, or <rule id> <tool> <entry>.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const skip = new Set(readFileSync(path.join(here, "skip.txt"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
// Rules drafted for the SQL-file checker carry no binding file: the checker's flag is the entry.
const SQL = { "postgres.migrations.4": ["migrations", "migrations/0001_change.sql"], "store.schemas.3": ["schema", "schema.sql"] };

const read = (f) => readFileSync(f, "utf8");
// A side is one file, which the runner lays at the binding's pair_path, or a folder: a project as it lies.
const files = (at) => readdirSync(at, { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
  .map((d) => path.relative(at, path.join(d.parentPath, d.name))).sort();
const sides = (dir, n, pairPath) => {
  const at = path.join(dir, "pairs", String(n));
  const names = readdirSync(at, { withFileTypes: true });
  return Object.fromEntries(["bad", "good"].map((side) => {
    const mine = names.filter((f) => f.name.split(".").includes(side));
    if (mine.length !== 1) throw new Error(`${at}: ${mine.length} files for the ${side} side`);
    const one = path.join(at, mine[0].name);
    if (!mine[0].isDirectory()) return [side, { [pairPath]: read(one) }];
    return [side, Object.fromEntries(files(one).map((f) => [f, read(path.join(one, f))]))];
  }));
};
// An option arrives as {value, key, type, ...}: only its value is used.
const flat = (options = {}) => Object.fromEntries(Object.entries(options).map(([k, v]) => [k, v && typeof v === "object" && "value" in v ? v.value : v]));

const entries = [];
let checker;
let left = 0;
const add = (e) => {
  if (skip.has(e.rule) || skip.has(`${e.rule} ${e.tool} ${e.entry}`)) left += 1;
  else entries.push(e);
};
const sources = process.argv.slice(2);
if (!sources.length) throw new Error("name at least one rulework folder");
for (const source of sources) {
  const script = path.join(source, "checkers/sql-files/check.mjs");
  if (existsSync(script)) checker = read(script);
  for (const rule of readdirSync(source, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "checkers").map((d) => d.name).sort()) {
    const dir = path.join(source, rule);
    const bindings = readdirSync(dir).filter((f) => /^binding.*\.json$/.test(f)).sort()
      .flatMap((f) => { const j = JSON.parse(read(path.join(dir, f))); return j.bindings ?? [j]; });
    const used = new Set();
    if (!bindings.length) {
      if (!SQL[rule]) throw new Error(`${rule}: no binding, and not a rule of the SQL checker`);
      const [entry, at] = SQL[rule];
      add({ rule, tool: "sql-files", entry, pair: 1, ...sides(dir, 1, at) });
      used.add("1");
    }
    for (const b of bindings) {
      const e = { rule, tool: b.tool, entry: b.entry ?? b.key, pair: b.pair, severity: b.severity, value: b.value, options: flat(b.options), ...sides(dir, b.pair, b.pair_path) };
      // A golangci-lint setting is a piece of YAML beside the binding, its comment lines left out.
      const preset = path.join(dir, "preset.yml");
      // Its first comment line names the linter it is a setting of.
      if (b.tool === "golangci-lint" && existsSync(preset) && read(preset).includes(`linters.settings.${e.entry}.`)) e.settings = read(preset).split("\n").filter((l) => l.trim() && !l.startsWith("#")).join("\n");
      add(e);
      used.add(String(b.pair));
    }
    // A pair no binding names is a further example of the rule's one entry.
    for (const n of readdirSync(path.join(dir, "pairs")).filter((p) => !used.has(p)).sort()) {
      if (bindings.length !== 1) console.log(`not used: ${rule} pair ${n}`);
      else {
        const [b] = bindings;
        const first = entries.find((e) => e.rule === rule);
        if (first) add({ ...first, pair: Number(n), ...sides(dir, n, b.pair_path) });
      }
    }
  }
}
const ids = entries.map((e) => `${e.rule} ${e.tool} ${e.entry} pair ${e.pair}`);
const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
if (twice.length) throw new Error(`the same entry twice: ${twice.join(", ")}`);
const out = `${JSON.stringify(entries, null, 1)}\n`;
if (/\/home\/|\/Users\//.test(out + (checker ?? ""))) throw new Error("a home folder's path is in what would be copied");
writeFileSync(path.join(here, "drafts.json"), out);
if (checker) writeFileSync(path.join(here, "sql-files.mjs"), checker);
const by = {};
for (const e of entries) by[e.tool] = (by[e.tool] ?? 0) + 1;
const distinct = {};
for (const id of new Set(entries.map((e) => `${e.tool} ${e.rule} ${e.entry}`))) distinct[id.split(" ")[0]] = (distinct[id.split(" ")[0]] ?? 0) + 1;
console.log(`${entries.length} pairs ${JSON.stringify(by)}; entries ${JSON.stringify(distinct)}; ${left} skipped`);
