// Two real projects and a made one, a copy of each set up by the last release,
// then set up anew by the walked gragas as it says to: the same exit code and
// the same findings. Then a few cases of the walked gragas alone. HOSTED ONLY:
// it approves plugins.
//   node real.mjs <empty folder>
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    return { status: got.status, said: JSON.stringify(body, null, 2).replaceAll(cwd, "<copy>"), through: own_files.test(rows) };
  } catch (e) {
    red(`check --json can't be read: ${e.message}`);
    return { status: got.status, said: got.out, through: false };
  }
};
const same = (name, cwd, twin, guard = true) => {
  const before = answer(OLD, cwd);
  const after = answer(NEW, twin);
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
const mend = (cwd, rows, program) => {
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
    else if (/^gragas docs [A-Za-z0-9 ._\/-]+$/.test(row.fix ?? "")) run([program, ...row.fix.split(" ").slice(1)], cwd);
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
const toZero = (name, cwd, program = OLD) => {
  let now = failing(cwd, program);
  for (let round = 0; round < 3 && now.status !== 0; round += 1) {
    mend(cwd, now.rows, program);
    must(["git", "add", "-A"], cwd);
    run(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "-m", "mended"], cwd);
    must(["git", "update-ref", "refs/remotes/origin/main", "HEAD"], cwd);
    now = failing(cwd, program);
  }
  console.log(`ZERO ${name} | ${program === OLD ? "v0.12.0" : "walked"} ends ${now.status}`);
  for (const r of now.rows) console.log(`STOPS ${name} | ${r.kind} | ${r.entity} | ${r.msg}`);
  if (now.status !== 0) console.log(`${name}: not at 0, so it shows no 0 to 1`);
  return now.status === 0;
};

const from = "https://github.com/birdtable/rulebook";
const version = "7.0.0";
const initWords = (program, parts, more = []) => [program, "init", "--kind", "project", "--from", from, "--rulebook", "gragas-rules", "--version", version, "--kinds", "library", "--parts", parts, ...more];
const approve = (program, words, cwd) => {
  const shown = must([program, "plugin", "approve", ...words], cwd);
  const digest = /--digest (sha256:[0-9a-f]{64}) --apply/.exec(shown.out)?.[1];
  if (digest) must([program, "plugin", "approve", ...words, "--digest", digest, "--apply"], cwd);
  return shown.out;
};
// init's plan, its apply line as printed, the git add line, fetch and approval
const take = (name, program, copy, init) => {
  let plan = run(init, copy);
  const hash = /--content-hash (t2:[0-9a-f]{64})/.exec(plan.out)?.[1];
  // asked: init's plan asked for an approval, or the lock's was not there yet
  const planAsked = plan.out.includes("is not approved on this machine");
  if (hash && planAsked) {
    approve(program, ["--from", from, "--version", version, "--content-hash", hash], copy);
    plan = run(init, copy);
  }
  const taken = /^\s+(gragas init [A-Za-z0-9 ._:\/=-]+ --apply)$/m.exec(plan.out)?.[1];
  if (!taken) {
    red(`${name}: init shows no apply line`);
    return null;
  }
  if (plan.out.includes("write sandbox: netblock in ") && !readFileSync(settings, "utf8").includes("sandbox:")) appendFileSync(settings, "sandbox: netblock\n");
  const set = must([program, ...taken.split(" ").slice(1)], copy);
  const printed = /^[ \t]*(git add -- .+)$/m.exec(set.out)?.[1];
  if (!printed) red(`${name}: init prints no git add line`);
  else must(printed, copy);
  must([program, "fetch", "--apply"], copy);
  const approval = approve(program, ["--from-lock"], copy);
  must(["git", "add", "-A"], copy);
  return { asked: planAsked || !approval.includes("already approved") };
};
const lockOf = (copy) => JSON.parse(readFileSync(join(copy, ".gragas", "lock.json"), "utf8"));
const digests = (lock) => JSON.stringify((lock.plugins ?? []).map((p) => p.digest).sort());

// A project v0.12.0 set up, on a copy of it: the walked gragas names one way
// out, and it is followed as said. A second refusal on the way is red.
const anew = (name, copy, parts) => {
  const twin = `${copy}-anew`;
  rmSync(twin, { recursive: true, force: true });
  cpSync(copy, twin, { recursive: true, verbatimSymlinks: true });
  const refused = run([NEW, "check", "--json"], twin);
  if (refused.status !== 4 || !refused.out.includes("set the project up anew")) {
    red(`${name}: over v0.12.0's pin the walked gragas ends ${refused.status} and names no way to set up anew`);
    return null;
  }
  const old = lockOf(twin);
  for (const file of [".gragas/pin.json", ...(old.tools ?? []).map((f) => f.path), ".gragas/lock.json"]) rmSync(join(twin, file), { force: true });
  const set = take(`${name} anew`, NEW, twin, initWords(NEW, parts, ["--content-hash", old.fingerprint]));
  if (!set) return null;
  let asked = set.asked;
  for (const plugin of new Set((old.written ?? []).map((w) => w.plugin))) asked = take(`${name} anew, ${plugin}`, NEW, twin, [NEW, "init", "--kind", "project", "--agents", plugin])?.asked || asked;
  const now = lockOf(twin);
  const kept = digests(old) === digests(now);
  console.log(`APPROVAL ${name} | plugin digests ${kept ? "the same" : "others"} | approval asked ${asked}`);
  if (kept === asked) red(`${name}: ${kept ? "approval asked again for the same digests" : "no approval asked for other digests"}`);
  const gone = (old.written ?? []).map((w) => w.path).filter((path) => !(now.written ?? []).some((w) => w.path === path));
  console.log(`WRITTEN ${name} | old lock ${(old.written ?? []).length} | new ${(now.written ?? []).length} | in the old alone: ${gone.join(" ") || "none"}`);
  return twin;
};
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
  if (!take(name, OLD, copy, initWords(OLD, parts))) return null;
  const first = anew(name, copy, parts);
  if (first) same(name, copy, first);
  const zero = toZero(name, copy);
  const twin = anew(name, copy, parts);
  if (!twin) return null;
  const after = same(name, copy, twin, false);
  if (!zero) return null;
  if (!make) atZero.push(name);
  if (after.some((status) => status !== 0)) {
    red(`${name}: was at 0, ends ${after.join(" and ")} when compared`);
    return null;
  }
  must(["git", "add", "-A"], twin);
  must(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "--allow-empty", "-m", "set up anew"], twin);
  return twin;
};
for (const name of Object.keys(projects)) setUp(name);


