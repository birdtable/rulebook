// Counts, for each preset, what the tool says it loaded against what the rulebook binds for that tool: a bound
// rule the tool's own printed config does not hold is red. Both sides are read, the book from the rulebook and
// the loaded rules from the tool, so no number is written by hand. pairs-tools.sh copies this file beside the
// preset and the installed packages.
//
//   node loaded.mjs <ESLint preset> <repository root> <golangci-lint linters --json report>...
//
// A linter counts as loaded when any one of the reports enables it.
//
// Bound is a binding of an active rule or a rule on trial, at a severity other than off. A rule in force bound at
// error must be loaded at error; one bound at warning may be loaded at either, since the named bans of one ESLint
// rule share its one severity. A rule on trial must be loaded as a warning, whatever its binding says
// (gragas docs/spec.md S31), unless a ban in force holds the same ESLint rule at error. A named ban of a rule on
// trial is not written beside enforced bans, so it is named as not counted, as is a golangci-lint setting and a
// tool this job does not have. The count says what a preset loads, not what a project's own config leaves of it.
import fs from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";

const [preset, root, ...reports] = process.argv.slice(2);

const bindings = fs
  .globSync("*/*/rules/*.jsonl", { cwd: path.join(root, "rulebook") })
  .sort()
  .flatMap((file) => fs.readFileSync(path.join(root, "rulebook", file), "utf8").split("\n"))
  .filter(Boolean)
  .map((line) => JSON.parse(line))
  .filter((rule) => rule.status === "active" || rule.status === "trial")
  .flatMap((rule) => (rule.bindings ?? []).filter((b) => b.severity !== "off").map((b) => ({ ...b, status: rule.status })));

const of = (tool) => bindings.filter((b) => b.tool === tool);
const setting = (b) => b.entry.startsWith("linterOptions.");
// A key with a colon is one named ban under a rule that holds one setting.
const named = (b) => b.entry.includes(":");

// What ESLint's printed config holds of the bindings, as their entries. It prints a config for one path, so a rule
// is looked for at every path a binding's pair sits at, and a named ban at its own binding's path.
const eslintLoaded = async (eslint, wanted) => {
  const every = [...new Set(["src/index.ts", "src/index.tsx", ...wanted.map((b) => b.pair_path).filter(Boolean)])];
  const configs = new Map();
  for (const file of every) configs.set(file, await eslint.calculateConfigForFile(file));
  // The ESLint rules a ban in force holds at error.
  const strict = new Set(wanted.filter((b) => b.status === "active" && b.severity === "error").map((b) => b.entry.split(":")[0]));
  const on = (config, rule, status) => {
    const entry = config?.rules?.[rule];
    if (entry === undefined) return undefined;
    if (strict.has(rule)) return entry[0] === 2 ? entry : undefined;
    if (status === "trial") return entry[0] === 1 ? entry : undefined;
    return entry[0] >= 1 ? entry : undefined;
  };
  const held = (b) => {
    // ESLint's own default for a linter setting is warning, so only error shows that the preset wrote it.
    if (setting(b)) {
      const name = b.entry.slice("linterOptions.".length);
      return b.severity === "error" && [...configs.values()].some((c) => c?.linterOptions?.[name] === 2);
    }
    const [rule, name] = b.entry.split(":");
    if (name === undefined) return [...configs.values()].some((c) => on(c, rule, b.status) !== undefined);
    // The preset opens each of a named ban's messages with the rules behind it and the name, "[a.b.1/name] ".
    const at = b.pair_path === undefined ? every : [b.pair_path];
    return at.some((file) => JSON.stringify(on(configs.get(file), rule, b.status) ?? null).includes(`/${name}]`));
  };
  return new Set(wanted.filter(held).map((b) => b.entry));
};

const golangciLoaded = (...read) => new Set(read.flatMap((report) => report.Enabled.map((l) => l.name)));

const missingFrom = (bound, loaded) => [...new Set(bound)].filter((key) => !loaded.has(key)).sort();

