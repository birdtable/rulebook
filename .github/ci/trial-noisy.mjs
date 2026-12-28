// Runs the four mended checks over public projects, with the settings before and after, and prints what each
// one takes away, keeps and adds. A place is printed, never a tool's message or a source line.
//
//   node trial-noisy.mjs <checkout of the base> <work> <tools>
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [base, work, tools] = process.argv.slice(2).map((p) => path.resolve(p));
const head = process.cwd();
const sides = { before: base, after: head };
const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
const run = (cmd, args, cwd, ok) => {
  const got = spawnSync(cmd, args, { env: { ...process.env, GOWORK: "off" }, cwd, encoding: "utf8", maxBuffer: 1 << 29, timeout: 900_000 });
  if (got.error || got.signal || !ok.includes(got.status)) throw new Error(`exit ${got.status ?? got.signal ?? got.error.code} ${`${got.stderr}\n${got.stdout}`.split("\n").find((l) => /level=error|rror/.test(l))?.slice(0, 300) ?? ""}`);
  return got.stdout;
};
const ours = (f) => !/(^|\/)(testdata|vendor|node_modules|fixtures?|_pnpm|pairs|dist)\//.test(f);

// The settings of one side: the preset as written, with the three linters these rules use turned on alone.
const config = (side) => {
  const text = readFileSync(path.join(sides[side], "presets/golangci-lint/settings.yml"), "utf8");
  if (text.split("\nlinters:\n").length !== 2) throw new Error("settings.yml: no linters block");
  return `version: "2"\n${text.replace("\nlinters:\n", "\nlinters:\n  default: none\n  enable: [depguard, forbidigo, staticcheck]\n")}`;
};
// ast-grep's rules of one side, written from the rule's own bindings; JSON is YAML.
const scans = (side) => {
  const line = readFileSync(path.join(sides[side], "rulebook/base/tests/rules/isolation.jsonl"), "utf8").split("\n").find((l) => l.includes('"id":"tests.isolation.10"'));
  return JSON.parse(line).bindings.map((b) => JSON.stringify({ id: b.entry, language: b.options.language, files: b.options.files, message: b.options.message, severity: "error", rule: b.value })).join("\n---\n");
};
const ruleOf = (i) => {
  if (i.FromLinter === "depguard" && i.Text.includes("cli.config.7:")) return "cli.config.7";
  if (i.FromLinter === "forbidigo" && i.Text.includes("go.concurrency.1:")) return "go.concurrency.1";
  if (i.FromLinter === "staticcheck" && i.Text.startsWith("ST1005:")) return "go.errors.5";
  return null;
};
const RULES = ["cli.config.7", "go.errors.5", "go.concurrency.1", "tests.isolation.10"];
const found = { before: new Set(), after: new Set() }; // "rule project file:line"
let failed = 0;

const judge = (name, dir, side) => {
  const files = git(dir, "ls-files", "-z").split("\0").filter((f) => f && existsSync(path.join(dir, f)));
  for (const mod of files.filter((f) => ours(f) && path.basename(f) === "go.mod")) {
    const under = path.dirname(mod) === "." ? "" : `${path.dirname(mod)}/`;
    if (!files.some((f) => ours(f) && f.endsWith(".go") && f.startsWith(under))) continue;
    const cwd = path.join(dir, path.dirname(mod));
    try {
      writeFileSync(path.join(cwd, ".golangci-trial.yml"), config(side));
      const report = path.join(work, "golangci.json");
      writeFileSync(report, "");
      run(path.join(tools, "golangci-lint"), ["run", "-c", ".golangci-trial.yml", "--issues-exit-code=0", "--max-issues-per-linter=0", "--max-same-issues=0", "--uniq-by-line=false", "--timeout=15m", `--output.json.path=${report}`, "./..."], cwd, [0]);
      for (const i of JSON.parse(readFileSync(report, "utf8")).Issues ?? []) {
        const rule = ruleOf(i);
        const inModule = path.join(path.dirname(mod), i.Pos.Filename);
        const file = existsSync(path.join(dir, inModule)) ? inModule : i.Pos.Filename;
        if (rule && ours(file)) found[side].add(`${rule} ${name} ${file}:${i.Pos.Line}`);
      }
    } catch (e) {
      failed += 1;
      console.log(`NOT RUN ${side} golangci-lint on ${name}/${path.dirname(mod)}: ${e.message}`);
    }
  }
  try {
    const rules = path.join(work, `${side}-sg.yml`);
    writeFileSync(rules, scans(side));
    for (const m of JSON.parse(run(path.join(tools, "ast-grep"), ["scan", "-r", rules, "--no-ignore", "hidden", "--json=compact"], dir, [0, 1]))) {
      if (ours(m.file)) found[side].add(`tests.isolation.10 ${name} ${m.file}:${m.range.start.line + 1}`);
    }
  } catch (e) {
    failed += 1;
    console.log(`NOT RUN ${side} ast-grep on ${name}: ${e.message}`);
  }
};

