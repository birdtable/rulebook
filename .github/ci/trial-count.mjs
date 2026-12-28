// What gragas's directive check counts in the Go files of our public projects. One made-up project follows the
// rulebook's release; each project's Go files are laid on a base that holds none of them, so every comment that
// silences a tool is new. HOSTED ONLY: it approves the rulebook's plugins. Only places are printed, no source.
//
//   node trial-count.mjs <work>
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

if (!process.env.GITHUB_ACTIONS) throw new Error("hosted runs only, it approves plugins");
const work = path.resolve(process.argv[2]);
const dir = path.join(work, "sample");
mkdirSync(dir, { recursive: true });
const from = "https://github.com/birdtable/rulebook";
const version = "6.0.0";
const person = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CI$|GITHUB_|RUNNER_)/.test(name)));
const run = (args, cwd = dir, env = {}) => {
  const got = spawnSync(args[0], args.slice(1), { cwd, env: { ...person, ...env }, encoding: "utf8", maxBuffer: 1 << 29, timeout: 600_000 });
  return { status: got.status, stdout: got.stdout ?? "", out: `${got.stdout ?? ""}${got.stderr ?? ""}` };
};
const must = (args, cwd = dir) => {
  console.log(`$ ${args.join(" ")}`);
  const got = run(args, cwd);
  if (got.status !== 0) throw new Error(`exit ${got.status}\n${got.out.slice(-4000)}`);
  return got;
};
const git = (...args) => execFileSync("git", ["-C", dir, "-c", "user.name=trial", "-c", "user.email=trial@example.com", ...args], { encoding: "utf8", maxBuffer: 1 << 28 });

const gitPath = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
const settings = path.join(process.env.XDG_CONFIG_HOME || path.join(process.env.HOME, ".config"), "gragas", "settings.yaml");
mkdirSync(path.dirname(settings), { recursive: true });
writeFileSync(settings, `version: 1\nprograms:\n  git: ${gitPath}\n`);

git("init", "--quiet", "--initial-branch=main");
must(["go", "mod", "init", "example.com/count"]);
writeFileSync(path.join(dir, "main.go"), "// Package main is a stand-in.\npackage main\n\nfunc main() {}\n");

// The same steps a person takes: show the plan, approve what it names, apply.
const init = ["gragas", "init", "--kind", "project", "--from", from, "--rulebook", "gragas-rules", "--version", version,
  "--kinds", "cli", "--tools", "golangci-lint,go-vet", "--parts", "go,code,gates,supply,tests"];
let plan = run(init);
const hash = /--content-hash (t2:[0-9a-f]{64})/.exec(plan.out)?.[1];
if (hash) {
  const trust = ["gragas", "plugin", "approve", "--from", from, "--version", version, "--content-hash", hash];
  const digest = /--digest (sha256:[0-9a-f]{64}) --apply/.exec(must(trust).out)?.[1];
  if (!digest) throw new Error("plugin approve prints no line that records the approval");
  must([...trust, "--digest", digest, "--apply"]);
  plan = run(init);
}
const taken = /^\s+(gragas init [A-Za-z0-9 ._:,\/=-]+ --apply)$/m.exec(plan.out)?.[1];
if (!taken) throw new Error(`init shows no apply line (exit ${plan.status})\n${plan.out.slice(-4000)}`);
if (plan.out.includes("write sandbox: netblock in ")) appendFileSync(settings, "sandbox: netblock\n");
must(taken.split(" "));
must(["gragas", "fetch", "--apply"]);
const lock = run(["gragas", "plugin", "approve", "--from-lock"]);
const locked = /--from-lock --digest (sha256:[0-9a-f]{64}) --apply/.exec(lock.out)?.[1];
if (locked) must(["gragas", "plugin", "approve", "--from-lock", "--digest", locked, "--apply"]);

git("add", "-A");
git("commit", "--quiet", "-m", "base");
const base = git("rev-parse", "HEAD").trim();
git("update-ref", "refs/remotes/origin/main", base);

const ours = (f) => f.endsWith(".go") && !/(^|\/)(testdata|vendor|node_modules|fixtures?|_pnpm|pairs|dist)\//.test(f);
const findings = (value) => {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value.findings)) return value.findings;
  return Object.values(value).flatMap(findings);
};
const totals = [];
for (const name of ["gragas", "gragas-plugins", "gragas-plugin-sdk", "hatch", "ci", "go-console", "go-files", "go-gitrun",
  "go-proc", "go-sql", "go-testkit", "go-shell", "go-socket", "go-run"]) {
  console.log(`\n== ${name}`);
  try {
    const source = path.join(work, name);
    must(["git", "clone", "-q", "--depth", "1", `${from.replace(/rulebook$/, "")}${name}`, source], work);
    console.log(`project ${name} at ${must(["git", "-C", source, "rev-parse", "HEAD"], work).stdout.trim()}`);
    git("switch", "--quiet", "--force-create", "count", base);
    let seen = 0;
    let files = 0;
    for (const file of execFileSync("git", ["-C", source, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\0")) {
      const at = path.join(source, file);
      if (!ours(file) || !existsSync(at) || !lstatSync(at).isFile()) continue;
      const to = path.join(dir, "src", name, file);
      mkdirSync(path.dirname(to), { recursive: true });
      copyFileSync(at, to);
      files++;
      seen += readFileSync(at, "utf8").split("\n").filter((l) => /\/\/\s*nolint\b/.test(l)).length;
    }
    if (files === 0) {
      console.log("no Go file");
      continue;
    }
    git("add", "-A", "-f", "src");
    git("commit", "--quiet", "-m", name);
    const check = run(["gragas", "check", "--json"], dir, { GRAGAS_BASE_REF: "origin/main" });
    let all;
    try {
      all = findings(JSON.parse(check.stdout));
    } catch {
      throw new Error(`check exit ${check.status}, no JSON\n${check.out.slice(0, 2000)}`);
    }
    const by = {};
    for (const f of all) by[`${f.kind} ${f.rule ?? "-"}`] = (by[`${f.kind} ${f.rule ?? "-"}`] ?? 0) + 1;
    // by gragas's own words, so a finding under another id is seen too
    const counted = all.filter((f) => /^is a new .*directive \(\d+ against/.test(f.msg));
    console.log(`check exit ${check.status}; files=${files}; lines holding //nolint=${seen}; counted as new directives=${counted.length}`);
    console.log(`findings by kind and rule: ${JSON.stringify(by)}`);
    for (const f of counted) console.log(`    ${f.rule ?? "-"}\t${f.entity}\t${f.msg}`);
    totals.push(`${name}\tfiles=${files}\tnolint-lines=${seen}\tcounted=${counted.length}`);
  } catch (e) {
    console.log(`NOT RUN ${name}: ${e.message}`);
    totals.push(`${name}\tNOT RUN`);
  }
}
console.log(`\n== totals\n${totals.join("\n")}`);
