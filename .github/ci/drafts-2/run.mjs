// Runs each drafted entry straight by its tool, first on its own pair, then over the public projects.
// An entry is green only when its bad side is found by it and its good side by nothing of it. A tool that did
// not run, a file it could not read and a missing result are red, never 0. The log gets rule ids, entry names
// and counts: no finding's text or place, and no tool's own output.
//
//   node run.mjs <work> <tools>      run
//   node run.mjs --dry <work>        write every config and pair, run no tool
//
// <tools> holds node_modules (the pairs-tools lock), ast-grep, golangci-lint, conftest, squawk and spectral.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dry = process.argv[2] === "--dry";
const [work, tools] = process.argv.slice(dry ? 3 : 2).map((p) => path.resolve(p));
const here = import.meta.dirname;
const entries = JSON.parse(readFileSync(path.join(here, "drafts.json"), "utf8"));
const PROJECTS = ["gragas", "gragas-plugins", "gragas-plugin-sdk"];

const put = (file, text) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
};
const json = (file, value) => put(file, `${JSON.stringify(value, null, 1)}\n`);
// Fails with fixed words only: a tool's own output never reaches the log.
class Red extends Error {}
const run = (tool, args, cwd, ok, env) => {
  const cmd = tool === "node" ? process.execPath : path.join(tools, tool);
  const got = spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 1 << 29, timeout: 900_000, env: { ...process.env, ...env } });
  if (got.error) throw new Red(`${tool} did not start (${got.error.code})`);
  if (!ok.includes(got.status)) throw new Red(`${tool} exit ${got.status ?? got.signal}${tool === "golangci-lint" ? firstError(got.stderr, cwd) : ""}`);
  return got.stdout;
};
const firstError = (stderr, cwd) => {
  const line = (stderr ?? "").split("\n").find((l) => /level=error|^Error:/.test(l));
  if (!line) return "";
  const inside = line.replaceAll(`${cwd}/`, "").replaceAll(cwd, ".");
  return `: ${inside.replace(/(?<![\w.])\/(?:[^\s"':\\/]+\/)+/g, "").slice(0, 300)}`;
};
const parse = (text, tool) => {
  try {
    return JSON.parse(text);
  } catch {
    throw new Red(`${tool}: its report did not parse`);
  }
};
const known = (e, ...names) => {
  for (const name of Object.keys(e.options ?? {})) if (!names.includes(name)) throw new Red(`option ${name} is not one this runner writes`);
};

// ---- ast-grep: one rule file an entry, and two of the runner's own that show a file was read.
const ROOT = { go: "source_file", typescript: "program", tsx: "program", yaml: "stream" };
const astConfig = (dir, list) => {
  const rules = path.join(dir, ".drafts1");
  const languages = new Map();
  list.forEach((e, i) => {
    known(e, "files", "language", "message", "ignores");
    const { files, language, message, ignores } = e.options;
    if (!ROOT[language]) throw new Red(`ast-grep: no root kind for the language ${language}`);
    if (!e.value) throw new Red("ast-grep: the entry has no rule");
    json(path.join(rules, `e${i}.yml`), { id: `e${i}`, language, severity: e.severity, message, files, ignores, rule: e.value });
    languages.set(language, [...(languages.get(language) ?? []), ...files]);
  });
  for (const [language, files] of languages) {
    json(path.join(rules, `seen-${language}.yml`), { id: `seen-${language}`, language, severity: "hint", message: "seen", files, rule: { kind: ROOT[language] } });
    json(path.join(rules, `error-${language}.yml`), { id: `error-${language}`, language, severity: "hint", message: "error", files, rule: { kind: "ERROR" } });
  }
  put(path.join(dir, "sgconfig-drafts1.yml"), "ruleDirs:\n  - .drafts1\n");
};
const astScan = (dir) => parse(run("ast-grep", ["scan", "-c", "sgconfig-drafts1.yml", "--no-ignore", "hidden", "--json=compact"], dir, [0, 1]), "ast-grep");