mkdirSync(work, { recursive: true });

// A planted project first: one line for each thing that must stay, go or stay unseen.
const planted = path.join(work, "planted");
const put = (file, text) => {
  mkdirSync(path.dirname(path.join(planted, file)), { recursive: true });
  writeFileSync(path.join(planted, file), text);
};
put("go.mod", "module planted\n\ngo 1.27\n");
put("lib/lib.go", 'package lib\n\nimport (\n\t"context"\n\t"errors"\n\t"flag"\n)\n\nvar (\n\tA = errors.New("ends in a period.")\n\tB = errors.New("a clean path with no ..")\n\tC = errors.New("Capital with no ..")\n\tD = errors.New("loading...")\n\tE = errors.New("a full ref, refs/...")\n)\n\nfunc F() context.Context {\n\tflag.Parse()\n\treturn context.Background()\n}\n');
put("internal/cli/cli.go", 'package cli\n\nimport "flag"\n\nfunc F() { flag.Parse() }\n');
put("tools/gate/main.go", 'package main\n\nimport "context"\n\nfunc main() { _ = context.Background() }\n');
put("Taskfile.yml", "version: '3'\ntasks:\n  t:\n    cmds:\n      - go test ./a\n      - go test -run '^TestOne$' ./b\n      - go test -run '^TestPrefix' ./c\n      - go test -run TestBare ./d\n");
execFileSync("git", ["-C", planted, "init", "-q"]);
execFileSync("git", ["-C", planted, "add", "."]);
for (const side of Object.keys(sides)) judge("planted", planted, side);
const at = (rule, file, line) => `${rule} planted ${file}:${line}`;
const expect = [
  // line, found before, found after
  [at("go.errors.5", "lib/lib.go", 10), true, true], [at("go.errors.5", "lib/lib.go", 11), true, false],
  [at("go.errors.5", "lib/lib.go", 12), true, true], [at("go.errors.5", "lib/lib.go", 13), true, true],
  [at("go.errors.5", "lib/lib.go", 14), true, false], [at("cli.config.7", "lib/lib.go", 6), true, true],
  [at("go.concurrency.1", "lib/lib.go", 19), true, true], [at("cli.config.7", "internal/cli/cli.go", 3), true, false],
  [at("go.concurrency.1", "tools/gate/main.go", 5), true, false], [at("tests.isolation.10", "Taskfile.yml", 5), true, true],
  [at("tests.isolation.10", "Taskfile.yml", 6), true, false], [at("tests.isolation.10", "Taskfile.yml", 7), true, true],
  [at("tests.isolation.10", "Taskfile.yml", 8), true, true],
];
let wrong = 0;
for (const [key, before, after] of expect) {
  if (found.before.has(key) === before && found.after.has(key) === after) continue;
  wrong += 1;
  console.log(`PLANTED ${key}: before ${found.before.has(key)} (want ${before}), after ${found.after.has(key)} (want ${after})`);
}
console.log(`planted: ${expect.length - wrong} of ${expect.length} as written`);

