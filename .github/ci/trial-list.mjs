// Runs every rule on trial of a release over our public projects, with that release's preset files. For each
// rule the log gets: the files it applies to, and its findings. A place (project, file, line) is printed only for
// a rule that says nothing about a secret or a hole. No tool's message or source line is printed or kept.
//
//   node trial-list.mjs <checkout of the release> <work> <tools>
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, cpSync, existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [book, work, tools] = process.argv.slice(2).map((p) => path.resolve(p));
const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
const rules = git(book, "ls-files", "-z").split("\0")
  .filter((f) => /^(base|cloud|data|framework|lang|program)\/(.*\/)?rules\/[^/]+\.jsonl$/.test(f))
  .flatMap((f) => readFileSync(path.join(book, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
const trial = rules.filter((r) => r.status === "trial");
const byId = new Map(rules.map((r) => [r.id, r]));
const binds = (r) => r.bindings ?? [];
const SECRET_TOOLS = new Set(["zizmor", "gitleaks", "gosec"]);
const secret = (id) => /^(supply|daemon|agents|aws|lambda|sst|service|postgres|dynamodb)\./.test(id) ||
  binds(byId.get(id)).some((b) => SECRET_TOOLS.has(b.tool) || SECRET_TOOLS.has(b.entry));
const owners = (tool, entry) => rules.filter((r) => ["active", "trial"].includes(r.status) && binds(r).some((b) => b.tool === tool && b.entry.split(":")[0] === entry));

const found = new Map(); // rule -> ["project file:line"]
const shared = new Map(); // "linter check" -> {owners, hits}
const notRun = [];
const add = (id, hit) => { if (!found.has(id)) found.set(id, []); found.get(id).push(hit); };
// A message of the preset names its rule; else the entry's one owner is the rule; else the finding is listed by check.
const claim = (tool, entry, hit, message = "") => {
  const all = owners(tool, entry);
  const named = all.filter((r) => message.includes(r.id));
  const mine = named.length ? named : all;
  if (mine.length === 1) { if (mine[0].status === "trial") add(mine[0].id, hit); return; }
  if (!mine.some((r) => r.status === "trial")) return;
  const check = /^([A-Z]{1,4}\d{3,4}|[a-z][a-z0-9-]*):/.exec(message)?.[1] ?? "-";
  const key = `${tool} ${entry} ${check}`;
  if (!shared.has(key)) shared.set(key, { ids: mine.filter((r) => r.status === "trial").map((r) => r.id), hits: [] });
  shared.get(key).hits.push(hit);
};
const run = (cmd, args, cwd, ok) => {
  const got = spawnSync(cmd, args, { env: { ...process.env, GOWORK: "off" }, cwd, encoding: "utf8", maxBuffer: 1 << 29, timeout: 900_000 });
  if (got.error || got.signal || !ok.includes(got.status)) {
    const line = `${got.stderr}\n${got.stdout}`.split("\n").map((l) => l.trim()).find((l) => /level=error|Error|ERR_/.test(l)) ?? "";
    throw new Error(`exit ${got.status ?? got.signal ?? got.error.code} ${line.replaceAll(cwd, ".").slice(0, 300)}`);
  }
  return got.stdout;
};
const judged = (what, fn) => {
  try { fn(); console.log(`ran ${what}`); } catch (e) { notRun.push(`${what}: ${e instanceof SyntaxError ? "report did not parse" : e.message}`); }
};
const ours = (f) => !/(^|\/)(testdata|vendor|node_modules|fixtures?|_pnpm|pairs|dist)\//.test(f);

mkdirSync(work, { recursive: true });
const projects = [];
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
for (const [name, sha] of Object.entries(AT)) {
  const dir = path.join(work, name);
  execFileSync("git", ["init", "-q", dir]);
  git(dir, "fetch", "-q", "--depth", "1", `https://github.com/birdtable/${name}`, sha);
  git(dir, "checkout", "-q", "--detach", "FETCH_HEAD");
  console.log(`project ${name} at ${git(dir, "rev-parse", "HEAD").trim()}`);
  projects.push({ name, dir, files: git(dir, "ls-files", "-z").split("\0").filter((f) => f && existsSync(path.join(dir, f))) });
}

// Where a rule of one technology applies at all: the project names that technology.
const manifests = (p) => p.files.filter((f) => ours(f) && /(^|\/)(go\.mod|package\.json)$/.test(f)).map((f) => readFileSync(path.join(p.dir, f), "utf8")).join("\n");
const needs = {
  aws: /@aws-sdk\/|aws-lambda|aws-sdk-go/, lambda: /@aws-sdk\/|aws-lambda|aws-sdk-go/, sst: /"sst"/,
  dynamodb: /dynamodb/i, postgres: /jackc\/pgx|lib\/pq|"pg"|"postgres"/, react: /"react"/, web: /"react"|"astro"|"@playwright\/test"/,
};
for (const p of projects) {
  const text = manifests(p);
  p.has = new Set(Object.keys(needs).filter((k) => needs[k].test(text)));
  console.log(`project ${p.name} names: ${[...p.has].join(" ") || "none of " + Object.keys(needs).join(" ")}`);
}
const applies = (rule) => projects.map((p) => {
  const tech = rule.id.split(".")[0];
  if (needs[tech] && !p.has.has(tech)) return [p.name, 0];
  const globs = (rule.files ?? []).filter((g) => g !== "repository");
  return [p.name, p.files.filter((f) => ours(f) && globs.some((g) => path.matchesGlob(f, g))).length];
}).filter(([, n]) => n);

copyFileSync(path.join(book, "presets/eslint/eslint.config.mjs"), path.join(tools, "preset.mjs"));
writeFileSync(path.join(tools, "eslint.config.mjs"), `import rulebook from "./preset.mjs";
import tseslint from "typescript-eslint";
export default [
  { ignores: ["**/dist/**", "**/coverage/**", "**/.cache/**", "**/*.gen.ts", "**/testdata/**", "**/fixture/**", "**/_pnpm/**"] },
  ...rulebook,
  { files: ["**/*.{ts,tsx,mts,cts}"], languageOptions: { parserOptions: { projectService: { allowDefaultProject: ["*.config.ts"] }, tsconfigRootDir: process.cwd() } } },
  { files: ["**/*.{js,mjs,cjs,jsx}"], ...tseslint.configs.disableTypeChecked },
  { files: ["**/*.{js,mjs,cjs,jsx}", "**/*.test.*", "**/*.spec.*"], rules: { "@eslint-react/no-leaked-conditional-rendering": "off" } },
];
`);

for (const p of projects) {
  const { name, dir, files } = p;
  const at = (file, line) => `${name} ${file}:${line}`;
  judged(`ast-grep on ${name}`, () => {
    mkdirSync(path.join(dir, ".trial"), { recursive: true });
    cpSync(path.join(book, "presets/ast-grep/rules.yml"), path.join(dir, ".trial/rules.yml"));
    writeFileSync(path.join(dir, "sgconfig-trial.yml"), "ruleDirs:\n  - .trial\n");
    const out = run(path.join(tools, "ast-grep"), ["scan", "-c", "sgconfig-trial.yml", "--no-ignore", "hidden", "--json=compact"], dir, [0, 1]);
    for (const m of JSON.parse(out)) if (ours(m.file)) claim("ast-grep", m.ruleId, at(m.file, m.range.start.line + 1));
  });
  for (const mod of files.filter((f) => ours(f) && path.basename(f) === "go.mod")) {
    const under = path.dirname(mod) === "." ? "" : `${path.dirname(mod)}/`;
    if (!files.some((f) => ours(f) && f.endsWith(".go") && f.startsWith(under))) continue;
    judged(`golangci-lint on ${name}/${path.dirname(mod)}`, () => {
      const cwd = path.join(dir, path.dirname(mod));
      copyFileSync(path.join(book, "presets/golangci-lint/.golangci.yml"), path.join(cwd, ".golangci-trial.yml"));
      const report = path.join(work, "golangci.json");
      writeFileSync(report, "");
      run(path.join(tools, "golangci-lint"), ["run", "-c", ".golangci-trial.yml", "--issues-exit-code=0", "--max-issues-per-linter=0", "--max-same-issues=0", "--timeout=15m", `--output.json.path=${report}`, "./..."], cwd, [0]);
      for (const i of JSON.parse(readFileSync(report, "utf8")).Issues ?? []) {
        // golangci-lint gives the path from the module or from the root that holds the copied config.
        const inModule = path.join(path.dirname(mod), i.Pos.Filename);
        const file = existsSync(path.join(dir, inModule)) ? inModule : i.Pos.Filename;
        claim("golangci-lint", i.FromLinter, at(file, i.Pos.Line), i.Text);
        // errcheck is shared: an unchecked type assertion is the trial rule go.errors.3.
        const source = i.FromLinter === "errcheck" ? readFileSync(path.join(dir, file), "utf8").split("\n")[i.Pos.Line - 1] : "";
        if (/\.\([*\[\]A-Za-z_][^()]*\)/.test(source) && !/\.\(type\)/.test(source)) add("go.errors.3", "assertion " + at(file, i.Pos.Line));
      }
    });
  }
  if (files.some((f) => ours(f) && /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/.test(f))) {
    for (const lock of files.filter((f) => ours(f) && /(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/.test(f) && !f.startsWith("tools/"))) {
      judged(`install on ${name}/${path.dirname(lock)}`, () => {
        const cwd = path.join(dir, path.dirname(lock));
        if (lock.endsWith("pnpm-lock.yaml")) run("corepack", ["pnpm", "install", "--frozen-lockfile", "--ignore-scripts", "--config.engine-strict=false"], cwd, [0]);
        else run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], cwd, [0]);
      });
    }
    judged(`eslint on ${name}`, () => {
      const out = run(process.execPath, ["--max-old-space-size=8192", path.join(tools, "node_modules/eslint/bin/eslint.js"), "-c", path.join(tools, "eslint.config.mjs"), "--no-warn-ignored", "--format", "json", "."], dir, [0, 1]);
      for (const f of JSON.parse(out)) {
        for (const m of f.messages) {
          if (m.fatal) notRun.push(`eslint on ${name}: could not parse ${path.relative(dir, f.filePath)}`);
          else if (m.ruleId) claim("eslint", m.ruleId, `${at(path.relative(dir, f.filePath), m.line)} ${m.ruleId}`, m.message);
        }
      }
    });
  }
  if (files.some((f) => f.startsWith(".github/"))) {
    judged(`zizmor on ${name}`, () => {
      for (const f of JSON.parse(run(path.join(tools, "zizmor"), ["--offline", "--no-progress", "--format", "json", ".github"], dir, [0, 10, 11, 12, 13, 14]))) {
        if (!f.ignored) claim("zizmor", f.ident, `${name} -`);
      }
    });
  }
  const md = files.filter((f) => ours(f) && f.endsWith(".md"));
  if (md.length) {
    judged(`markdownlint on ${name}`, () => {
      copyFileSync(path.join(book, "presets/markdownlint-cli2/shared.markdownlint.jsonc"), path.join(dir, ".markdownlint.jsonc"));
      const got = spawnSync(path.join(tools, "node_modules/.bin/markdownlint-cli2"), md.map((f) => `:${f}`), { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28 });
      if (![0, 1].includes(got.status)) throw new Error(`exit ${got.status}`);
      for (const m of got.stderr.matchAll(/^(.+?):(\d+)(?::\d+)? (?:error |warning )?(MD\d{3})/gm)) claim("markdownlint-cli2", m[3], `${at(m[1], m[2])} ${m[3]}`);
    });
  }
  const sh = files.filter((f) => ours(f) && f.endsWith(".sh"));
  if (sh.length) {
    judged(`shellcheck on ${name}`, () => {
      for (const c of JSON.parse(run("shellcheck", ["-f", "json", "-i", "SC2068", ...sh], dir, [0, 1]))) claim("shellcheck", `SC${c.code}`, at(c.file, c.line));
    });
  }
}

const RUNNABLE = new Set(["ast-grep", "golangci-lint", "eslint", "zizmor", "markdownlint-cli2", "shellcheck"]);
const show = (hits) => {
  const by = new Map();
  for (const h of hits) { const name = /:\d+ (\S+)$/.exec(h)?.[1]; if (name) by.set(name, (by.get(name) ?? 0) + 1); }
  for (const [name, n] of [...by].toSorted((a, b) => b[1] - a[1])) console.log(`    count ${name} ${n}`);
  for (const h of hits.slice(0, 400)) console.log(`    ${h}`);
  if (hits.length > 400) console.log(`    and ${hits.length - 400} more`);
};
console.log(`\n== ${trial.length} rules on trial`);
for (const r of trial.toSorted((a, b) => a.id.localeCompare(b.id))) {
  const tools_ = [...new Set(binds(r).map((b) => b.tool))];
  const where = applies(r);
  const hits = found.get(r.id) ?? [];
  console.log(`RULE ${r.id}\t${r.strength}\ttools=${tools_.join(",") || "none"}${tools_.some((t) => !RUNNABLE.has(t)) ? "(not all run)" : ""}\tfiles=${where.reduce((s, [, n]) => s + n, 0)}\t${where.map(([p, n]) => `${p}:${n}`).join(" ") || "-"}\tfindings=${hits.length}`);
  if (!secret(r.id)) show(hits);
}
console.log(`\n== checks that several rules share`);
for (const [key, { ids, hits }] of [...shared].toSorted()) {
  console.log(`SHARED ${key}\t${ids.join(",")}\t${hits.length}`);
  if (!ids.some(secret) && !key.includes("gosec")) show(hits);
}
console.log(`\n== not run: ${notRun.length}`);
for (const l of notRun) console.log(l);