// An exemptions row on a small made project that is at 0: one with no path
// clears no operating-system file, one that names the file does. Only the
// walked gragas is asked and printed.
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
const rows = (copy, ids, path) => {
  const day = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const where = path ? `\n    path: ${path}` : "";
  mkdirSync(join(copy, "gate"), { recursive: true });
  writeFileSync(join(copy, "gate", "exemptions.yaml"), `exemptions:\n${ids.map((rule, n) => `  - id: walk-row-${n}\n    rule: ${rule}${where}\n    reason: "a row of the walk"\n    exit: go.mod\n    owner: walk\n    expires: "${day}"\n`).join("")}`);
};
const asked = (name, copy, what) => {
  must(["git", "add", "-A"], copy);
  const got = failing(copy, NEW);
  const osFile = got.rows.some((r) => String(r.msg).startsWith("arch.ports.24 "));
  console.log(`ROWS ${name} | ${what} | walked ${got.status} | OS-file finding ${osFile}`);
  return { status: got.status, osFile };
};
const rowCases = () => {
  const name = "rows";
  const copy = setUp(name, made, "go,arch,code");
  if (!copy) {
    red(`${name}: the made project is not at 0, so the row cases show nothing`);
    return;
  }
  const os = bound("os-files");
  if (!os.length) red(`${name}: no rule found for a row`);
  writeFileSync(join(copy, "rows_linux.go"), "package rows\n");
  rows(copy, os);
  const held = asked(name, copy, "an OS file, a row with no path");
  if (!held.osFile || held.status === 0) red(`${name}: a row with no path clears the OS file`);
  rows(copy, os, "rows_linux.go");
  const named = asked(name, copy, "an OS file, a row that names it");
  if (named.osFile || named.status !== 0) red(`${name}: a row that names the OS file does not leave the project at 0`);
};
rowCases();

// The walked gragas alone, each on a made project of its own.
const fresh = (name, parts, more = [], sub = "") => {
  own(name);
  const top = made(name);
  const dir = join(top, sub);
  if (sub) {
    mkdirSync(join(dir, "internal", "core"), { recursive: true });
    writeFileSync(join(dir, "go.mod"), "module example.org/app\n\ngo 1.24\n");
    writeFileSync(join(dir, "internal", "core", "core.go"), "// Package core is a made package of the walk.\npackage core\n");
    must(["git", "add", "-A"], top);
    must(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "-m", "a folder"], top);
  }
  if (!take(name, NEW, dir, initWords(NEW, parts, more))) return null;
  if (!toZero(name, dir, NEW)) {
    red(`${name}: a new project does not reach 0`);
    return null;
  }
  return dir;
};
const freshCases = () => {
  const placed = fresh("placed", "go,code");
  if (placed && !existsSync(join(placed, ".gragas", "presets", "golangci-lint", ".golangci.yml"))) red("placed: no file of the release is placed");

  const places = join(root, "places.json");
  writeFileSync(places, JSON.stringify({ places: { layers: { core: ["internal/core/**"] } } }));
  fresh("folder", "go,arch,code", ["--places", places], "app");

};
freshCases();

if (!atZero.length) red(`no real copy reached 0: ${Object.keys(projects).join(" and ")}`);
console.log(`\nRed steps: ${reds.length}.\n${reds.join("\n")}`);
process.exit(reds.length ? 1 : 0);
