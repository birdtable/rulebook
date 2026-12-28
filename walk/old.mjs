// A project the last release set up, opened with the new one: the screen's way
// out, followed to the letter, ends check 0 and a commit. HOSTED ONLY: it
// approves plugins. Run after walk.mjs has set the project up with the old one.
//   node old.mjs <project folder> <new gragas version>
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";

if (process.env.GITHUB_ACTIONS !== "true") {
  console.error("old: hosted runs only, it approves plugins");
  process.exit(2);
}
process.stdout._handle?.setBlocking(true);

const [target, version] = process.argv.slice(2);
const dir = resolve(target);
const work = `${dir}-new-release`;
const bin = join(process.env.HOME, ".local", "bin");
const person = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CI$|GITHUB_|RUNNER_)/.test(name)));
const env = { ...person, PATH: [bin, join(process.env.HOME, "go", "bin"), process.env.PATH].join(delimiter) };
const reds = [];
const red = (what) => {
  reds.push(what);
  console.log(`RED: ${what}`);
};
const run = (command, cwd = dir) => {
  console.log(`$ ${command}`);
  const got = spawnSync(command, { cwd, env, encoding: "utf8", shell: true });
  const out = `${got.stdout ?? ""}${got.stderr ?? ""}${got.error?.message ?? ""}`;
  if (out.trim()) console.log(out.trimEnd());
  console.log(`(exit ${got.status})`);
  return { status: got.status, out };
};
const dry = (got) => got.status === 6 && got.out.includes("This was a dry run and nothing was changed.");
const applyLine = (out) => /^\s+(gragas .+ --apply)$/m.exec(out)?.[1];
const commit = (message) => {
  run("git add -A");
  return run(`git -c user.name=walk -c user.email=walk@example.com commit --allow-empty -m "${message}"`);
};

console.log("\n## the project the last release left");
if (!existsSync(join(dir, ".gragas", "lock.json"))) {
  console.log("RED: the old release set no project up, nothing to open");
  process.exit(1);
}
if (run("git status --porcelain").out.trim()) commit("as the last release left it");
run("gragas check");

// the new release, by the README's lines, over the old one
mkdirSync(work, { recursive: true });
const release = `https://github.com/birdtable/gragas/releases/download/v${version}`;
const archive = `gragas_${version}_linux_amd64`;
const installed = run(
  `curl -fsSLO "${release}/${archive}.tar.gz" && curl -fsSLO "${release}/checksums.txt" && sha256sum --check --ignore-missing checksums.txt && tar -xzf ${archive}.tar.gz && install -D ${archive}/gragas "$HOME/.local/bin/gragas"`,
  work,
);
if (installed.status !== 0 || !run("gragas version").out.includes(version)) {
  console.log(`RED: gragas ${version} is not installed from the release`);
  process.exit(1);
}

// One command the screen names, then check again. Two refusals in a row are a
// fault, and so is a screen that names no command.
console.log("\n## old project: the way on the screen");
let got = run("gragas check");
let refused = 0;
for (let turn = 1; got.status !== 0 && turn <= 8; turn += 1) {
  const named =
    /gragas plugin approve --from-lock[^\n`]*/.exec(got.out)?.[0] ??
    /^\s*next(?: step)?:?\s+(gragas [^\n`]+)/im.exec(got.out)?.[1] ??
    /`(gragas [^`\n]+)`/.exec(got.out)?.[1] ??
    /^\s+(gragas [a-z][^\n]*)$/m.exec(got.out)?.[1];
  if (!named) {
    red("the screen names no gragas command to go on with; a person reads it above");
    break;
  }
  let step = run(named.trim().replace(/[.,;]$/, ""));
  const take = applyLine(step.out);
  if (take) step = run(take);
  refused = step.status === 0 || dry(step) ? 0 : refused + 1;
  if (refused > 1) {
    red("two refusals in a row");
    break;
  }
  got = run("gragas check");
}
if (got.status !== 0) red("old project: the screen's way does not end check 0");
if (commit("opened with the new release").status !== 0) red("old project: the commit is refused");

console.log(`\nRed steps: ${reds.length}.\n${reds.join("\n")}`);
process.exit(reds.length ? 1 : 0);
