// Runs the musts on trial of the published release v2.0.0 over four of our own public projects, with that
// release's preset files. A finding is given to a rule by the entry of the rule's binding, never by the look
// of its name; what no binding claims, or no preset can ask, is printed as such and never as 0. The log gets
// rule ids and counts; a file and line only for SHOWN. No tool's own output is printed or kept.
//
//   node musts-51.mjs <checkout of v2.0.0> <work> <tools>
//
// <tools> holds node_modules (the pairs-tools lock), ast-grep, golangci-lint and zizmor.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [book, work, tools] = process.argv.slice(2).map((p) => path.resolve(p));

// Rules that say nothing about a secret or a security hole. Every other rule shows its id and count alone.
const SHOWN = new Set([
  "arch.layers.6", "cli.config.7", "code.deadcode.2", "code.deadcode.4", "code.idioms.1", "code.size.4",
  "go.concurrency.2", "go.errors.5", "tests.isolation.10", "tests.runners.2", "ts.lint.5", "ts.lint.6", "web.parts.22",
  "web.states.4", "web.testing.1",
]);
const PLACES = 40;
// A finding of a secret or a hole says no project and no place: the log gets a sum.
const SECRET_TOOLS = new Set(["zizmor", "gitleaks", "gosec"]);
const SECRET_IDS = /^(supply\.|daemon\.|postgres\.queries\.|agents\.guards\.)/;
const total = (list) => list.reduce((sum, n) => sum + n, 0);

