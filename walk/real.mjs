// Two real projects, each answered by the last release and by the walked gragas:
// the same exit code and the same findings. HOSTED ONLY: it approves plugins,
// for the set-up copy alone.
//   node real.mjs <empty folder>
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

if (process.env.GITHUB_ACTIONS !== "true") {
  console.error("real: hosted runs only, it approves plugins");
  process.exit(2);
}
process.stdout._handle?.setBlocking(true);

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
    const { schema, contract, command, ...body } = doc.data ?? doc;
    const rows = JSON.stringify([body.findings ?? [], body.not_checked ?? []]);
    return { status: got.status, said: JSON.stringify(body, null, 2), through: own_files.test(rows) };
  } catch (e) {
    red(`check --json can't be read: ${e.message}`);
    return { status: got.status, said: got.out, through: false };
  }
};
const same = (name, cwd) => {
  const before = answer(OLD, cwd);
  const after = answer(NEW, cwd);
  console.log(`SAME ${name} | v0.11.0 ${before.status} | walked ${after.status} | findings ${before.said === after.said ? "equal" : "differ"} | names a workflow or Taskfile: ${before.through} ${after.through}`);
  if (before.status !== after.status) red(`${name}: exit ${after.status} where v0.11.0 ends ${before.status}`);
  if (before.said !== after.said) red(`${name}: other findings than v0.11.0`);
  if (!before.through || !after.through) red(`${name}: no finding or row names a workflow or the Taskfile`);
};

// as it is, with its own pin: nothing approved, nothing placed
own("gragas");
const asIs = checkout("gragas");
run([OLD, "fetch", "--apply"], asIs);
same("gragas", asIs);
if (run(["git", "status", "--porcelain"], asIs).stdout.trim()) red("gragas: the checkout changed");

// a copy the last release sets up
own("gragas-plugins");
const copy = checkout("gragas-plugins");
const from = "https://github.com/birdtable/rulebook";
const version = "7.0.0";
const init = [OLD, "init", "--kind", "project", "--from", from, "--rulebook", "gragas-rules", "--version", version, "--kinds", "library", "--parts", "go,code,gates,supply,tests"];
let plan = run(init, copy);
const hash = /--content-hash (t2:[0-9a-f]{64})/.exec(plan.out)?.[1];
const approve = (words) => {
  const shown = must([OLD, "plugin", "approve", ...words], copy);
  const digest = /--digest (sha256:[0-9a-f]{64}) --apply/.exec(shown.out)?.[1];
  if (digest) must([OLD, "plugin", "approve", ...words, "--digest", digest, "--apply"], copy);
};
if (hash) {
  approve(["--from", from, "--version", version, "--content-hash", hash]);
  plan = run(init, copy);
}
const taken = /^\s+(gragas init [A-Za-z0-9 ._:\/=-]+ --apply)$/m.exec(plan.out)?.[1];
if (!taken) red("gragas-plugins: init shows no apply line");
else {
  if (plan.out.includes("write sandbox: netblock in ")) appendFileSync(settings, "sandbox: netblock\n");
  const set = must([OLD, ...taken.split(" ").slice(1)], copy);
  const printed = /^[ \t]*(git add -- .+)$/m.exec(set.out)?.[1];
  if (!printed) red("gragas-plugins: init prints no git add line");
  else must(printed, copy);
  must([OLD, "fetch", "--apply"], copy);
  approve(["--from-lock"]);
  must(["git", "add", "-A"], copy);
  same("gragas-plugins", copy);
}

console.log(`\nRed steps: ${reds.length}.\n${reds.join("\n")}`);
process.exit(reds.length ? 1 : 0);
