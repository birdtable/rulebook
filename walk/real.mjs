// Two real projects, a copy of each set up by the last release, then answered by
// it and by the walked gragas: the same exit code and the same findings. HOSTED
// ONLY: it approves plugins.
//   node real.mjs <empty folder>
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.env.GITHUB_ACTIONS !== "true") {
  console.error("real: hosted runs only, it approves plugins");
  process.exit(2);
}
process.stdout._handle?.setBlocking(true);

import { plain } from "./announced.mjs";

const OLD = process.env.GRAGAS_OLD;
const NEW = process.env.GRAGAS_BUILT;
const HEAD = process.env.WALK_HEAD;
const [target] = process.argv.slice(2);
if (!OLD || !NEW || !HEAD || !target) {
  console.error("usage: real.mjs <folder>, with GRAGAS_OLD, GRAGAS_BUILT and WALK_HEAD set");
  process.exit(2);
}

const projects = {
  gragas: "9d12a084edb917ef758bb5553678581fd4325a88",
  "gragas-plugins": "5b0ad2f497145bd90fb1ab08214ab1446bf0cf46",
};
const root = resolve(target);
mkdirSync(root, { recursive: true });
// as a person's machine, not as CI
const person = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CI$|GITHUB_|RUNNER_)/.test(name)));
const reds = [];
const red = (what) => {
  reds.push(what);
  console.log(`RED: ${what}`);
};
// each project has a state and a cache folder of its own, so no approval carries over
let env = person;
const own = (name) => {
  env = { ...person, XDG_STATE_HOME: join(root, `${name}-state`), XDG_CACHE_HOME: join(root, `${name}-cache`) };
};

// run takes the words of a command, or one shell line as printed.
const run = (command, cwd) => {
  const shell = typeof command === "string";
  console.log(`$ ${shell ? command : command.join(" ")}`);
  const opts = { cwd, env, encoding: "utf8", shell, maxBuffer: 1 << 28 };
  const got = shell ? spawnSync(command, opts) : spawnSync(command[0], command.slice(1), opts);
  const out = `${got.stdout ?? ""}${got.stderr ?? ""}${got.error?.message ?? ""}`;
  if (out.trim()) console.log(out.trimEnd());
  console.log(`(exit ${got.status})`);
  return { status: got.status, out, stdout: got.stdout ?? "" };
};
const must = (command, cwd) => {
  const got = run(command, cwd);
  if (got.status !== 0) red(`failed: ${typeof command === "string" ? command : command.join(" ")}`);
  return got;
};

const git = run("command -v git", root).stdout.trim();
const settings = join(process.env.XDG_CONFIG_HOME || join(process.env.HOME, ".config"), "gragas", "settings.yaml");
mkdirSync(dirname(settings), { recursive: true });
writeFileSync(settings, `version: 1\nprograms:\n  git: ${git}\n`);
if (!must([NEW, "version"], root).out.includes(HEAD.slice(0, 12))) red("another gragas than the walk head");
must([OLD, "version"], root);

const checkout = (name) => {
  const dir = join(root, name);
  must(["git", "clone", "--quiet", `https://github.com/birdtable/${name}.git`, dir], root);
  must(["git", "checkout", "--quiet", "--detach", projects[name]], dir);
  return dir;
};

const own_files = /\.github\/workflows\/[\w.-]+\.ya?ml|Taskfile\.ya?ml/;
const answer = (program, cwd) => {
  const got = run([program, "check", "--json"], cwd);
  try {
    const doc = JSON.parse(got.stdout);
    const { schema, contract, command, ...rest } = doc.data ?? doc;
    const body = plain(rest, program);
    const rows = JSON.stringify([body.findings ?? [], body.not_checked ?? []]);
    return { status: got.status, said: JSON.stringify(body, null, 2), through: own_files.test(rows) };
  } catch (e) {
    red(`check --json can't be read: ${e.message}`);
    return { status: got.status, said: got.out, through: false };
  }
};
const same = (name, cwd, guard = true) => {
  const before = answer(OLD, cwd);
  const after = answer(NEW, cwd);
  console.log(`SAME ${name} | v0.12.0 ${before.status} | walked ${after.status} | findings ${before.said === after.said ? "equal" : "differ"} | names a workflow or Taskfile: ${before.through} ${after.through}`);
  if (before.status !== after.status) red(`${name}: exit ${after.status} where v0.12.0 ends ${before.status}`);
  if (before.said !== after.said) red(`${name}: other findings than v0.12.0`);
  if (guard && (!before.through || !after.through)) red(`${name}: no finding or row names a workflow or the Taskfile`);
  return [before.status, after.status];
};

