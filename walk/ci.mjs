// The three runs of the CI file init prints. The walk is a
// job itself, so it plays the runner: the file's own steps, in order, on a fresh
// clone with a fresh home and empty caches. It reads only the shape gragas
// writes, and a line outside that shape is an error.
import { spawnSync } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

export const workflowFile = ".github/workflows/gragas.yml";
const checkStep = "gragas check";

const plain = (v) => (v.startsWith('"') ? JSON.parse(v) : v.replace(/\s+#.*$/, ""));

export function stepsOf(text) {
  const lines = text.split("\n");
  const at = lines.indexOf("    steps:");
  if (at < 0) throw new Error("the file holds no steps");
  const steps = [];
  let step, block;
  for (const line of lines.slice(at + 1)) {
    if (line === "") {
      step?.from.push(line);
      if (block === "run") step.run.push("");
      continue;
    }
    if (line.startsWith("      - ")) {
      step = { env: {}, run: [], from: [line], at: lines.indexOf(line, (step?.at ?? at) + 1) };
      steps.push(step);
      block = "";
      const [, key, value] = /^ {6}- (name|uses): (.*)$/.exec(line) ?? [];
      if (!key) throw new Error(`a step begins: ${line}`);
      step[key] = plain(value);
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
    else if (line.startsWith("        if: ")) step.when = line.slice(12);
    else if (line.startsWith("        working-directory: ")) step.folder = plain(line.slice(27));
    else throw new Error(`a line the walk doesn't read: ${line}`);
  }
  return steps;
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
  const root = mkdtempSync(join(work, "runner-"));
  const under = (name) => {
    const path = join(root, name);
    mkdirSync(path);
    return path;
  };
  const env = {
    PATH: process.env.PATH.split(":").filter((p) => !walks.includes(p.replace(/\/$/, ""))).join(":"),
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
      extra[key] = value.replace("${{ github.event.repository.default_branch }}", runner.branch);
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
      env: { ...runner.env, ...extra, PATH: [...added, runner.env.PATH].join(":") },
      encoding: "utf8",
    });
    const out = `${got.stdout ?? ""}${got.stderr ?? ""}${got.error?.message ?? ""}`;
    console.log(out.trimEnd());
    console.log(`(exit ${got.status})`);
    failed ||= got.status !== 0;
    seen.push({ name: step.name, ok: got.status === 0, out });
  }
  return seen;
}

// threeRuns plants each case on a branch of its own and reads each run by the
// names of its steps. `run` and `must` are the walk's; `red` keeps a finding.
export function threeRuns({ dir, work, text, linter, fault, run, must, red }) {
  const branch = run(["git", "branch", "--show-current"]).stdout.trim();
  const commit = (cwd, message) => {
    must(["git", "add", "-A"], cwd);
    const who = ["-c", "user.name=walk", "-c", "user.email=walk@example.com"];
    must(["git", ...who, "commit", "--quiet", "--allow-empty", "-m", message], cwd);
  };
  const base = join(work, "ci-base");
  must(["git", "clone", "--quiet", dir, base], work);
  mkdirSync(dirname(join(base, workflowFile)), { recursive: true });
  writeFileSync(join(base, workflowFile), text);
  commit(base, "the printed CI file");

  const cases = [
    { name: "a finding in the code", expect: linter, edit: (at) => cpSync(fault.src, join(at, fault.dst)) },
    {
      name: "the tool's line taken out",
      expect: checkStep,
      edit: (at) => {
        const cut = without(text, linter);
        if (cut === null) return false;
        writeFileSync(join(at, workflowFile), cut);
      },
    },
    { name: "neither", expect: null, edit: (at) => writeFileSync(join(at, "change.txt"), "a change\n") },
  ];
  for (const [n, c] of cases.entries()) {
    console.log(`\n## CI run ${n + 1}: ${c.name}`);
    const head = join(work, `ci-${n + 1}`);
    must(["git", "clone", "--quiet", base, head], work);
    must(["git", "switch", "--quiet", "--create", "change"], head);
    if (c.edit(head) === false) {
      red(`CI run ${n + 1}: the file holds no step "${linter}"`, text);
      continue;
    }
    commit(head, c.name);
    const checkout = join(work, `ci-${n + 1}-checkout`);
    must(["git", "clone", "--quiet", "--branch", "change", head, checkout], work);
    if (!existsSync(join(checkout, workflowFile))) throw new Error("the checkout holds no workflow");
    const seen = runSteps(stepsOf(readFileSync(join(checkout, workflowFile), "utf8")), checkout, runnerAt(work, branch));
    const of = (name) => seen.find((s) => s.name === name);
    // in run 1 check only has to have run; its end is not this run's question
    const free = n === 0 ? checkStep : null;
    const other = seen.filter((s) => !s.ok && s.name !== c.expect && s.name !== free);
    for (const s of other) red(`CI run ${n + 1} proves nothing: "${s.name}" is red`, s.out);
    if (!of(checkStep)) red(`CI run ${n + 1}: "gragas check" did not run`);
    if (c.expect && of(c.expect)?.ok !== false) {
      red(`CI run ${n + 1}: "${c.expect}" is not red: a red tool passed, report it at once`, of(c.expect)?.out ?? "the step did not run");
    }
  }
}