// The commits the findings were read at.
const PROJECTS = [
  ["gragas", "1702be38df3ed3aec5441992c06e8abef7b94af5"], ["gragas-plugins", "ee0f926cff494241ae1eb6f95c3696829f96d4e7"],
  ["gragas-plugin-sdk", "c1778425fafd32dcf7f787814a20ab974918ef2f"], ["hatch", "4ca9a5d0b609873019d94a2e24c6b69bf462b1d7"],
  ["ci", "d5c6ccc603b739556fefca039b965d132c12b46f"], ["go-console", "99e6d92a0afd628a9d9e0724774feec68c2d8a1b"],
  ["go-files", "0a3fdac078f71a9d94eb9ea15d6f00e4e06c39f8"], ["go-gitrun", "5df1d5f5746856db22aceb7d5ebf2812e493bee2"],
  ["go-proc", "e7d4a4bc795c41fa780a07b94b4f6eb7905892a4"], ["go-sql", "f2fc7323f2012a4b2fc687af553a921e3690aa1b"],
  ["go-testkit", "389830a08dda5cf0839f71e7725e073a91e4357a"], ["go-shell", "1235d3df74fd0443d6ec712a47aa811306a3abe7"],
  ["go-socket", "29ca864cc61e164bca88226bcaf80da8985caacd"], ["go-run", "b38574751d15641545f8bd7c98e20a569e9e9eb8"],
];
for (const [name, sha] of PROJECTS) {
  const dir = path.join(work, name);
  mkdirSync(dir);
  git(dir, "init", "-q");
  git(dir, "fetch", "-q", "--depth", "1", `https://github.com/birdtable/${name}`, sha);
  git(dir, "checkout", "-q", "FETCH_HEAD");
  console.log(`project ${name} at ${git(dir, "rev-parse", "HEAD").trim()}`);
  for (const side of Object.keys(sides)) judge(name, dir, side);
}

const real = (set, rule) => [...set].filter((k) => k.startsWith(`${rule} `) && !k.startsWith(`${rule} planted `)).sort();
for (const rule of RULES) {
  const before = real(found.before, rule), after = new Set(real(found.after, rule));
  const gone = before.filter((k) => !after.has(k)), kept = before.filter((k) => after.has(k));
  const added = [...after].filter((k) => !found.before.has(k));
  console.log(`\n== ${rule}: before ${before.length}, gone ${gone.length}, kept ${kept.length}, new ${added.length}`);
  for (const [word, list] of [["gone", gone], ["kept", kept], ["new", added]]) {
    for (const k of list.slice(0, 200)) console.log(`${word} ${k}`);
    if (list.length > 200) console.log(`${word} and ${list.length - 200} more`);
  }
}

// The findings read on the earlier run: [key, expected after the mend].
const READ = [
  ["cli.config.7 gragas internal/cli/root/answer.go:13", false], ["go.errors.5 hatch internal/hook/arm.go:362", false],
  ["go.errors.5 hatch internal/hook/hook.go:278", false], ["go.errors.5 hatch internal/hook/hook.go:280", false],
  ["go.errors.5 hatch internal/hook/hook.go:289", false], ["go.concurrency.1 go-proc tools/gate/main.go:40", false],
  ["go.concurrency.1 go-socket listen/serve.go:107", true], ["go.concurrency.1 hatch internal/testgit/testgit.go:41", true],
  ["tests.isolation.10 go-proc Taskfile.yml:85", true], ["tests.isolation.10 ci tests/callers/want/Taskfile.yml:37", true],
  ["tests.isolation.10 gragas Taskfile.yml:1727", true],
];
console.log("\n== the findings read before");
for (const [key, stays] of READ) {
  const ok = found.before.has(key) && found.after.has(key) === stays;
  if (!ok) wrong += 1;
  console.log(`${ok ? "as expected" : "NOT AS EXPECTED"}: ${key}: before ${found.before.has(key)}, after ${found.after.has(key)}`);
}
console.log(`\nnot run: ${failed}; not as expected: ${wrong}`);
if (failed || wrong) process.exit(1);
