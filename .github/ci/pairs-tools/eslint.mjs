// Runs every ESLint example pair through ESLint with the preset as it ships, narrowed to the binding's one rule:
// the bad file must be found by that rule and by nothing else, and the good file must be clean. Each further bad
// file of a pair, bad-2 and on, is run by itself and must be found too. The bindings and
// their pairs are read from the rulebook, never listed here. pairs-tools.sh copies this file and the preset beside
// the installed packages, which both import.
//
//   node eslint.mjs <preset> <work> <repository root>
//
// The typed rules keep every project they have read, and one process over every binding runs out of memory, so
// the bindings are run in slices, each in a process of its own: a fourth argument is a slice's first binding.
//
// A pair's side is one file, which lies at the binding's pair_path, or a folder, which is the project's files.
//
// A rule's options are the preset's entry. A rule that is not yet active has no entry, and there the binding's own
// severity and value are used, the data the preset is written from.
//
// A binding at severity off reports nothing, so no pair can prove it. Its proof is that the preset, as ESLint works
// it out for a source file, holds its key at off. It has no pair and no case by name, and it gives its reason.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ESLint } from "eslint";

const [preset, work, root, first] = process.argv.slice(2);
const SLICE = 25;

// The plugin a key's prefix names. The preset registers the same modules, so registering one again is no clash.
const PLUGINS = {
  "@eslint-community/eslint-comments": "@eslint-community/eslint-plugin-eslint-comments",
  "@eslint-react": "@eslint-react/eslint-plugin",
  "@tanstack/query": "@tanstack/eslint-plugin-query",
  "@typescript-eslint": "typescript-eslint",
  "better-tailwindcss": "eslint-plugin-better-tailwindcss",
  "check-file": "eslint-plugin-check-file",
  i18next: "eslint-plugin-i18next",
  "import-x": "eslint-plugin-import-x",
  "jsx-a11y-x": "eslint-plugin-jsx-a11y-x",
  playwright: "eslint-plugin-playwright",
  react: "eslint-plugin-react",
  "react-hooks": "eslint-plugin-react-hooks",
  "react-refresh": "eslint-plugin-react-refresh",
  "react-you-might-not-need-an-effect": "eslint-plugin-react-you-might-not-need-an-effect",
  storybook: "eslint-plugin-storybook",
  vitest: "@vitest/eslint-plugin",
  zod: "eslint-plugin-zod",
};

// Cases by name: a rule about a file's or a folder's NAME, which a pair cannot show because both sides of a pair
// sit at one pair_path. One content at two paths: red on the bad one, clean on the good one. Such a case counts as
// that binding's pair. A row whose binding is gone, or whose binding has a pair, is red.
const CASES = [
  {
    rule: "code.naming.2",
    entry: "check-file/filename-naming-convention",
    bad: "src/PriceList.ts",
    good: "src/price-list.ts",
    content: "export const size = 1;\n",
  },
  {
    rule: "code.naming.2",
    entry: "check-file/folder-naming-convention",
    bad: "src/domains/PriceList/index.ts",
    good: "src/domains/price-list/index.ts",
    content: "export const size = 1;\n",
  },
];

// bookLines is every rule of the book, one a line in rulebook/<layer>/<part>/rules/<concern>.jsonl.
const bookLines = () =>
  fs
    .globSync("*/*/rules/*.jsonl", { cwd: path.join(root, "rulebook") })
    .sort()
    .flatMap((file) =>
      fs
        .readFileSync(path.join(root, "rulebook", file), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => ({ ...JSON.parse(line), part: file.split("/")[1] })),
    );

const plugin = async (key) => {
  const cut = key.lastIndexOf("/");
  if (cut < 0) return {};
  const prefix = key.slice(0, cut);
  if (!(prefix in PLUGINS)) throw new Error(`no package is named here for the plugin ${prefix}`);
  const module = (await import(PLUGINS[prefix])).default;
  return { [prefix]: prefix === "@typescript-eslint" ? module.plugin : module };
};