// ---- golangci-lint: one linter and its setting.
const goConfig = (dir, e) => {
  let text = `version: "2"\nrun:\n  tests: true\nissues:\n  max-issues-per-linter: 0\n  max-same-issues: 0\nlinters:\n  default: none\n  enable:\n    - ${e.entry}\n`;
  const pad = (s, n) => s.split("\n").map((l) => " ".repeat(n) + l).join("\n");
  if (e.settings) {
    // forbidigo matches a setting that names a package only on types.
    const types = e.entry === "forbidigo" ? "      analyze-types: true\n      forbid:\n" : e.entry === "depguard" ? "      rules:\n" : "";
    text += `  settings:\n    ${e.entry}:\n${types}${pad(e.settings, types ? 8 : 6)}\n`;
  } else if (Object.keys(e.options ?? {}).length) text += `  settings:\n    ${e.entry}: ${JSON.stringify(e.options)}\n`;
  else if (e.entry === "forbidigo" || e.entry === "depguard") throw new Red(`${e.entry} with no setting`);
  put(path.join(dir, ".golangci-drafts1.yml"), text);
};
const goLint = (dir, env) => {
  const report = put(path.join(dir, ".golangci-drafts1.json"), "");
  run("golangci-lint", ["run", "-c", ".golangci-drafts1.yml", "--issues-exit-code=0", "--timeout=15m", `--output.json.path=${report}`, "./..."], dir, [0], env);
  const got = parse(readFileSync(report, "utf8"), "golangci-lint");
  if (!("Issues" in got)) throw new Red("golangci-lint: no result");
  const issues = got.Issues ?? [];
  if (issues.some((i) => i.FromLinter === "typecheck")) throw new Red("golangci-lint could not type-check the code");
  return issues;
};
// What the Go pairs import beyond the standard library, as the smallest stand-ins.
const goModule = (dir) => {
  put(path.join(dir, "go.mod"), "module example.com/ledger\n\ngo 1.27\n\nrequire github.com/rogpeppe/go-internal v0.0.0\n\nreplace github.com/rogpeppe/go-internal => ./.stubs/go-internal\n");
  put(path.join(dir, ".stubs/go-internal/go.mod"), "module github.com/rogpeppe/go-internal\n\ngo 1.27\n");
  put(path.join(dir, ".stubs/go-internal/testscript/testscript.go"), 'package testscript\n\nimport "testing"\n\ntype Params struct{ Dir string }\n\nfunc Run(*testing.T, Params) {}\n');
  put(path.join(dir, "internal/store/store.go"), "package store\n\ntype Store struct{}\n\nfunc New(string) *Store { return &Store{} }\n\nfunc (*Store) Put(string, string) error { return nil }\n");
};

// ---- ESLint: its Node API, one rule, the TypeScript parser, no type information.
const eslintRule = (e) => {
  const [rule] = e.entry.split(":");
  if (rule.includes("/")) throw new Red("eslint: a plugin's rule, which this runner does not load");
  const level = e.severity === "warning" ? "warn" : e.severity;
  const o = e.options;
  if (rule === "no-restricted-syntax") {
    known(e, "selector", "message");
    return [rule, [level, { selector: o.selector, message: o.message }]];
  }
  if (rule === "no-restricted-imports") {
    known(e, "paths", "patterns");
    return [rule, [level, { ...(o.paths && { paths: o.paths }), ...(o.patterns && { patterns: o.patterns }) }]];
  }
  known(e);
  return [rule, e.value === undefined ? level : [level, e.value]];
};
const lint = async (e, cwd, files) => {
  const require = createRequire(path.join(tools, "node_modules", "_"));
  const load = async (name) => import(pathToFileURL(require.resolve(name)).href);
  const { ESLint } = await load("eslint");
  const { default: tseslint } = await load("typescript-eslint");
  const [rule, setting] = eslintRule(e);
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: [{
      files: ["**/*.{ts,tsx,mts,cts,js,mjs,cjs,jsx}"],
      languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
      linterOptions: { reportUnusedDisableDirectives: "off" },
      rules: { [rule]: setting },
    }],
  });
  const results = await eslint.lintFiles(files);
  if (!results.length) throw new Red("eslint read no file");
  const messages = results.flatMap((r) => r.messages);
  return { hits: messages.filter((m) => m.ruleId === rule).length, unread: messages.filter((m) => m.fatal).length };
};

