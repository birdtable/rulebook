// Counts what each listed rule's rows report on our public projects at fixed commits. The rows are in
// trial-rows.jsonl beside this file, and each tool's configuration is built from them. The log gets, for each
// rule: the files its check reads, the number of distinct lines reported, and each place (project, file, line,
// column). A held rule (one whose finding would tell of a hole) gets its number only. No finding's message and no
// source line is printed. Where a tool fails, the first line of its own error is printed, up to 300 characters,
// except for a held rule, whose exit status alone is printed. "incomplete" on a rule's line says that part of its
// reading failed, so that its number is not the whole.
//
//   node trial-list.mjs <work> <tools>
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";

const [work, tools] = process.argv.slice(2).map((p) => path.resolve(p));
const here = import.meta.dirname;
const rules = readFileSync(path.join(here, "trial-rows.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const RUNNABLE = new Set(["ast-grep", "golangci-lint", "eslint", "stylelint", "html-validate", "shellcheck"]);
// A linter's setting is no finding.
const counted = (b) => RUNNABLE.has(b.tool) && !(b.tool === "golangci-lint" && b.entry.includes("."));
const HELD_TOOLS = new Set(["zizmor", "gitleaks", "gosec"]);
const held = (r) => /^(supply|daemon|agents|aws|lambda|sst|service|postgres|dynamodb)\./.test(r.id) || r.id === "web.speed.4" ||
  r.bindings.some((b) => HELD_TOOLS.has(b.tool) || HELD_TOOLS.has(b.entry));
const found = new Map(rules.map((r) => [r.id, new Set()]));
const notRun = [];
const incomplete = new Set();
const miss = (ids, text) => { notRun.push(text); for (const id of ids) incomplete.add(id); };
const add = (id, project, file, line, column, tool) => found.get(id)?.add(`${project} ${file}:${line}\t${column}\t${tool}`);
const run = (cmd, args, cwd, ok) => {
  const got = spawnSync(cmd, args, { env: { ...process.env, GOWORK: "off" }, cwd, encoding: "utf8", maxBuffer: 1 << 29, timeout: 900_000 });
  if (got.error || got.signal || !ok.includes(got.status)) {
    const line = `${got.stderr}\n${got.stdout}`.split("\n").map((l) => l.trim()).find((l) => /level=error|Error|ERR_/.test(l)) ?? "";
    const status = `exit ${got.status ?? got.signal ?? got.error.code}`;
    throw Object.assign(new Error(`${status} ${line.replaceAll(cwd, ".").slice(0, 300)}`), { status });
  }
  return got.stdout;
};
// The rules are those the run reads; a failure of it leaves each of them incomplete.
const judged = (what, ruled, fn) => {
  try { fn(); } catch (e) {
    const why = e instanceof SyntaxError ? "report did not parse" : ruled.some(held) ? e.status ?? "failed" : e.message;
    miss(ruled.map((r) => r.id), `${what}: ${why}`);
  }
};
const ours = (f) => !/(^|\/)(testdata|vendor|node_modules|fixtures?|_pnpm|pairs|dist)\//.test(f);

mkdirSync(work, { recursive: true });
const AT = {
  "gragas": "1702be38df3ed3aec5441992c06e8abef7b94af5",
  "gragas-plugins": "ee0f926cff494241ae1eb6f95c3696829f96d4e7",
  "gragas-plugin-sdk": "c1778425fafd32dcf7f787814a20ab974918ef2f",
  "hatch": "4ca9a5d0b609873019d94a2e24c6b69bf462b1d7",
  "ci": "d5c6ccc603b739556fefca039b965d132c12b46f",
  "go-console": "99e6d92a0afd628a9d9e0724774feec68c2d8a1b",
  "go-files": "0a3fdac078f71a9d94eb9ea15d6f00e4e06c39f8",
  "go-gitrun": "5df1d5f5746856db22aceb7d5ebf2812e493bee2",
  "go-proc": "e7d4a4bc795c41fa780a07b94b4f6eb7905892a4",
  "go-sql": "f2fc7323f2012a4b2fc687af553a921e3690aa1b",
  "go-testkit": "389830a08dda5cf0839f71e7725e073a91e4357a",
  "go-shell": "1235d3df74fd0443d6ec712a47aa811306a3abe7",
  "go-socket": "29ca864cc61e164bca88226bcaf80da8985caacd",
  "go-run": "b38574751d15641545f8bd7c98e20a569e9e9eb8",
};
const projects = [];
// TRIAL_LOCAL names one folder to read in place of the public projects: how this script is tried on examples.
const local = process.env.TRIAL_LOCAL;
for (const [name, sha] of local ? [["local", ""]] : Object.entries(AT)) {
  const dir = local ? path.resolve(local) : path.join(work, name);
  if (!local) {
    execFileSync("git", ["init", "-q", dir]);
    execFileSync("git", ["-C", dir, "fetch", "-q", "--depth", "1", `https://github.com/birdtable/${name}`, sha]);
    execFileSync("git", ["-C", dir, "checkout", "-q", "--detach", "FETCH_HEAD"]);
    console.log(`project ${name} at ${sha}`);
  }
  // A local folder need not be a repository: every file in it is read.
  const files = local
    ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name))).filter((f) => !f.split(path.sep).includes(".git"))
    : execFileSync("git", ["-C", dir, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter((f) => f && existsSync(path.join(dir, f)));
  projects.push({ name, dir, files });
}

// Where a rule of one technology applies at all: the project names that technology.
const needs = {
  aws: /@aws-sdk\/|aws-lambda|aws-sdk-go/, lambda: /@aws-sdk\/|aws-lambda|aws-sdk-go/, sst: /"sst"/,
  dynamodb: /dynamodb/i, postgres: /jackc\/pgx|lib\/pq|"pg"|"postgres"/, react: /"react"/, web: /"react"|"astro"|"@playwright\/test"/,
};
for (const p of projects) {
  const text = p.files.filter((f) => ours(f) && /(^|\/)(go\.mod|package\.json)$/.test(f)).map((f) => readFileSync(path.join(p.dir, f), "utf8")).join("\n");
  p.has = new Set(Object.keys(needs).filter((k) => needs[k].test(text)));
}

// The files a row's check reads.
const BY_LANGUAGE = {
  typescript: /\.(ts|mts|cts)$/, tsx: /\.tsx$/, javascript: /\.(js|mjs|cjs|jsx)$/, go: /\.go$/, yaml: /\.ya?ml$/, json: /\.json$/,
};
const BY_TOOL = { "golangci-lint": /\.go$/, eslint: /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/, stylelint: /\.css$/, "html-validate": /\.html$/ };
// A shell script is named so or says so in its first line.
const shell = (file, dir) => /\.(sh|bash)$/.test(file) || (!path.basename(file).includes(".") && /^#!.*\b(ba)?sh\b/.test(readFileSync(path.join(dir, file), "utf8").split("\n", 1)[0]));
// A row that reads a place no project names is read over the usual folders of that place.
const PLACES = { views: ["**/views/**", "**/pages/**", "**/components/**"] };
const globsOf = (b) => b.options?.files ?? (b.fills?.["/files"] ? PLACES[b.fills["/files"]] : null);
const ignoresOf = (b) => (b.options?.ignores ?? []).filter(Boolean);
const reads = (b, file, dir) => {
  if (!ours(file)) return false;
  if (b.tool === "shellcheck") return shell(file, dir);
  if (b.tool !== "ast-grep") return BY_TOOL[b.tool].test(file);
  const kind = BY_LANGUAGE[b.options.language];
  const globs = globsOf(b);
  // matchesGlob keeps ** out of dot folders, which the tools read: the path is tried without the dots too.
  const matches = (g) => path.matchesGlob(file, g) || path.matchesGlob(file.replace(/(^|\/)\./g, "$1"), g);
  return (!kind || kind.test(file)) && (!globs || globs.some(matches)) && !ignoresOf(b).some(matches);
};
const readBy = (rule) => projects.map((p) => {
  const tech = rule.id.split(".")[0];
  if (needs[tech] && !p.has.has(tech)) return [p.name, 0];
  return [p.name, p.files.filter((f) => rule.bindings.filter(counted).some((b) => reads(b, f, p.dir))).length];
}).filter(([, n]) => n);

const of = (tool) => rules.flatMap((r) => r.bindings.filter((b) => b.tool === tool && counted(b)).map((b) => ({ rule: r, b })));
const scratch = path.join(work, "configs");
mkdirSync(scratch, { recursive: true });
const report = path.join(scratch, "report.json");

// ast-grep: one rule file per rule, so a row that does not parse takes only its own rule with it.
for (const rule of rules) {
  const rows = rule.bindings.filter((b) => b.tool === "ast-grep");
  if (!rows.length) continue;
  const inline = rows.map((b, n) => JSON.stringify({
    id: `row-${n}`, language: b.options.language, rule: b.value, message: "x", severity: "error",
    ...(globsOf(b) && { files: globsOf(b) }), ...(ignoresOf(b).length && { ignores: ignoresOf(b) }),
    ...(b.options.constraints && { constraints: b.options.constraints }), ...(b.options.utils && { utils: b.options.utils }),
  })).join("\n---\n");
  for (const p of projects) {
    judged(`ast-grep, ${rule.id} on ${p.name}`, [rule], () => {
      const out = run(path.join(tools, "ast-grep"), ["scan", "--inline-rules", inline, "--no-ignore", "hidden", "--json=compact", "."], p.dir, [0, 1]);
      for (const m of JSON.parse(out)) if (ours(m.file)) add(rule.id, p.name, m.file, m.range.start.line + 1, m.range.start.column + 1, `ast-grep row ${m.ruleId.slice(4)}`);
    });
  }
}

const golangci = readFileSync(path.join(here, "trial-golangci.json"), "utf8");
const linted = of("golangci-lint");
for (const p of linted.length ? projects : []) {
  for (const mod of p.files.filter((f) => ours(f) && path.basename(f) === "go.mod")) {
    const under = path.dirname(mod) === "." ? "" : `${path.dirname(mod)}/`;
    if (!p.files.some((f) => ours(f) && f.endsWith(".go") && f.startsWith(under))) continue;
    judged(`golangci-lint on ${p.name}/${path.dirname(mod)}`, linted.map((l) => l.rule), () => {
      const cwd = path.join(p.dir, path.dirname(mod));
      const config = path.join(cwd, ".golangci-trial.json");
      writeFileSync(config, golangci);
      writeFileSync(report, "");
      run(path.join(tools, "golangci-lint"), ["run", "-c", ".golangci-trial.json", "--issues-exit-code=0", "--max-issues-per-linter=0", "--max-same-issues=0", "--uniq-by-line=false", "--timeout=15m", `--output.json.path=${report}`, "./..."], cwd, [0]);
      rmSync(config);
      const got = JSON.parse(readFileSync(report, "utf8"));
      for (const i of got.Issues ?? []) {
        // golangci-lint gives the path from the module or from the root that holds the copied config.
        const inModule = path.join(path.dirname(mod), i.Pos.Filename);
        const file = existsSync(path.join(p.dir, inModule)) ? inModule : i.Pos.Filename;
        if (i.FromLinter === "typecheck") { miss(linted.map((l) => l.rule.id), `golangci-lint on ${p.name}: ${file} did not type-check`); continue; }
        const source = i.FromLinter === "forbidigo" ? readFileSync(path.join(p.dir, file), "utf8").split("\n")[i.Pos.Line - 1] : "";
        for (const { rule, b } of linted) {
          if (b.entry !== i.FromLinter) continue;
          // A linter several rules share names the rule in its message.
          const mine = b.entry === "sloglint" || (b.entry === "depguard" && new RegExp(`${rule.id.replaceAll(".", "\\.")}(?![0-9])`).test(i.Text))
            || (rule.id === "go.libraries.24" && /\bsyscall\.Umask\b/.test(source));
          if (mine) add(rule.id, p.name, file, i.Pos.Line, i.Pos.Column, `golangci-lint ${b.entry}`);
        }
      }
    });
  }
}

// eslint: one run per row, with that row alone.
for (const [n, { rule, b }] of of("eslint").entries()) {
  const name = b.entry.split(":")[0];
  const config = path.join(tools, `eslint-${n}.config.mjs`);
  writeFileSync(config, `import tseslint from "typescript-eslint";
import storybook from "eslint-plugin-storybook";
export default [
  { ignores: ["**/dist/**", "**/coverage/**", "**/.cache/**", "**/*.gen.ts", "**/testdata/**", "**/fixture/**", "**/_pnpm/**"] },
  { files: ["**/*.{ts,tsx,mts,cts,js,mjs,cjs,jsx}"], languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { storybook, "@typescript-eslint": tseslint.plugin }, linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: { ${JSON.stringify(name)}: ${JSON.stringify(b.options ? ["error", b.options] : "error")} } },
];
`);
  for (const p of projects) {
    if (!p.files.some((f) => reads(b, f, p.dir))) continue;
    judged(`eslint, ${rule.id} on ${p.name}`, [rule], () => {
      const out = run(process.execPath, [path.join(tools, "node_modules/eslint/bin/eslint.js"), "-c", config, "--no-warn-ignored", "--format", "json", "."], p.dir, [0, 1]);
      for (const f of JSON.parse(out)) {
        const file = path.relative(p.dir, f.filePath);
        for (const m of f.messages) {
          if (m.fatal) miss([rule.id], `eslint, ${rule.id} on ${p.name}: could not parse ${file}`);
          else if (m.ruleId === name && ours(file)) add(rule.id, p.name, file, m.line, m.column, `eslint ${b.entry}`);
        }
      }
    });
  }
}

// stylelint and html-validate: the listed entries of each rule, alone.
for (const rule of rules) {
  for (const tool of ["stylelint", "html-validate"]) {
    const rows = rule.bindings.filter((b) => b.tool === tool);
    if (!rows.length) continue;
    const config = path.join(scratch, `${tool}.json`);
    writeFileSync(config, JSON.stringify(tool === "stylelint"
      ? { rules: Object.fromEntries(rows.map((b) => [b.entry, b.value ?? true])) }
      : { root: true, rules: Object.fromEntries(rows.map((b) => [b.entry, "error"])) }));
    for (const p of projects) {
      const files = p.files.filter((f) => reads(rows[0], f, p.dir));
      if (!files.length) continue;
      judged(`${tool}, ${rule.id} on ${p.name}`, [rule], () => {
        const bin = path.join(tools, "node_modules/.bin", tool);
        if (tool === "stylelint") {
          writeFileSync(report, "");
          run(bin, ["--config", config, "--formatter", "json", "--output-file", report, ...files], p.dir, [0, 2]);
          for (const f of JSON.parse(readFileSync(report, "utf8"))) {
            const file = path.relative(p.dir, path.resolve(p.dir, f.source));
            for (const m of f.warnings) {
              if (m.text.startsWith("Unknown rule")) miss([rule.id], `stylelint, ${rule.id}: this version does not know ${m.rule}`);
              else if (rows.some((b) => b.entry === m.rule)) add(rule.id, p.name, file, m.line, m.column, `stylelint ${m.rule}`);
              else miss([rule.id], `stylelint, ${rule.id} on ${p.name}: ${file} did not parse`);
            }
            if (f.invalidOptionWarnings.length) miss([rule.id], `stylelint, ${rule.id}: an option was refused`);
          }
        } else {
          for (const f of JSON.parse(run(bin, ["--config", config, "--formatter", "json", ...files], p.dir, [0, 1]))) {
            const file = path.relative(p.dir, path.resolve(p.dir, f.filePath));
            for (const m of f.messages) {
              if (rows.some((b) => b.entry === m.ruleId)) add(rule.id, p.name, file, m.line, m.column, `html-validate ${m.ruleId}`);
              else miss([rule.id], `html-validate, ${rule.id} on ${p.name}: ${file} did not parse`);
            }
          }
        }
      });
    }
  }
}

if (of("shellcheck").length) console.log(`shellcheck ${/version: (\S+)/.exec(run("shellcheck", ["--version"], work, [0]))?.[1]}`);
for (const { rule, b } of of("shellcheck")) {
  for (const p of projects) {
    const files = p.files.filter((f) => reads(b, f, p.dir));
    if (!files.length) continue;
    judged(`shellcheck, ${rule.id} on ${p.name}`, [rule], () => {
      for (const c of JSON.parse(run("shellcheck", ["-f", "json", "-i", b.entry, ...files], p.dir, [0, 1]))) {
        if (`SC${c.code}` === b.entry) add(rule.id, p.name, c.file, c.line, c.column, `shellcheck ${b.entry}`);
      }
    });
  }
}

console.log(`\n== ${rules.length} rules`);
for (const r of rules.toSorted((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))) {
  const run_ = r.bindings.filter(counted);
  const not = [...new Set(r.bindings.filter((b) => !counted(b)).map((b) => `${b.tool}:${b.entry}`))];
  const where = readBy(r);
  const hits = [...found.get(r.id)];
  const lines = new Set(hits.map((h) => h.split("\t")[0]));
  const word = !run_.length ? "not run" : !where.length && !lines.size ? "not met" : `findings=${lines.size}`;
  console.log(`RULE ${r.id}\t${r.strength}\t${word}\tfiles=${where.reduce((s, [, n]) => s + n, 0)}\t${where.map(([p, n]) => `${p}:${n}`).join(" ") || "-"}${incomplete.has(r.id) ? "\tincomplete" : ""}${r.id === "go.libraries.24" ? "\tsyscall.Umask alone" : ""}${not.length ? `\tnot run: ${not.join(" ")}` : ""}`);
  // Places of a held rule are printed only over a folder of one's own, never in the run.
  if (local || !held(r)) for (const h of hits.toSorted()) console.log(`    ${h}`);
}
console.log(`\n== not run or not read: ${notRun.length}`);
for (const l of notRun) console.log(l);