// A binding says "warning" where ESLint says "warn".
const level = (severity) => (severity === "warning" ? "warn" : severity);

const bindingEntry = (binding) => [
  level(binding.severity),
  ...(binding.entry_value === undefined ? [] : [binding.entry_value]),
  ...(binding.options === undefined ? [] : [binding.options]),
];

// A key with a colon is one named ban under a rule that holds one setting: ESLint knows the part before the colon,
// and the preset opens each of the ban's messages with the rules behind it and the name, "[a.b.1/name] ".
const named = (key) => {
  const [rule, name] = key.split(":");
  return { rule, mark: name === undefined ? undefined : `/${name}]` };
};

// fires says whether the bad side is proved: something is found, and all of it is this binding's own. Another ban's
// finding under the same rule is not, and neither is a file ESLint cannot read. A linter setting's finding
// carries no rule id.
const fires = (messages, key) => {
  const { rule, mark } = named(key);
  const id = rule.startsWith("linterOptions.") ? null : rule;
  const own = (m) => m.ruleId === id && !m.fatal && (mark === undefined || m.message.includes(mark));
  return messages.length > 0 && messages.every(own);
};

// The red case of fires, before any pair: it stops the run if another ban's finding would pass as a proof.
const other = { ruleId: "no-restricted-syntax", message: "[a.b.1/theirs] not this one" };
const own = { ruleId: "no-restricted-syntax", message: "[a.b.2/mine] this one" };
if (fires([other], "no-restricted-syntax:mine") || fires([own, other], "no-restricted-syntax:mine")) {
  throw new Error("another ban's finding passes as a named ban's proof");
}
if (!fires([own], "no-restricted-syntax:mine")) throw new Error("a named ban's own finding does not prove it");

// settingHeld says whether the preset holds a linter setting at the binding's severity. ESLint's own default for
// the setting is warning, so only error shows that the preset wrote it.
const settingHeld = (value, severity) => severity === "error" && value === 2;

// Its red case: a config that does not write the setting holds nothing.
const bare = await new ESLint({ overrideConfigFile: true }).calculateConfigForFile("a.js");
if (settingHeld(bare?.linterOptions?.reportUnusedDisableDirectives, "error")) {
  throw new Error("a linter setting nobody wrote passes as held");
}

// offHeld says whether a worked-out entry is there and is off.
const offHeld = (entry) => entry?.[0] === 0;

// Its red cases: a key nobody wrote and a warning are not off.
if (offHeld(bare?.rules?.["no-debugger"]) || offHeld([1]) || !offHeld([0])) {
  throw new Error("an entry that is not off passes as off");
}

// marked is one named ban alone, written as the preset writes it, for a rule the preset does not hold it for.
const marked = (binding) => {
  const mark = `[${binding.rule_id}${named(binding.entry).mark} `;
  const say = (ban) => ({ ...ban, message: mark + (ban.message ?? "") });
  const { paths, patterns, ...syntax } = binding.options;
  if (paths === undefined && patterns === undefined) return [level(binding.severity), say(syntax)];
  return [level(binding.severity), { ...(paths && { paths: paths.map(say) }), ...(patterns && { patterns: patterns.map(say) }) }];
};