// ---- conftest, spectral, squawk, the SQL checker: each counts this entry's findings in the files given.
const conftest = (e, cwd, files, dir) => {
  known(e, "policy");
  const [namespace, rule] = e.entry.split(".");
  const policy = put(path.join(dir, "policy.rego"), e.options.policy);
  if (dry) return 0;
  const got = parse(run("conftest", ["test", "-p", policy, "--namespace", namespace, "-o", "json", ...files], cwd, [0, 1]), "conftest");
  const size = (r) => (r.successes ?? 0) + (r.failures?.length ?? 0) + (r.warnings?.length ?? 0);
  if (!got.length || got.some((r) => !size(r) || r.exceptions?.length)) throw new Red("conftest: a file with no result");
  const found = got.flatMap((r) => [...(r.failures ?? []), ...(r.warnings ?? [])]);
  if (found.some((f) => !f.metadata?.query)) throw new Red("conftest: a finding that names no rule, or an evaluation error");
  return found.filter((f) => f.metadata.query === `data.${namespace}.${rule}`).length;
};
const spectral = (e, cwd, files, dir) => {
  known(e);
  if (!e.value) throw new Red("spectral: the entry has no rule");
  const ruleset = json(path.join(dir, "ruleset.json"), { rules: { [e.entry]: { ...e.value, severity: e.severity === "warning" ? "warn" : e.severity } } });
  if (dry) return 0;
  const report = put(path.join(dir, "spectral.json"), "");
  run("spectral", ["lint", "-r", ruleset, "-f", "json", "-o", report, ...files], cwd, [0, 1]);
  const found = parse(readFileSync(report, "utf8"), "spectral");
  if (found.some((f) => f.code === "parser" || f.code === "unrecognized-format")) throw new Red("spectral could not read a file");
  return found.filter((f) => f.code === e.entry).length;
};
const squawk = (e, cwd, files) => {
  known(e);
  if (dry) return 0;
  const found = parse(run("squawk", ["--reporter", "json", ...files], cwd, [0, 1]), "squawk");
  if (!Array.isArray(found) || found.some((f) => !f.rule_name)) throw new Red("squawk: a report of another shape");
  if (found.some((f) => f.rule_name === "syntax-error")) throw new Red("squawk could not read a file");
  return found.filter((f) => f.rule_name === e.entry).length;
};
const sqlFiles = (e, cwd, files) => {
  if (dry) return 0;
  const script = path.join(here, "sql-files.mjs");
  const got = spawnSync(process.execPath, [script, `--${e.entry}`, ...files], { cwd, encoding: "utf8", maxBuffer: 1 << 29, timeout: 900_000 });
  const lines = (got.stdout ?? "").split("\n").filter(Boolean).length;
  // 0 with nothing printed, 1 with a line a finding; anything else is no result.
  if (got.error || !((got.status === 0 && !lines) || (got.status === 1 && lines))) throw new Red(`sql-files exit ${got.status ?? got.signal}`);
  return lines;
};
const BY_FILE = { conftest, spectral, squawk, "sql-files": sqlFiles };

const SCRIPT = /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/;
// Which of a project's files an entry reads: what a project would most likely name for it.
const FILES = {
  "agents.discovery.3": /(^|\/)\.claude\/settings\.json$/,
  "agents.guards.1": /(^|\/)\.claude\/settings\.json$/,
  "arch.structure.4": /(^|\/)package\.json$/,
  "go.concurrency.6": /^\.github\/workflows\/[^/]+\.ya?ml$/,
  "go.layout.4": /(^|\/)\.goreleaser\.ya?ml$/,
  "service.consumers.7": /(^|\/)template\.(json|ya?ml)$/,
  "service.contract.19": /(^|\/)(openapi|swagger)\.(json|ya?ml)$/,
  "service.contract.20": /(^|\/)(openapi|swagger)\.(json|ya?ml)$/,
  "supply.licences.3": /(^|\/)licence-exceptions\.json$/,
  "supply.release.9": /(^|\/)([^/]+\.)?Dockerfile$/,
  "postgres.migrations.3": /(^|\/)migrations\/.*\.sql$/,
  "postgres.migrations.4": /(^|\/)migrations\/.*\.sql$/,
  "store.schemas.3": /(^|\/)schema[^/]*\.sql$/,
};
// ---- the pairs.
const slug = (e) => `${e.rule}-${e.tool}-${e.entry.replace(/[^\w.-]/g, "_")}-${e.pair}`;
const side = async (e, name) => {
  const dir = path.join(work, "pairs", slug(e), name);
  const given = Object.keys(e[name]);
  for (const [at, text] of Object.entries(e[name])) put(path.join(dir, at), text);
  if (e.tool === "ast-grep") {
    astConfig(dir, [e]);
    if (dry) return 0;
    const found = astScan(dir).filter((m) => given.includes(path.normalize(m.file)));
    if (!found.some((m) => m.ruleId.startsWith("seen-"))) throw new Red("ast-grep read no file of this side");
    if (found.some((m) => m.ruleId.startsWith("error-"))) throw new Red("ast-grep: the file has a parse error");
    return found.filter((m) => m.ruleId === "e0").length;
  }
  if (e.tool === "golangci-lint") {
    // A side that brings its own go.mod is its own project.
    if (!given.includes("go.mod")) goModule(dir);
    goConfig(dir, e);
    if (dry) return 0;
    const issues = goLint(dir, { GOPROXY: "off", GOFLAGS: "-mod=mod", GOWORK: "off" });
    return issues.filter((i) => i.FromLinter === e.entry && given.includes(path.normalize(i.Pos.Filename))).length;
  }
  if (e.tool === "eslint") {
    if (dry) {
      eslintRule(e);
      return 0;
    }
    const { hits, unread } = await lint(e, dir, given.filter((f) => SCRIPT.test(f)));
    if (unread) throw new Red("eslint could not parse the file");
    return hits;
  }
  if (!BY_FILE[e.tool]) throw new Red(`no way here to run ${e.tool}`);
  // A folder side holds more than the entry reads: the files the entry is run over in a project.
  const read = given.length === 1 ? given : given.filter((f) => FILES[e.rule]?.test(f));
  if (!read.length) throw new Red("no file of this side is one the entry reads");
  return BY_FILE[e.tool](e, dir, read, path.join(work, "config", slug(e), name));
};