// A red case for each reader, before anything either reads is believed. ESLint's bare config covers a.js and no
// TypeScript file, and a file it does not cover has no config at all, so each case asks at a.js and each red one
// has a green one beside it: a config that was never read passes neither.
const cwd = path.dirname(path.resolve(preset));
const over = (block) => new ESLint({ cwd, overrideConfigFile: true, overrideConfig: block ? [block] : [] });
const reads = async (block, binding) => (await eslintLoaded(over(block), [{ ...binding, pair_path: "a.js" }])).size === 1;
const setting_ = { entry: "linterOptions.reportUnusedDisableDirectives", severity: "error" };
if (await reads(undefined, setting_)) throw new Error("a linter setting nobody wrote reads as loaded");
if (!(await reads({ linterOptions: { reportUnusedDisableDirectives: "error" } }, setting_))) {
  throw new Error("a linter setting that is written does not read as loaded");
}
const theirs = { rules: { "no-restricted-syntax": ["error", { selector: "X", message: "[a.b.1/theirs] no" }] } };
if (await reads(theirs, { entry: "no-restricted-syntax:mine" })) {
  throw new Error("another ban's entry reads as a named ban loaded");
}
if (!(await reads(theirs, { entry: "no-restricted-syntax:theirs" }))) {
  throw new Error("a named ban that is written does not read as loaded");
}
const warned = { rules: { "no-debugger": "warn" } };
const failed = { rules: { "no-debugger": "error" } };
const inForce = { entry: "no-debugger", severity: "error", status: "active" };
const onTrial = { entry: "no-debugger", severity: "error", status: "trial" };
if (await reads(warned, inForce)) throw new Error("a rule in force loaded as a warning reads as loaded");
if (!(await reads(failed, inForce))) throw new Error("a rule in force loaded at error does not read as loaded");
if (await reads(failed, onTrial)) throw new Error("a rule on trial loaded at error reads as loaded");
if (!(await reads(warned, onTrial))) throw new Error("a rule on trial loaded as a warning does not read as loaded");
if (!(await reads(warned, { entry: "no-debugger", severity: "warning", status: "active" }))) {
  throw new Error("a rule loaded as a warning does not read as loaded at warning");
}
if (golangciLoaded({ Enabled: [], Disabled: [{ name: "forbidigo" }] }).has("forbidigo")) {
  throw new Error("a disabled linter reads as loaded");
}
if (!golangciLoaded({ Enabled: [] }, { Enabled: [{ name: "forbidigo" }] }).has("forbidigo")) {
  throw new Error("a linter the second report enables does not read as loaded");
}

const trialBan = (b) => b.status === "trial" && named(b);
const dotted = (b) => b.entry.includes(".");
const eslintWanted = of("eslint").filter((b) => !trialBan(b));
const preset_eslint = new ESLint({ cwd, overrideConfigFile: path.resolve(preset) });

const tools = {
  eslint: {
    bound: eslintWanted.map((b) => b.entry),
    loaded: await eslintLoaded(preset_eslint, eslintWanted),
    skipped: of("eslint").filter(trialBan),
  },
  "golangci-lint": {
    bound: of("golangci-lint").filter((b) => !dotted(b)).map((b) => b.entry),
    loaded: golangciLoaded(...reports.map((file) => JSON.parse(fs.readFileSync(file, "utf8")))),
    skipped: of("golangci-lint").filter(dotted),
  },
};

let red = false;
for (const [tool, { bound, loaded, skipped }] of Object.entries(tools)) {
  for (const b of skipped) console.log(`${tool}: ${b.entry} not counted`);
  const keys = new Set(bound);
  if (keys.size === 0) {
    console.log(`::error::${tool}: the rulebook binds nothing, so nothing was counted`);
    red = true;
    continue;
  }
  const missing = missingFrom(bound, loaded);
  console.log(`${tool}: ${keys.size - missing.length} of ${keys.size} bound rules loaded`);
  for (const key of missing) console.log(`::error::${tool}: ${key} is bound and the preset does not load it at its severity`);
  red ||= missing.length > 0;

  // The plant: one bound rule taken out of what was read must be missed.
  const planted = [...keys].find((key) => loaded.has(key));
  const without = new Set(loaded);
  without.delete(planted);
  if (planted === undefined || !missingFrom(bound, without).includes(planted)) {
    console.log(`::error::${tool}: a bound rule taken out of the printed config is not missed`);
    red = true;
  } else {
    console.log(`${tool}: the plant, ${planted} taken out, is red`);
  }
}

const others = new Set(bindings.map((b) => b.tool).filter((tool) => !(tool in tools)));
for (const tool of [...others].sort()) console.log(`${tool}: not counted, this job does not have it`);

process.exit(red ? 1 : 0);