// A copy that ends 4 on both sides can't show a 0 that becomes 1. So each finding
// that fails is mended in the copy as its fix says, and the result is made the
// merge base. What stays is named, and then the copy does not show it.
const failing = (cwd, program = OLD) => {
  const got = run([program, "check", "--json"], cwd);
  try {
    const doc = JSON.parse(got.stdout);
    return { status: got.status, rows: ((doc.data ?? doc).findings ?? []).filter((r) => r.fails) };
  } catch (e) {
    red(`check --json can't be read: ${e.message}`);
    return { status: got.status, rows: [] };
  }
};
// the row of an exemptions file that holds a line, taken out whole
const dropRow = (file, line) => {
  const lines = readFileSync(file, "utf8").split("\n");
  let first = line - 1;
  while (first > 0 && !/^\s*- /.test(lines[first])) first -= 1;
  const indent = lines[first].search(/-/);
  let next = first + 1;
  while (next < lines.length && (lines[next].trim() === "" || lines[next].search(/\S/) > indent)) next += 1;
  lines.splice(first, next - first);
  writeFileSync(file, lines.join("\n"));
};
const mend = (cwd, rows) => {
  const steps = [];
  const exemptions = [];
  for (const row of rows) {
    const config = /^file (.+)$/.exec(row.entity ?? "")?.[1];
    const exempt = /^(gate\/exemptions\.yaml):(\d+):/.exec(row.entity ?? "");
    const step = /^add the step to your CI: (.+?)(?:; or, .*)?$/.exec(row.fix ?? "")?.[1];
    if (row.kind === "tool-config" && config) rmSync(join(cwd, config), { force: true });
    else if (row.kind === "exemption" && exempt) exemptions.push([exempt[1], Number(exempt[2])]);
    else if (row.entity === "the config of ast-grep" && !existsSync(join(cwd, "sgconfig.yml"))) writeFileSync(join(cwd, "sgconfig.yml"), "ruleDirs:\n  - .gragas/presets/ast-grep\n");
    else if (step) steps.push(step);
    else if (/^gragas docs [A-Za-z0-9 ._\/-]+$/.test(row.fix ?? "")) run([OLD, ...row.fix.split(" ").slice(1)], cwd);
  }
  // from the last line up, so the lines above keep their numbers
  for (const [file, line] of exemptions.sort((a, b) => b[1] - a[1])) dropRow(join(cwd, file), line);
  if (steps.length) {
    const file = join(cwd, ".github", "workflows", "walk.yml");
    const had = existsSync(file) ? readFileSync(file, "utf8") : "name: walk\non: [pull_request]\njobs:\n  walk:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n        with:\n          fetch-depth: 0\n";
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, had + steps.map((s) => `      - run: ${JSON.stringify(s)}\n`).join(""));
  }
};
const atZero = [];
const toZero = (name, cwd) => {
  let now = failing(cwd);
  for (let round = 0; round < 3 && now.status !== 0; round += 1) {
    mend(cwd, now.rows);
    must(["git", "add", "-A"], cwd);
    run(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "-m", "mended"], cwd);
    must(["git", "update-ref", "refs/remotes/origin/main", "HEAD"], cwd);
    now = failing(cwd);
  }
  console.log(`ZERO ${name} | v0.12.0 ends ${now.status}`);
  for (const r of now.rows) console.log(`STOPS ${name} | ${r.kind} | ${r.entity} | ${r.msg}`);
  if (now.status !== 0) console.log(`${name}: not at 0, so it shows no 0 to 1`);
  return now.status === 0;
};

const from = "https://github.com/birdtable/rulebook";
const version = "7.0.0";
const setUp = (name, make, parts = "go,code,gates,supply,tests") => {
  own(name);
  const copy = make ? make(name) : checkout(name);
  // a project's own pin and plugin lock go, so the copy is set up anew
  rmSync(join(copy, ".gragas"), { recursive: true, force: true });
  rmSync(join(copy, "plugins", "lock.yaml"), { force: true });
  if (run(["git", "status", "--porcelain"], copy).stdout.trim()) {
    must(["git", "add", "-A"], copy);
    must(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "-m", "without its own setup"], copy);
  }
  const init = [OLD, "init", "--kind", "project", "--from", from, "--rulebook", "gragas-rules", "--version", version, "--kinds", "library", "--parts", parts];
  let plan = run(init, copy);
  const approve = (words) => {
    const shown = must([OLD, "plugin", "approve", ...words], copy);
    const digest = /--digest (sha256:[0-9a-f]{64}) --apply/.exec(shown.out)?.[1];
    if (digest) must([OLD, "plugin", "approve", ...words, "--digest", digest, "--apply"], copy);
  };
  const hash = /--content-hash (t2:[0-9a-f]{64})/.exec(plan.out)?.[1];
  if (hash) {
    approve(["--from", from, "--version", version, "--content-hash", hash]);
    plan = run(init, copy);
  }
  const taken = /^\s+(gragas init [A-Za-z0-9 ._:\/=-]+ --apply)$/m.exec(plan.out)?.[1];
  if (!taken) {
    red(`${name}: init shows no apply line`);
    return;
  }
  if (plan.out.includes("write sandbox: netblock in ") && !readFileSync(settings, "utf8").includes("sandbox:")) appendFileSync(settings, "sandbox: netblock\n");
  const set = must([OLD, ...taken.split(" ").slice(1)], copy);
  const printed = /^[ \t]*(git add -- .+)$/m.exec(set.out)?.[1];
  if (!printed) red(`${name}: init prints no git add line`);
  else must(printed, copy);
  must([OLD, "fetch", "--apply"], copy);
  approve(["--from-lock"]);
  must(["git", "add", "-A"], copy);
  same(name, copy);
  const zero = toZero(name, copy);
  const after = same(name, copy, false);
  if (zero) {
    if (!make) atZero.push(name);
    if (after.some((status) => status !== 0)) red(`${name}: was at 0, ends ${after.join(" and ")} when compared`);
  }
  return zero ? copy : null;
};
for (const name of Object.keys(projects)) setUp(name);