let red = 0;
console.log(`== pairs: ${entries.length} entries`);
for (const e of entries) {
  const name = `${e.rule}\t${e.tool}\t${e.entry}\tpair ${e.pair}`;
  try {
    const bad = await side(e, "bad");
    const good = await side(e, "good");
    if (dry) console.log(`dry\t${name}`);
    else {
      const green = bad > 0 && good === 0;
      if (!green) red += 1;
      console.log(`${green ? "green" : "RED"}\t${name}\tbad ${bad}\tgood ${good}`);
    }
  } catch (error) {
    red += 1;
    // Another error's message may quote a file: only its kind is printed.
    console.log(`RED\t${name}\t${error instanceof Red ? error.message : `not run (${error.name}${error.code ? ` ${error.code}` : ""})`}`);
  }
}
if (dry) {
  console.log(`dry run: ${red} red`);
  process.exit(red ? 1 : 0);
}

// ---- the projects, all public, and a small web app written here.
const owner = process.env.GITHUB_REPOSITORY_OWNER;
if (!owner) throw new Error("GITHUB_REPOSITORY_OWNER is not set");
const projects = [];
const notJudged = [];
for (const name of PROJECTS) {
  const dir = path.join(work, "projects", name);
  try {
    execFileSync("git", ["clone", "-q", "--depth", "1", `https://github.com/${owner}/${name}`, dir], { stdio: "ignore" });
    console.log(`${name} at ${execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim()}`);
    projects.push({ name, dir });
  } catch {
    notJudged.push(`${name}: the clone failed`);
  }
}
const app = path.join(work, "projects", "web-app");
put(path.join(app, "package.json"), '{"name":"widget-board","version":"0.0.0","private":true,"type":"module"}\n');
put(path.join(app, "tsconfig.json"), '{"compilerOptions":{"strict":true,"noEmit":true,"module":"nodenext","target":"es2023","lib":["es2023","dom"]},"include":["src"]}\n');
put(path.join(app, "src/total.ts"), "export function total(values: readonly number[]): number {\n  let sum = 0;\n  for (const value of values) {\n    sum += value;\n  }\n  return sum;\n}\n");
put(path.join(app, "src/main.ts"), 'import { total } from "./total.js";\n\ndocument.title = String(total([1, 2]));\n');
execFileSync("git", ["-C", app, "init", "-q"]);
execFileSync("git", ["-C", app, "add", "-A"]);
projects.push({ name: "web-app", dir: app });

const ours = (f) => !/(^|\/)(testdata|vendor|node_modules)\//.test(f);
// For rules about secrets or holes the log says no project: one sum a rule.
const SUMMED = /^(supply\.|daemon\.|postgres\.queries\.|agents\.guards\.)/;
const sums = new Map();
const summed = (e) => SUMMED.test(e.rule) || [e.tool, e.entry].some((n) => ["zizmor", "gitleaks", "gosec"].includes(n));
const count = (e, project, n) => {
  if (!summed(e)) console.log(`${e.rule}\t${e.tool}\t${e.entry}\t${project}\t${n}`);
  else if (typeof n === "number") sums.set(e.rule, (typeof sums.get(e.rule) === "number" ? sums.get(e.rule) : 0) + n);
  else if (!sums.has(e.rule)) sums.set(e.rule, "no file");
};
const judged = async (what, fn) => {
  try {
    await fn();
  } catch (error) {
    notJudged.push(`${what}: ${error instanceof Red ? error.message : `not run (${error.name})`}`);
  }
};