const jsonl = (name) =>
  readFileSync(path.join(book, name), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const musts = jsonl("rules.jsonl").filter((r) => r.status === "trial" && r.strength === "must").map((r) => r.rule_id);
const bindings = jsonl("bindings.jsonl").filter((b) => musts.includes(b.rule_id));
const every = jsonl("bindings.jsonl"); // all rules' bindings, to tell another rule's finding from nobody's
const of = (tool) => every.filter((b) => b.tool_id === tool);
const secret = (rule) => SECRET_IDS.test(rule) || every.some((b) => b.rule_id === rule && (SECRET_TOOLS.has(b.tool_id) || SECRET_TOOLS.has(b.entry)));

const found = new Map(); // rule id -> [{project, file, line}]
const notJudged = [];
const unclaimed = new Map(); // "tool, project, name" -> count
const unnamed = (tool, project, name) => {
  const key = `${tool}\t${project}\t${name}`;
  unclaimed.set(key, (unclaimed.get(key) ?? 0) + 1);
};
const add = (rule, project, file, line) => {
  if (!found.has(rule)) found.set(rule, []);
  found.get(rule).push({ project, file, line });
};
// A tool's run: what it says stays here, but for the first line of its own error where `says` is its exit.
const firstError = (text, cwd) => {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const line = lines.find((l) => /level=error|^Error\b|ERR_|npm (ERR!|error)/.test(l)) ?? lines[0];
  if (!line) return "";
  const inside = line.replaceAll(`${cwd}/`, "").replaceAll(cwd, ".").replace(/(?<![\w.])\/(?:[^\s"':\\/]+\/)+/g, "");
  return `: ${Buffer.from(inside).subarray(0, 200).toString().replace(/\uFFFD+$/, "")}`;
};
const run = (cmd, args, cwd, ok, says) => {
  const got = spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 1 << 29, timeout: 900_000 });
  if (got.error || got.signal || !ok.includes(got.status)) {
    const why = says?.includes(got.status) ? firstError(`${got.stderr}\n${got.stdout}`, cwd) : "";
    throw new Error(`exit ${got.status ?? got.signal ?? got.error.code}${why}`);
  }
  return got.stdout;
};
const broken = new Set(); // tools that failed on some project: their rules are never a bare 0
const judged = (project, tool, fn) => {
  try {
    fn();
    console.log(`ran ${tool} on ${project}`);
  } catch (e) {
    broken.add(tool);
    notJudged.push(`${tool} on ${project}: ${e instanceof SyntaxError ? "its report did not parse" : e.message}`);
  }
};
const tracked = (dir) => execFileSync("git", ["-C", dir, "ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
const ours = (f) => !/(^|\/)(testdata|vendor|node_modules)\//.test(f);

// The projects.
mkdirSync(work, { recursive: true });
const projects = [];
for (const name of ["gragas", "gragas-plugins", "gragas-plugin-sdk"]) {
  const dir = path.join(work, name);
  execFileSync("git", ["clone", "-q", "--depth", "1", `https://github.com/birdtable/${name}`, dir]);
  console.log(`${name} at ${execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim()}`);
  projects.push({ name, dir });
}
const app = path.join(work, "web-app");
mkdirSync(path.join(app, "src"), { recursive: true });
writeFileSync(path.join(app, "package.json"), '{"name":"widget-board","version":"0.0.0","private":true,"type":"module","devEngines":{"packageManager":{"name":"pnpm","version":"11.0.0","onFail":"error"}}}\n');
writeFileSync(path.join(app, "tsconfig.json"), '{"compilerOptions":{"strict":true,"noEmit":true,"module":"nodenext","target":"es2023","lib":["es2023","dom"]},"include":["src"]}\n');
writeFileSync(path.join(app, "src/total.ts"), "export function total(values: readonly number[]): number {\n  let sum = 0;\n  for (const value of values) {\n    sum += value;\n  }\n  return sum;\n}\n");
writeFileSync(path.join(app, "src/main.ts"), 'import { total } from "./total.js";\n\ndocument.title = String(total([1, 2]));\n');
for (const [rule, at] of [
  ["dynamodb.writes.1", "src/handlers/order.ts"],
  ["gates.hooks.6", "lefthook.yml"],
  ["postgres.client.1", "src/handlers/user.ts"],
  ["sst.constructs.4", "infra/stage.ts"],
  ["web.testing.1", "playwright.config.ts"],
  ["web.testing.10", "e2e/basket.spec.ts"],
]) {
  mkdirSync(path.join(app, path.dirname(at)), { recursive: true });
  copyFileSync(path.join(book, "pairs", rule, "1", `good${path.extname(at)}`), path.join(app, at));
}
execFileSync("git", ["-C", app, "init", "-q"]);
execFileSync("git", ["-C", app, "add", "-A"]);
projects.push({ name: "web-app", dir: app });

// ESLint reads the preset beside the packages it imports, plus the lines the preset's README has a project add.
copyFileSync(path.join(book, "presets/eslint/eslint.config.js"), path.join(tools, "preset.mjs"));
writeFileSync(path.join(tools, "eslint.config.mjs"), `import rulebook from "./preset.mjs";
import tseslint from "typescript-eslint";
const globals = await import("globals").then((m) => m.default, () => ({ node: {}, browser: {} }));
export default [
  { ignores: ["**/dist/**", "**/coverage/**", "**/.cache/**", "**/*.gen.ts", "**/testdata/**"] },
  ...rulebook,
  { files: ["**/*.{ts,tsx,mts,cts}"], languageOptions: { parserOptions: { projectService: { allowDefaultProject: ["*.config.ts"] }, tsconfigRootDir: process.cwd() } } },
  { files: ["**/*.test.{ts,tsx}"], ...tseslint.configs.disableTypeChecked },
  { files: ["**/*.{js,mjs,cjs}"], ...tseslint.configs.disableTypeChecked },
  { files: ["**/*.{js,mjs,cjs}"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
`);

// What the release's presets turn on. A binding whose entry no preset asks is "not run", not 0.
const preset = (await import(pathToFileURL(path.join(tools, "preset.mjs")).href)).default;
const settings = new Map(); // eslint rule -> every setting of it that is on, as text
for (const block of preset) {
  for (const [name, value] of Object.entries(block.rules ?? {})) {
    const level = [value].flat()[0];
    if (level !== "off" && level !== 0) settings.set(name, `${settings.get(name) ?? ""}${JSON.stringify(value)}`);
  }
}
const linters = new Set(JSON.parse(readFileSync(path.join(book, "presets/golangci-lint/golangci.json"), "utf8")).linters.enable);
const astGrep = new Set(readFileSync(path.join(book, "presets/ast-grep/rules.yml"), "utf8").match(/^id: *\S+/gm).map((l) => l.replace(/^id: */, "").replace(/^["']|["']$/g, "")));

// A restricted-import or -syntax rule of ESLint is shared: the entry's suffix, or the binding's own message,
// says whose finding or setting it is.
const carries = (b, text) => {
  const [, suffix] = b.entry.split(":");
  if (suffix === undefined) return true;
  const own = [b.options?.message, ...(b.options?.paths ?? []).map((p) => p.message), ...(b.options?.patterns ?? []).map((p) => p.message)];
  return text.includes(`[${b.rule_id}/${suffix}]`) || own.some((m) => m && (text.includes(m) || text.includes(JSON.stringify(m).slice(1, -1))));
};
const asks = (b) => {
  if (b.tool_id === "ast-grep") return astGrep.has(b.entry);
  if (b.tool_id === "zizmor") return true;
  if (b.tool_id === "golangci-lint") return linters.has(b.entry);
  if (b.tool_id !== "eslint") return false;
  const name = b.entry.split(":")[0];
  return settings.has(name) && carries(b, settings.get(name));
};
// A linter that several rules are bound to, with nothing in the release to tell their findings apart.
const shared = (b) => b.tool_id === "golangci-lint" && new Set(of(b.tool_id).filter((o) => o.entry === b.entry).map((o) => o.rule_id)).size > 1;

// The release's list of linters with the settings the book holds today, beside this script's own checkout.
const golangci = JSON.parse(readFileSync(path.join(book, "presets/golangci-lint/golangci.json"), "utf8"));
const held = JSON.parse(readFileSync(new URL("../../presets/golangci-lint/settings.json", import.meta.url), "utf8"));
golangci.run = held.run;
Object.assign(golangci.linters, held.linters);

// Gives one finding to the musts whose binding claims it.
const claim = (tool, entry, project, file, line, message) => {
  const owners = of(tool).filter((b) => b.entry.split(":")[0] === entry && (message === undefined || carries(b, message)));
  if (!owners.length) unnamed(tool, project, entry);
  for (const rule of new Set(owners.map((b) => b.rule_id))) if (musts.includes(rule)) add(rule, project, file, line);
};
// Linters whose findings may show their place: none of them asks after a secret or a hole.
const PLACED = new Set(["revive", "staticcheck", "govet"]);
if ([...SHOWN].some(secret) || [...PLACED].some((l) => SECRET_TOOLS.has(l))) throw new Error("a rule or a linter of secrets or holes would show its places");
const byCheck = new Map(); // "linter, check, project" -> [{file, line}], of shared linters

for (const { name, dir } of projects) {
  const files = tracked(dir);

  if (files.length) {
    judged(name, "ast-grep", () => {
      mkdirSync(path.join(dir, ".musts51"), { recursive: true });
      cpSync(path.join(book, "presets/ast-grep/rules.yml"), path.join(dir, ".musts51/rules.yml"));
      writeFileSync(path.join(dir, "sgconfig-musts51.yml"), "ruleDirs:\n  - .musts51\n");
      const out = run(path.join(tools, "ast-grep"), ["scan", "-c", "sgconfig-musts51.yml", "--no-ignore", "hidden", "--json=compact"], dir, [0, 1]);
      for (const m of JSON.parse(out)) claim("ast-grep", m.ruleId, name, m.file, m.range.start.line + 1);
    });
  }

  for (const mod of files.filter((f) => ours(f) && path.basename(f) === "go.mod")) {
    const at = path.join(dir, path.dirname(mod));
    const under = path.dirname(mod) === "." ? "" : `${path.dirname(mod)}/`;
    // golangci-lint exits 5 on a module with no Go file: that is "no file", not a failed run.
    if (!files.some((f) => ours(f) && f.endsWith(".go") && f.startsWith(under))) {
      console.log(`golangci-lint on ${name}/${path.dirname(mod)}: no file`);
      continue;
    }
    judged(`${name}/${path.dirname(mod)}`, "golangci-lint", () => {
      writeFileSync(path.join(at, ".golangci-musts51.json"), JSON.stringify(golangci));
      const report = path.join(work, "golangci.json");
      writeFileSync(report, "");
      run(path.join(tools, "golangci-lint"), ["run", "-c", ".golangci-musts51.json", "--issues-exit-code=0", "--timeout=15m", `--output.json.path=${report}`, "./..."], at, [0], [7]);
      for (const i of JSON.parse(readFileSync(report, "utf8")).Issues ?? []) {
        const owners = new Set(of("golangci-lint").filter((b) => b.entry === i.FromLinter).map((b) => b.rule_id));
        const file = path.join(path.dirname(mod), i.Pos.Filename);
        if (!owners.size) unnamed("golangci-lint", name, i.FromLinter);
        else if (owners.size === 1) claim("golangci-lint", i.FromLinter, name, file, i.Pos.Line);
        else {
          // The check's name, where the linter writes one in front of its text; nothing else of the text.
          const check = /^([A-Z]{1,4}\d{4}|[a-z][a-z0-9-]*):/.exec(i.Text)?.[1] ?? "-";
          const key = `${i.FromLinter}\t${check}\t${name}`;
          if (!byCheck.has(key)) byCheck.set(key, []);
          byCheck.get(key).push({ file, line: i.Pos.Line });
        }
      }
    });
  }

  if (files.some((f) => ours(f) && /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/.test(f))) {
    // The project's own packages, so that the typed rules see its types; no install script runs.
    for (const lock of files.filter((f) => ours(f) && /(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/.test(f) && !f.startsWith("tools/"))) {
      const at = path.join(dir, path.dirname(lock));
      judged(`${name}/${path.dirname(lock)}`, "install", () => {
        if (lock.endsWith("pnpm-lock.yaml")) run("corepack", ["pnpm", "install", "--frozen-lockfile", "--ignore-scripts"], at, [0], [1]);
        else run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], at, [0], [1]);
      });
    }
    judged(name, "eslint", () => {
      const out = run(process.execPath, ["--max-old-space-size=8192", path.join(tools, "node_modules/eslint/bin/eslint.js"), "-c", path.join(tools, "eslint.config.mjs"), "--format", "json", "."], dir, [0, 1], [2]);
      let unread = 0;
      for (const f of JSON.parse(out)) {
        for (const m of f.messages) {
          if (m.fatal) unread += 1;
          else if (m.ruleId) claim("eslint", m.ruleId, name, path.relative(dir, f.filePath), m.line, m.message);
        }
      }
      if (unread) notJudged.push(`eslint on ${name}: ${unread} files it could not parse`);
    });
  }

  if (files.some((f) => f.startsWith(".github/"))) {
    judged(name, "zizmor", () => {
      const out = run(path.join(tools, "zizmor"), ["--offline", "--no-progress", "--format", "json", ".github"], dir, [0, 10, 11, 12, 13, 14]);
      for (const f of JSON.parse(out)) {
        if (!f.ignored) claim("zizmor", f.ident, name, "", 0);
      }
    });
  }
}

const places = (hits) => {
  for (const h of hits.slice(0, PLACES)) console.log(`    ${JSON.stringify(h.file)}:${h.line}`);
  if (hits.length > PLACES) console.log(`    and ${hits.length - PLACES} more`);
};

console.log(`\n== ${musts.length} musts on trial: rule, project, count`);
for (const rule of musts.toSorted()) {
  const mine = bindings.filter((b) => b.rule_id === rule);
  const notes = [];
  for (const b of mine) {
    if (!asks(b)) notes.push(`${b.tool_id} ${b.entry}: no preset of the release asks it`);
    else if (shared(b)) notes.push(`${b.tool_id} ${b.entry}: shared with other rules, counted below by check`);
    else if (broken.has(b.tool_id)) notes.push(`${b.tool_id}: failed on a project, see the end`);
  }
  if (broken.has("install") && mine.some((b) => b.tool_id === "eslint")) notes.push("eslint: an install failed, typed checks may be short");
  const hits = found.get(rule) ?? [];
  if (!hits.length) console.log(`${rule}\t${notes.length ? "not judged in full" : "0"}`);
  else if (secret(rule)) console.log(`${rule}\t${hits.length}`);
  for (const { name } of secret(rule) ? [] : projects) {
    const here = hits.filter((h) => h.project === name);
    if (!here.length) continue;
    console.log(`${rule}\t${name}\t${here.length}`);
    if (SHOWN.has(rule)) places(here);
  }
  for (const note of new Set(notes)) console.log(`  ${rule}: ${note}`);
}
console.log(`\n== linters that several rules share: linter, check, project, count (no rule is named by the release)`);
for (const [key, hits] of [...byCheck].toSorted()) {
  if (SECRET_TOOLS.has(key.split("\t")[0])) continue;
  console.log(`${key}\t${hits.length}`);
  if (PLACED.has(key.split("\t")[0])) places(hits);
}
for (const tool of SECRET_TOOLS) {
  const mine = [...byCheck].filter(([key]) => key.split("\t")[0] === tool);
  if (mine.length) console.log(`${tool}\t${total(mine.map(([, hits]) => hits.length))}`);
}
console.log(`\n== findings no binding claims: tool, project, name, count`);
const held_back = new Map(); // tool of secrets or holes -> one sum
for (const [key, count] of [...unclaimed].toSorted()) {
  const [tool, , name] = key.split("\t");
  const which = [tool, name].find((n) => SECRET_TOOLS.has(n));
  if (which) held_back.set(which, (held_back.get(which) ?? 0) + count);
  else console.log(`${key}\t${count}`);
}
for (const [tool, sum] of held_back) console.log(`${tool}\t${sum}`);
console.log(`\n== not judged: ${notJudged.length}`);
for (const line of notJudged) console.log(line);
// Red means a tool could not be asked, never that a rule found something.
process.exit(notJudged.length ? 1 : 0);