const places = new Map(
  fs
    .readFileSync(path.join(root, "rulebook", "places.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .map((p) => [p.place_id, p]),
);

// filled is the binding with each place it fills set to that place's example, a path of the side's project. Only a
// row the preset does not hold needs it: the preset's own entries are filled by gragas.
const filled = (binding, cwd) => {
  if (binding.fills === undefined) return binding;
  const options = structuredClone(binding.options);
  for (const [pointer, id] of Object.entries(binding.fills)) {
    const example = places.get(id)?.example;
    if (typeof example !== "string") throw new Error(`the place ${id} has no one path as its example`);
    const keys = pointer.slice(1).split("/");
    const last = keys.pop();
    keys.reduce((at, key) => at[key], options)[last] = path.join(cwd, example);
  }
  return { ...binding, options };
};

const show = (m) => `${m.fatal ? "fatal" : m.ruleId} at ${m.line}:${m.column}: ${m.message}`;

// lay writes one side at its path, in its own project.
const lay = (dir, side, { at, content, folder }) => {
  const cwd = path.join(dir, side);
  fs.mkdirSync(cwd, { recursive: true });
  const tsconfig = {
    compilerOptions: { strict: true, jsx: "preserve", target: "es2022", module: "preserve" },
    include: ["**/*.ts", "**/*.tsx"],
  };
  fs.writeFileSync(path.join(cwd, "tsconfig.json"), JSON.stringify(tsconfig));
  // import-x/no-extraneous-dependencies reads nothing without a package.json.
  fs.writeFileSync(path.join(cwd, "package.json"), JSON.stringify({ name: "pair", private: true }));
  // A side that is a folder is a whole project, with what it has installed. Copied after the two files above, so
  // that a side's own tsconfig.json or package.json stands.
  if (folder !== undefined) fs.cpSync(folder, cwd, { recursive: true });
  else {
    const target = path.join(cwd, at);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  // The Tailwind rules turn themselves off where the project has no tailwindcss.
  const tailwind = path.resolve(path.dirname(preset), "node_modules", "tailwindcss");
  if (fs.existsSync(tailwind)) {
    fs.mkdirSync(path.join(cwd, "node_modules"), { recursive: true });
    fs.symlinkSync(tailwind, path.join(cwd, "node_modules", "tailwindcss"));
  }
  return cwd;
};

// A built file names the repository's root from where it stands, .gragas/presets/eslint/, and here it stands beside
// the packages it imports. So each project gets a copy with its own folder written as that root.
const ROOT = 'import.meta.dirname + "/../../.."';
const presetFor = (cwd) => {
  const text = fs.readFileSync(preset, "utf8");
  if (!text.includes(ROOT)) {
    // Zones without the root text are looked for from the preset's folder, and no side is ever red.
    if (/\bzones["']?\s*:/.test(text)) throw new Error(`the preset has zones and not the root text ${ROOT}: it is of an older eslint plugin`);
    return path.resolve(preset);
  }
  const copy = path.resolve(path.dirname(preset), `rooted-${path.relative(work, cwd).replaceAll(path.sep, "-")}.mjs`);
  fs.writeFileSync(copy, text.replaceAll(ROOT, JSON.stringify(cwd)));
  return copy;
};

// shipped is ESLint over the preset as it ships, in one project.
const shipped = (cwd) => ({
  cwd,
  overrideConfigFile: presetFor(cwd),
  // Typed rules read the pair's own project.
  overrideConfig: [
    {
      files: ["**/*.{ts,mts,cts,tsx}"],
      languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: cwd } },
    },
  ],
});

const lint = async (binding, cwd, rule, at, linted = [at]) => {
  const { rule: key, mark } = named(binding.entry);
  const options = { ...shipped(cwd), ruleFilter: ({ ruleId }) => ruleId === key };
  // A linter setting is no rule: its finding carries no rule id, and every rule stays on so that a directive
  // for another rule is judged as it would be in a project.
  const setting = key.startsWith("linterOptions.") ? key.slice("linterOptions.".length) : undefined;
  if (setting !== undefined) delete options.ruleFilter;
  const held = async (eslint) => {
    const config = await eslint.calculateConfigForFile(at);
    return setting === undefined ? config?.rules?.[key] : config?.linterOptions?.[setting];
  };
  const holds = (entry) => {
    if (setting !== undefined) return settingHeld(entry, binding.severity);
    return entry !== undefined && (mark === undefined || JSON.stringify(entry).includes(mark));
  };
  // A rule on trial has its plain key in the preset, but a named ban of one is not written beside enforced bans.
  const unwritten = mark !== undefined && rule.status !== "active" && !holds(await held(new ESLint(options)));
  if (setting === undefined && (rule.status === "proposed" || unwritten)) {
    options.overrideConfig.push({
      files: ["**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
      plugins: await plugin(key),
      rules: { [key]: mark === undefined ? bindingEntry(filled(binding, cwd)) : marked(binding) },
    });
  }
  const eslint = new ESLint(options);
  const entry = await held(eslint);
  if (!holds(entry)) throw new Error(`the preset has no entry for ${binding.entry} on ${at}`);
  const results = await eslint.lintFiles(linted);
  return { entry, messages: results.flatMap((r) => r.messages) };
};

const lines = bookLines();
const rules = new Map(lines.map((r) => [r.id, r]));
const pairs = new Set(lines.flatMap((r) => (r.pairs ?? []).map((p) => `${r.id} ${p.number}`)));
// PAIR_PARTS, where set, is the parts a preset was built for: only their rules' bindings are run.
const parts = process.env.PAIR_PARTS?.split(",");
// PAIR_KINDS, where set, is the kinds of project that preset was built for. A rule whose scope names other kinds
// alone is in no such preset, so it is not run here, and is named.
const kinds = process.env.PAIR_KINDS?.split(",");
const scopeKinds = new Map();
for (const line of fs.readFileSync(path.join(root, "rulebook", "scope_tags.jsonl"), "utf8").split("\n").filter(Boolean)) {
  const { scope_id: scope, tag_id: tag, is_excluded: excluded } = JSON.parse(line);
  if (excluded || !tag.startsWith("kind.")) continue;
  scopeKinds.set(scope, [...(scopeKinds.get(scope) ?? []), tag.slice("kind.".length)]);
}
const otherKinds = (r) =>
  kinds !== undefined && (r.scopes ?? []).some((s) => scopeKinds.has(s) && !scopeKinds.get(s).some((k) => kinds.includes(k)));
const built = lines.filter((r) => parts === undefined || parts.includes(r.part));
if (first === undefined) {
  for (const r of built.filter((r) => otherKinds(r) && r.bindings?.some((b) => b.tool === "eslint"))) {
    console.log(`left out: ${r.id} is for other kinds of project than ${kinds.join(", ")}`);
  }
}
const bindings = built.filter((r) => !otherKinds(r)).flatMap((r) =>
  (r.bindings ?? [])
    .filter((b) => b.tool === "eslint")
    .map(({ value, ...b }) => ({
      ...b,
      rule_id: r.id,
      entry_value: value,
    })),
);

const caseOf = (b) => CASES.find((c) => c.rule === b.rule_id && c.entry === b.entry);

// sides is what a binding is proved on: its example pair, or its case by name.
const sides = (binding) => {
  const named = caseOf(binding);
  if (binding.pair === undefined) {
    if (named === undefined) throw new Error("the binding has no pair");
    return { bad: { at: named.bad, content: named.content }, good: { at: named.good, content: named.content } };
  }
  if (named !== undefined) throw new Error("the binding has a pair, so its case by name must go");
  if (!pairs.has(`${binding.rule_id} ${binding.pair}`)) throw new Error("the rule's line has no pair of that number");
  const from = path.join(root, "rulebook", "pairs", binding.rule_id, String(binding.pair));
  const files = fs.readdirSync(from);
  const further = files.map((f) => f.split(".")[0]).filter((side) => /^bad-\d+$/.test(side));
  return Object.fromEntries(
    ["bad", "good", ...further.sort()].map((side) => {
      if (files.includes(side)) {
        const folder = path.join(from, side);
        if (fs.existsSync(path.join(folder, binding.pair_path))) return [side, { at: binding.pair_path, folder }];
        // A rule about a file's name: the good project holds the right names instead, and each of them is linted.
        if (side !== "good") throw new Error(`the ${side} side has no ${binding.pair_path}`);
        const held = fs.globSync("**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}", { cwd: folder, exclude: ["**/node_modules/**"] });
        return [side, { at: binding.pair_path, folder, linted: held.sort() }];
      }
      const file = files.find((f) => f.slice(0, f.indexOf(".")) === side);
      if (file === undefined) throw new Error(`the pair has no ${side} file`);
      return [side, { at: binding.pair_path, content: fs.readFileSync(path.join(from, file), "utf8") }];
    }),
  );
};

// off proves a binding at severity off, or throws why it is not proved.
const off = async (binding, dir) => {
  if (binding.pair !== undefined) throw new Error("the binding is off, so it can have no pair");
  if (caseOf(binding) !== undefined) throw new Error("the binding is off, so its case by name must go");
  if (!binding.reason) throw new Error("the binding is off and gives no reason");
  const at = "src/index.ts";
  const eslint = new ESLint(shipped(lay(dir, "off", { at, content: "export const size = 1;\n" })));
  const entry = (await eslint.calculateConfigForFile(at))?.rules?.[binding.entry];
  if (entry === undefined) throw new Error(`the preset has no entry for ${binding.entry} on ${at}`);
  if (!offHeld(entry)) throw new Error(`the preset holds ${binding.entry} at ${JSON.stringify(entry)}, not at off`);
};

// The whole run: one process for each slice, and the checks that need every binding.
if (first === undefined) {
  let failed = false;
  for (let at = 0; at < bindings.length; at += SLICE) {
    const args = [process.argv[1], preset, work, root, String(at)];
    const child = spawnSync(process.execPath, args, { stdio: "inherit" });
    if (child.status !== 0) {
      console.log(`::error::the slice from binding ${at} ended with ${child.status ?? child.signal}`);
      failed = true;
    }
  }
  for (const c of CASES) {
    if (bindings.some((b) => caseOf(b) === c)) continue;
    console.log(`::error::not proved: ${c.rule} case by name, eslint ${c.entry}: no binding`);
    failed = true;
  }
  if (bindings.length === 0) console.log("::error::no ESLint pair was found");
  process.exit(failed || bindings.length === 0 ? 1 : 0);
}

let proved = 0;
let spared = 0;
const red = [];
for (const [offset, binding] of bindings.slice(Number(first), Number(first) + SLICE).entries()) {
  const index = Number(first) + offset;
  const which = binding.pair ?? (caseOf(binding) ? "(case by name)" : "(none)");
  const name = `${binding.rule_id} pair ${which}, eslint ${binding.entry}`;
  console.log(name);
  try {
    const rule = rules.get(binding.rule_id);
    if (rule === undefined) throw new Error("the binding names no rule of the rulebook");
    if (binding.severity === "off") {
      await off(binding, path.join(work, String(index)));
      console.log("  off, as the binding says");
      spared++;
      continue;
    }
    const sided = sides(binding);
    const found = {};
    let entry;
    for (const side of Object.keys(sided)) {
      const cwd = lay(path.join(work, String(index)), side, sided[side]);
      ({ entry, messages: found[side] } = await lint(binding, cwd, rule, sided[side].at, sided[side].linted));
    }
    const { good, ...bads } = found;
    console.log(`  options: ${JSON.stringify(entry)}`);
    let shown = true;
    for (const [side, bad] of Object.entries(bads)) {
      const ok = fires(bad, binding.entry);
      shown &&= ok;
      console.log(`  ${side}:  ${ok ? "red" : "NOT AS EXPECTED"} ${bad.map(show).join(" | ") || "no message"}`);
    }
    console.log(`  good: ${good.length === 0 ? "clean" : `NOT CLEAN ${good.map(show).join(" | ")}`}`);
    if (shown && good.length === 0) proved++;
    else red.push(name);
  } catch (error) {
    console.log(`  NOT PROVED: ${error.message}`);
    red.push(name);
  }
}

console.log(`eslint pairs: ${proved} proved, ${spared} off, ${red.length} red, of ${proved + spared + red.length} bindings`);
for (const name of red) console.log(`::error::not proved: ${name}`);
process.exit(red.length === 0 && proved + spared > 0 ? 0 : 1);