// Over the projects an entry runs once, however many pairs prove it.
const once = [...new Map(entries.map((e) => [JSON.stringify([e.rule, e.tool, e.entry, e.severity, e.value, e.options, e.settings]), e])).values()];
console.log("\n== projects: rule, tool, entry, project, count");
for (const { name, dir } of projects) {
  const files = execFileSync("git", ["-C", dir, "ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean).filter(ours);
  const of = (tool) => once.filter((e) => e.tool === tool);
  if (of("ast-grep").length) {
    await judged(`ast-grep on ${name}`, () => {
      astConfig(dir, of("ast-grep"));
      // The runner's own rule files are not the project's.
      const found = astScan(dir).filter((m) => ours(m.file) && !/^(\.drafts1\/|sgconfig-drafts1\.yml$)/.test(m.file));
      if (!found.some((m) => m.ruleId.startsWith("seen-"))) throw new Red("ast-grep read no file");
      of("ast-grep").forEach((e, i) => count(e, name, found.filter((m) => m.ruleId === `e${i}`).length));
      const errors = found.filter((m) => m.ruleId.startsWith("error-")).length;
      if (errors) notJudged.push(`ast-grep on ${name}: ${errors} parse errors`);
      const unparsed = new Map();
      for (const m of found.filter((x) => x.ruleId.startsWith("error-"))) unparsed.set(m.file, (unparsed.get(m.file) ?? 0) + 1);
      for (const [file, n] of unparsed) console.log(`parse errors\t${name}\t${file}\t${n}`);
    });
  }
  const mods = files.filter((f) => path.basename(f) === "go.mod").map((f) => path.dirname(f));
  const holds = (m, f) => m === "." || f.startsWith(`${m}/`);
  const depth = (m) => (m === "." ? 0 : m.split("/").length);
  const home = (f) => mods.filter((m) => holds(m, f)).sort((a, b) => depth(b) - depth(a))[0];
  const modules = mods.filter((m) => !/(^|\/)testdata(\/|$)/.test(m) && files.some((f) => {
    const rel = m === "." ? f : f.slice(m.length + 1);
    return f.endsWith(".go") && home(f) === m && !/(^|\/)([._]|testdata\/|vendor\/)/.test(rel);
  }));
  if (of("golangci-lint").length) for (const m of mods.filter((x) => !modules.includes(x))) console.log(`${name}: module ${m} passed over, no Go file of its own`);
  for (const e of of("golangci-lint")) {
    if (!modules.length) count(e, name, "no Go module with a file");
    else {
      await judged(`golangci-lint ${e.entry} on ${name}`, () => {
        let n = 0;
        for (const mod of modules) {
          goConfig(path.join(dir, mod), e);
          n += goLint(path.join(dir, mod)).filter((i) => i.FromLinter === e.entry).length;
        }
        count(e, name, n);
      });
    }
  }
  const scripts = files.filter((f) => SCRIPT.test(f));
  for (const e of of("eslint")) {
    if (!scripts.length) count(e, name, "no file");
    else {
      await judged(`eslint ${e.rule} on ${name}`, async () => {
        // Named one by one, with the glob characters of a route's file name escaped.
        const { hits, unread } = await lint(e, dir, scripts.map((f) => f.replace(/[*?[\]{}()!]/g, "\\$&")));
        count(e, name, hits);
        if (unread) notJudged.push(`eslint ${e.rule} on ${name}: ${unread} files it could not parse`);
      });
    }
  }
  for (const e of once.filter((x) => BY_FILE[x.tool])) {
    const pattern = FILES[e.rule];
    if (!pattern) {
      notJudged.push(`${e.rule}: the runner names no files for it`);
      continue;
    }
    const mine = files.filter((f) => pattern.test(f));
    if (!mine.length) count(e, name, "no file");
    else await judged(`${e.tool} ${e.entry} on ${name}`, () => count(e, name, BY_FILE[e.tool](e, dir, mine, path.join(work, "config", slug(e), name))));
  }
}
for (const [rule, sum] of sums) console.log(`${rule}\t${sum}`);
console.log(`\n== red pairs: ${red}; not judged over the projects: ${notJudged.length}`);
for (const line of notJudged) console.log(line);
process.exit(red || notJudged.length ? 1 : 0);
