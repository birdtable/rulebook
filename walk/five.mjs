// The five runs of the CI file init prints, on fresh clones of the wired
// project. Each run is read by step name and words.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, lstatSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkStep, runnerAt, runSteps, stepsOf, without } from "./ci.mjs";

const fetchStep = "fetch the rulebook's release";
const released = "https://github.com/birdtable/gragas/releases/download/v$version/";

// What a person changes in the printed file before they commit it: the digest
// the plan printed, and a step whose command init left as a <named place>.
export function personEdits(printed, digest) {
  const changed = [];
  let text = printed;
  if (digest) {
    text = printed.replace("sha256:<the digest the plan printed>", () => {
      changed.push("the approval's digest written into its place");
      return digest;
    });
  }
  const notPlayed = [];
  for (const step of stepsOf(printed).filter((s) => s.uses)) {
    notPlayed.push(`uses ${step.uses}`);
    const named = step.from.filter((l) => !/^\s*#/.test(l)).join("\n").match(/<[^<>\n]+>/g) ?? [];
    for (const place of named) changed.push(`a person writes ${place} in the step uses ${step.uses}`);
  }
  const places = stepsOf(text).filter((s) => s.run.some((l) => /<[^<>]+>/.test(l)));
  const lines = text.split("\n");
  for (const step of places.toReversed()) {
    changed.push(`a step left out: ${step.run.join(" ")}`);
    lines.splice(step.at, step.from.length);
  }
  text = lines.join("\n");
  return { text, changed, notPlayed };
}

// a line of gragas check --list: the rule, then its state
export const listsChecked = (out, id) =>
  new RegExp(`(^|\\n)\\W*${id.replaceAll(".", "\\.")} \\([^)\\n]*\\): checked($|[ ;,\\r\\n])`).test(out);

// gragas says the first of a copy whose tree the lock's fingerprint does not name, and the second of a copy
// with a file that does not have the digest the lock holds
export const refused = (seen) =>
  !seen.ok && ["is not the tree the lock accepted", "is not held to the lock, and is not read"].some((said) => seen.out.includes(said));

// The one change the walk makes to what it plays and never commits: the archive
// is read from a folder, since no release of this gragas is published.
export function fromFolder(text, folder) {
  if (text.split(released).length !== 2) throw new Error("the download address is not in the file once");
  return text.replace(released, () => `file://${folder}/`);
}

const part = (steps, from, to) => Object.assign(steps.slice(from, to), { env: steps.env });

// the first file of the fetched release that is a rule, one byte of it changed
function changeAByte(cache) {
  const all = readdirSync(cache, { recursive: true }).map(String).toSorted();
  const file = all.find((f) => /(^|\/)rules\/[^/]+\.jsonl$/.test(f) && lstatSync(join(cache, f)).isFile());
  if (!file) throw new Error(`no rules file in the releases cache:\n${all.slice(0, 80).join("\n")}`);
  const path = join(cache, file);
  const bytes = readFileSync(path);
  const at = bytes.indexOf(" ");
  if (at < 0) throw new Error(`no space in ${file} to change`);
  bytes[at] = 9;
  // the cache may hold its files read-only
  chmodSync(path, 0o644);
  writeFileSync(path, bytes);
  return `${file} (sha256 now ${createHash("sha256").update(bytes).digest("hex")})`;
}

export function fiveRuns({ dir, work, text, plant, names, lists, red }) {
  const git = (cwd, ...words) => {
    const got = spawnSync("git", ["-c", "user.name=walk", "-c", "user.email=walk@example.com", ...words], { cwd, encoding: "utf8" });
    if (got.status !== 0) throw new Error(`git ${words.join(" ")}: ${got.stderr}`);
  };
  let nth = 0;
  const fresh = () => {
    const clone = join(work, `run-${(nth += 1)}`);
    git(work, "clone", "--quiet", dir, clone);
    return { clone, runner: runnerAt(work, "main") };
  };
  const steps = stepsOf(text);
  const check = steps.findIndex((s) => s.name === checkStep);
  if (check < 0) throw new Error(`no step named ${checkStep}`);
  // the check step alone, with or without --ci, after whatever ran before it
  const checkAs = (clone, runner, line) => {
    const one = part(steps, check, check + 1);
    one[0] = { ...one[0], run: [line] };
    console.log(`\n$ ${line}`);
    const [seen] = runSteps(one, clone, runner);
    return seen;
  };
  const row = (name, seen, ok, what) => {
    console.log(`\nRUN ${name} | step ${seen.name} | exit ${seen.status} | ${ok ? "as expected" : `NOT ${what}`}`);
    if (!ok) red(`${name}: ${what}`, seen.out);
  };

  {
    const { clone, runner } = fresh();
    console.log(`the played runner's PATH: ${runner.env.PATH}`);
    const seen = runSteps(steps, clone, runner);
    const first = seen.find((s) => !s.ok);
    if (first) row("1 as printed", first, false, "green");
    else {
      const ran = seen.find((s) => s.name === checkStep);
      row("1 as printed", ran, true, "green");
      // at least one rule judged: the list names each rule with how it is checked
      console.log("\n$ gragas check --list");
      const listed = checkAs(clone, runner, "gragas check --list");
      row("1 rules listed", listed, listed.ok && lists(listed.out), "listing the planted rule as checked");
    }
  }
  {
    const { clone, runner } = fresh();
    plant(clone);
    git(clone, "add", "-A");
    git(clone, "commit", "--quiet", "-m", "a planted finding");
    const seen = runSteps(part(steps, 0, check + 1), clone, runner);
    const last = seen.at(-1);
    row("2 planted", last, last.name === checkStep && last.status === 1 && names(last.out), "the check step red, naming the rule");
  }
  {
    const { clone, runner } = fresh();
    const cut = stepsOf(without(text, fetchStep));
    const seen = runSteps(cut, clone, runner);
    const stopped = seen.find((s) => !s.ok);
    if (stopped && stopped.name !== checkStep) console.log(`\nthe job stops before its check, at step: ${stopped.name}`);
    const last = checkAs(clone, runner, "gragas check --ci");
    row("3 no fetch", last, last.status === 4 && last.out.includes("no rule was checked"), "ending 4, saying no rule was checked");
    const plain = checkAs(clone, runner, "gragas check");
    row("4 no fetch, without --ci", plain, plain.status === 0 && plain.out.includes("no rule was checked"), "ending 0, saying no rule was checked");
  }
  {
    const { clone, runner } = fresh();
    const before = runSteps(part(steps, 0, check), clone, runner);
    const stopped = before.find((s) => !s.ok);
    if (stopped) row("5 before the change", stopped, false, "green up to the check");
    console.log(`\nchanged one byte: ${changeAByte(join(runner.env.XDG_CACHE_HOME, "gragas", "releases"))}`);
    for (const line of ["gragas check --ci", "gragas check"]) {
      const seen = checkAs(clone, runner, line);
      row(`5 changed release, ${line}`, seen, refused(seen), "refused as a copy the lock does not stand for");
    }
  }
}
