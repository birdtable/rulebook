// The CI file init prints, played. The walk is a
// job itself, so it plays the runner: the file's own steps, in order, on a fresh
// clone with a fresh home and empty caches. It reads only the shape gragas
// writes, and a line outside that shape is an error.
import { spawnSync } from "node:child_process";
import {
  mkdirSync, mkdtempSync, readFileSync, writeFileSync,
} from "node:fs";
import { join } from "node:path";

export const workflowFile = ".github/workflows/gragas.yml";
export const checkStep = "check";
const branchExpression = /\$\{\{ (?:github\.base_ref \|\| )?github\.event\.repository\.default_branch \}\}/;

const plain = (v) => (v.startsWith('"') ? JSON.parse(v) : v.replace(/\s+#.*$/, ""));

export function stepsOf(text) {
  const lines = text.split("\n");
  const at = lines.indexOf("    steps:");
  if (at < 0) throw new Error("the file holds no steps");
  const steps = [];
  // the job's own env holds for every step
  steps.env = {};
  let inEnv = false;
  for (const line of lines.slice(0, at)) {
    const pair = /^ {6}([A-Z_]+): (.*)$/.exec(line);
    if (inEnv && pair) steps.env[pair[1]] = plain(pair[2]);
    else inEnv = line === "    env:";
  }
  let step, block;
  for (const line of lines.slice(at + 1)) {
    if (line === "") {
      step?.from.push(line);
      if (block === "run") step.run.push("");
      continue;
    }
    // a comment between two steps belongs to neither
    if (/^ {0,8}#/.test(line)) continue;
    if (line.startsWith("      - ")) {
      step = { env: {}, run: [], from: [line], at: lines.indexOf(line, (step?.at ?? at) + 1) };
      steps.push(step);
      block = "";
      const [, key, value] = /^ {6}- (name|uses|run): (.*)$/.exec(line) ?? [];
      if (!key) throw new Error(`a step begins: ${line}`);
      // init appends a linter's step with no name
      if (key !== "run") step[key] = plain(value);
      // the head of a block may end in a comment, which is no part of the commands
      else if (/^\|(\s+#.*)?$/.test(value)) block = "run";
      else step.run.push(plain(value));
      continue;
    }
    step.from.push(line);
    if (block === "run" && line.startsWith("          ")) step.run.push(line.slice(10));
    else if (block === "env" && line.startsWith("          ")) {
      const [, key, value] = /^ +([A-Z_]+): (.*)$/.exec(line) ?? [];
      if (!key) throw new Error(`an env line: ${line}`);
      step.env[key] = plain(value);
    } else if (step.uses && /^ {8}(with:| )/.test(line)) continue;
    else if (line === "        run: |") block = "run";
    else if (line === "        env:") block = "env";
    else if (/^ {8}run: [^|>]/.test(line)) step.run.push(plain(line.slice(13)));
    else if (line.startsWith("        if: ")) step.when = line.slice(12);
    else if (line.startsWith("        working-directory: ")) step.folder = plain(line.slice(27));
    else throw new Error(`a line the walk doesn't read: ${line}`);
  }
  for (const s of steps) if (!s.name && !s.uses) s.name = `run: ${s.run[0]}`;
  return steps;
}

// nextStep is the step init's --json names in next, as the words to run. The walk runs a git add of named paths
// and no other line; a path that is the whole folder would be a git add of everything, so it throws too.
export function nextStep(json) {
  const { next } = JSON.parse(json);
  if (typeof next !== "string" || next === "") throw new Error("init's --json names no next step");
  const paths = /^git add --((?: [A-Za-z0-9._\/@+-]+)+)$/.exec(next)?.[1].slice(1).split(" ");
  if (!paths || paths.some((p) => /^[.\/]+$/.test(p) || p.split("/").includes(".."))) throw new Error(`init's next step is no git add of named paths: ${next}`);
  return ["git", "add", "--", ...paths];
}

// without takes one step out of the file, by its name.
export function without(text, name) {
  const gone = stepsOf(text).find((s) => s.name === name);
  if (!gone) return null;
  const lines = text.split("\n");
  lines.splice(gone.at, gone.from.length);
  return lines.join("\n");
}

// A fresh runner: nothing of the walk's own environment but the image's PATH,
// without the folders the walk itself installed into: a broken install step must
// not pass on the walk's own binaries.
export function runnerAt(work, branch) {
  const walks = [join(process.env.HOME, ".local", "bin"), join(process.env.HOME, "go", "bin")];
  const job = process.env.RUNNER_TEMP;
  const made = (p) => walks.includes(p.replace(/\/$/, "")) || Boolean(job && p.startsWith(`${job}/`));
  const root = mkdtempSync(join(work, "runner-"));
  const under = (name) => {
    const path = join(root, name);
    mkdirSync(path);
    return path;
  };
  const env = {
    PATH: process.env.PATH.split(":").filter((p) => !made(p)).join(":"),
    LANG: "C.UTF-8",
    CI: "true",
    GITHUB_ACTIONS: "true",
    HOME: under("home"),
    RUNNER_TEMP: under("temp"),
    GOPATH: under("gopath"),
    GOMODCACHE: under("modcache"),
    GOCACHE: under("gocache"),
    GOLANGCI_LINT_CACHE: under("lintcache"),
    XDG_CACHE_HOME: under("cache"),
    npm_config_prefix: under("npm"),
    GITHUB_PATH: join(root, "path"),
    GITHUB_ENV: join(root, "env"),
  };
  env.PATH = `${env.npm_config_prefix}/bin:${env.PATH}`;
  writeFileSync(env.GITHUB_PATH, "");
  writeFileSync(env.GITHUB_ENV, "");
  return { env, branch, root };
}

export function runSteps(steps, checkout, runner) {
  let failed = false;
  const seen = [];
  for (const [i, step] of steps.entries()) {
    if (step.uses) continue; // the clone is the checkout
    const always = step.when === "${{ !cancelled() }}";
    const onRed = step.when === "${{ failure() }}";
    if (step.when && !always && !onRed) throw new Error(`a condition the walk doesn't read: ${step.when}`);
    if (onRed ? !failed : failed && !always) continue;
    const extra = {};
    for (const [key, value] of Object.entries(step.env)) {
      extra[key] = value.replace(branchExpression, runner.branch);
      if (extra[key].includes("${{")) throw new Error(`an expression the walk doesn't read: ${value}`);
    }
    for (const line of readFileSync(runner.env.GITHUB_ENV, "utf8").split("\n").filter(Boolean)) {
      if (!/^[A-Za-z_]\w*=/.test(line)) throw new Error(`a GITHUB_ENV line the walk doesn't read: ${line}`);
      const at = line.indexOf("=");
      extra[line.slice(0, at)] = line.slice(at + 1);
    }
    const added = readFileSync(runner.env.GITHUB_PATH, "utf8").split("\n").filter(Boolean).reverse();
    const script = join(runner.root, `step-${i}.sh`);
    writeFileSync(script, `${step.run.join("\n")}\n`);
    console.log(`\n### step: ${step.name}`);
    const got = spawnSync("bash", ["-e", script], {
      cwd: join(checkout, step.folder ?? ""),
      env: { ...runner.env, ...steps.env, ...extra, PATH: [...added, runner.env.PATH].join(":") },
      encoding: "utf8",
    });
    const out = `${got.stdout ?? ""}${got.stderr ?? ""}${got.error?.message ?? ""}`;
    console.log(out.trimEnd());
    console.log(`(exit ${got.status})`);
    failed ||= got.status !== 0;
    seen.push({ name: step.name, ok: got.status === 0, status: got.status, out });
  }
  return seen;
}