// An exemptions row with no path, on a small made project that is at 0: it still
// clears a finding of a tool's config, and clears no operating-system file.
// Only the walked gragas is asked and printed.
const made = (name) => {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "go.mod"), "module example.org/rows\n\ngo 1.24\n");
  writeFileSync(join(dir, "rows.go"), "// Package rows is a made project of the walk.\npackage rows\n");
  writeFileSync(join(dir, "Taskfile.yml"), "version: \"3\"\ntasks: {}\n");
  must(["git", "init", "--quiet", "--initial-branch=main"], dir);
  must(["git", "add", "-A"], dir);
  must(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "-m", "made"], dir);
  return dir;
};
// the active rules of this checkout that a tool is bound to
const rulesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "rulebook");
const bound = (word) => ["base", "lang/go"].flatMap((top) => readdirSync(join(rulesDir, top), { recursive: true })
  .filter((f) => f.endsWith(".jsonl") && /(^|\/)rules\//.test(f))
  .flatMap((f) => readFileSync(join(rulesDir, top, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)))
  .filter((r) => r.status === "active" && (r.bindings ?? []).some((b) => b.tool === word || b.entry === word))
  .map((r) => r.id));
const rows = (copy, ids) => {
  const day = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  mkdirSync(join(copy, "gate"), { recursive: true });
  writeFileSync(join(copy, "gate", "exemptions.yaml"), `exemptions:\n${ids.map((rule, n) => `  - id: walk-row-${n}\n    rule: ${rule}\n    reason: "a row of the walk"\n    exit: go.mod\n    owner: walk\n    expires: "${day}"\n`).join("")}`);
};
const asked = (name, copy, what) => {
  must(["git", "add", "-A"], copy);
  const got = failing(copy, NEW);
  const config = got.rows.some((r) => r.kind === "tool-config" && r.entity === "file .golangci.yml");
  const osFile = got.rows.some((r) => String(r.msg).startsWith("arch.ports.24 "));
  console.log(`ROWS ${name} | ${what} | walked ${got.status} | config finding ${config} | OS-file finding ${osFile}`);
  return { status: got.status, config, osFile };
};
const rowCases = () => {
  const name = "rows";
  const copy = setUp(name, made, "go,arch,code,gates,supply,tests");
  if (!copy) {
    red(`${name}: the made project is not at 0, so the row cases show nothing`);
    return;
  }
  const config = bound("golangci-lint");
  const os = bound("os-files");
  if (!config.length || !os.length) red(`${name}: no rule found for a row`);
  writeFileSync(join(copy, ".golangci.yml"), "version: \"2\"\n");
  if (!asked(name, copy, "a config, no row").config) red(`${name}: the config gives no finding, so its row shows nothing`);
  rows(copy, config);
  const cleared = asked(name, copy, "a config, a row with no path");
  if (cleared.config || cleared.status !== 0) red(`${name}: a row with no path does not leave the config finding's project at 0`);
  writeFileSync(join(copy, "rows_linux.go"), "package rows\n");
  rows(copy, [...new Set([...config, ...os])]);
  const held = asked(name, copy, "an OS file, a row with no path");
  if (!held.osFile || held.status === 0) red(`${name}: a row with no path clears the OS file`);
};
rowCases();

if (!atZero.length) red(`no real copy reached 0: ${Object.keys(projects).join(" and ")}`);
console.log(`\nRed steps: ${reds.length}.\n${reds.join("\n")}`);
process.exit(reds.length ? 1 : 0);
