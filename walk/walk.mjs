// The walk from nothing for the made-up samples: from an empty folder to a red
// linter line and its reason, then back to green. HOSTED ONLY: it approves
// plugins. Linux only.
//   node walk.mjs <web|cli|goparts|astro|mixed|mono|old> <gragas version> <release source> <rulebook> <empty folder>
// Every line added to the project is init's own text, at init's own place.
// A place a program can't follow is a red step that names the line.
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { threeRuns, workflowFile } from "./ci.mjs";
import { plain } from "./announced.mjs";

if (process.env.GITHUB_ACTIONS !== "true") {
  console.error("walk: hosted runs only, it approves plugins");
  process.exit(2);
}

// The log is a pipe, and process.exit drops what a pipe has not taken yet.
process.stdout._handle?.setBlocking(true);

// golangci-lint as init prints it: without --config its own defaults are tried
const presetLint = ["golangci-lint", "run", "--config", ".gragas/presets/golangci-lint/.golangci.yml"];
const goLint = {
  rule: "go.errors.1",
  entry: "errcheck",
  configs: [".golangci.yml", ".golangci.yaml"],
  // one more name under the file's own disable list, when it has one
  off: (text) => (/^ {2}disable:\s*$/m.test(text) ? text.replace(/^( {2}disable:\s*)$/m, "$1\n    - errcheck") : null),
};
goLint.linter = "golangci-lint";
const bothLint = "pnpm exec eslint . && golangci-lint run ./...";

const samples = {
  web: {
    make: [["pnpm", "init"], ["pnpm", "add", "react", "react-dom"], ["pnpm", "add", "-D", "typescript", "@types/react"]],
    source: [["src", "src"], ["tsconfig.json", "tsconfig.json"]],
    fault: ["fault.tsx", "src/counter.tsx"],
    kinds: "web-app",
    parts: "code,ts,web,react",
    linter: "eslint",
    lint: ["pnpm", "exec", "eslint", "."],
    rule: "react.lint.1",
    entry: "react-hooks/rules-of-hooks",
    configs: ["eslint.config.js", "eslint.config.mjs", "eslint.config.ts"],
    // a block whose paths are a function, so the setting can't be read whole
    computed: (text) => insertBeforeLast(text, /^\s*\]\)?;?\s*$/, '  { files: [(path) => path.endsWith("counter.tsx")], rules: { "react-hooks/rules-of-hooks": "off" } },'),
    // one more entry at the end of the exported list
    off: (text) => insertBeforeLast(text, /^\s*\]\)?;?\s*$/, '  { rules: { "react-hooks/rules-of-hooks": "off" } },'),
  },
  astro: {
    make: [["pnpm", "init"], ["pnpm", "add", "astro"], ["pnpm", "add", "-D", "typescript"]],
    source: [["src", "src"], ["astro.config.mjs", "astro.config.mjs"], ["tsconfig.json", "tsconfig.json"]],
    fault: ["fault.ts", "src/hours.ts"],
    kinds: "site",
    linter: "eslint",
    lint: ["pnpm", "exec", "eslint", "."],
    // a rule of TypeScript's until the book binds one of Astro's own (astro.lint.1)
    rule: "ts.type-safety.1",
    entry: "@typescript-eslint/no-explicit-any",
    configs: ["eslint.config.js", "eslint.config.mjs", "eslint.config.ts"],
    off: (text) => insertBeforeLast(text, /^\s*\]\)?;?\s*$/, '  { rules: { "@typescript-eslint/no-explicit-any": "off" } },'),
  },
  // no Taskfile.yml: cli does not follow the gates, so none is asked of it
  cli: {
    make: [["go", "mod", "init", "example.com/count"]],
    source: [["main.go", "main.go"]],
    fault: ["fault.go", "fault.go"],
    kinds: "cli",
    parts: "code,go,cli",
    lint: presetLint,
    ...goLint,
  },
  // a Go project that follows the general parts, and no part of a program
  goparts: {
    folder: "cli",
    make: [["go", "mod", "init", "example.com/count"]],
    source: [["main.go", "main.go"]],
    fault: ["fault.go", "fault.go"],
    kinds: "cli",
    parts: "go,code,gates,supply,tests",
    lint: presetLint,
    ...goLint,
  },
  // a Go project with linter settings of its own and findings from before
  old: {
    make: [["go", "mod", "init", "example.com/count"]],
    source: [["main.go", "main.go"], ["old.go", "old.go"], [".golangci.yml", ".golangci.yml"]],
    fault: ["fault.go", "fault.go"],
    kinds: "cli",
    lint: ["golangci-lint", "run"],
    // the file that holds the old findings, and the settings file that stays
    old: "old.go",
    own: ".golangci.yml",
    ...goLint,
  },
  // two languages under one pin: a Go service and a TypeScript web part
  mixed: {
    make: [["go", "mod", "init", "example.com/walk"], ["pnpm", "init"], ["pnpm", "add", "react", "react-dom"], ["pnpm", "add", "-D", "typescript", "@types/react"]],
    source: [["server", "server"], ["web", "web"], ["tsconfig.json", "tsconfig.json"]],
    fault: ["fault.go", "server/fault.go"],
    kinds: "service,web-app",
    lint: bothLint,
    ...goLint,
  },
  // two packages, each narrowing the pin's parts by its own manifest; the fault lies in the deeper one
  mono: {
    make: [["go", "mod", "init", "example.com/walk"], ["pnpm", "init"], ["pnpm", "add", "-D", "typescript", "@types/react"]],
    source: [["packages", "packages"], ["pnpm-workspace.yaml", "pnpm-workspace.yaml"], ["tsconfig.json", "tsconfig.json"]],
    after: [["pnpm", "install"]],
    fault: ["fault.go", "packages/libs/count/fault.go"],
    kinds: "service,web-app",
    parts: "code,ts,go,web,react",
    lint: bothLint,
    // the Go package leaves the web parts out and holds no web file: a row, no reason
    leftOut: { folder: "packages/libs/count", part: "web" },
    ...goLint,
  },
};

const [which, version, from, rulebook, target] = process.argv.slice(2);
const sample = samples[which];
if (!sample || !/^\d+\.\d+\.\d+$/.test(version ?? "") || !from || !rulebook || !target) {
  console.error("usage: walk.mjs <web|cli|goparts|astro|mixed|mono|old> <version> <release source> <rulebook> <folder>");
  process.exit(2);
}

// the release this walk is of; another one, or another gragas, ends it
const wanted = "7.0.0";
console.log(`walk of ${rulebook} ${wanted} with gragas ${version}`);
const dir = resolve(target);
const work = `${dir}-work`;
const report = `${dir}-findings.md`;
mkdirSync(dir, { recursive: true });
mkdirSync(work, { recursive: true });
if (readdirSync(dir).length > 0) throw new Error(`${dir} is not empty`);
writeFileSync(report, "# Red steps, and what a person saw\n\n");

const bin = join(process.env.HOME, ".local", "bin");
// A person's machine is not CI: gragas holds a check to more there. A step that stands for CI says so itself.
const person = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CI$|GITHUB_|RUNNER_)/.test(name)));
const env = { ...person, VERSION: version, PATH: [bin, join(process.env.HOME, "go", "bin"), process.env.PATH].join(delimiter) };
const reds = [];
let now = "";

const namesFault = (out) => out.includes(sample.rule) || out.includes(sample.entry.split("/").pop());
const step = (name) => {
  now = name;
  console.log(`\n## ${name}`);
};

// Gaps already known, by their exact words and the job they show in. A red of
// these words is printed as KNOWN and fails nothing; one that no longer shows
// up is red, and its row goes. K1: init's pnpm line for ast-grep ends on
// ignored builds. K2: init gives no CI file to a project with no workflow.
// K2 is held to the place init gives a ci line, not to its sentence.
// K3: actionlint's hook line ends 1, and zizmor's 3, in a project with no
// workflow yet, so the commit is refused; a person who puts the CI file in first gets through.
const noCiLine = "init gives the ci lines no file a person has: they stand in the docs page's workflow";
const noCiPlace = "no CI gragas knows is set up here";
const k2 = [[noCiLine, "K2"], ["init prints no whole CI file", "K2"]];
const known = {
  web: [...k2, ["failed: pnpm add --save-dev --save-exact @ast-grep/cli@0.51.0", "K1"]],
  cli: [...k2],
  goparts: [...k2, ["actionlint's hook line refuses a project with no workflow", "K3"], ["zizmor's hook line refuses a project with no workflow", "K3"]],
};
const unseen = [...(known[which] ?? [])];
let met = 0;

// A red step is kept and the walk goes on, so one run shows every gap. The
// word match on "next step" is rough: a person reads each line of the list.
const red = (what, seen = "") => {
  const at = unseen.findIndex(([words]) => words === what);
  if (at >= 0) {
    const [[, ticket]] = unseen.splice(at, 1);
    met += 1;
    console.log(`KNOWN (${ticket}): ${what}`);
    appendFileSync(report, `- KNOWN (${ticket}) ${now}: ${what}\n`);
    return;
  }
  reds.push(`${now}: ${what}`);
  console.log(`RED: ${what}`);
  const says = /(^|\n)\s*(next|fix)\b|add to |\brun `|\btry /i.test(seen);
  appendFileSync(report, `- ${now}: ${what}${says ? "" : " [FINDING: no next step seen in the message]"}\n`);
  if (seen.trim()) appendFileSync(report, `\n\`\`\`text\n${seen.trim()}\n\`\`\`\n\n`);
};

// run takes the words of a command, or one shell line as printed.
const run = (command, cwd = dir, extra = {}) => {
  const shell = typeof command === "string";
  console.log(`$ ${shell ? command : command.join(" ")}`);
  const opts = { cwd, env: { ...env, ...extra }, encoding: "utf8", shell };
  const got = shell ? spawnSync(command, opts) : spawnSync(command[0], command.slice(1), opts);
  const out = `${got.stdout ?? ""}${got.stderr ?? ""}${got.error?.message ?? ""}`;
  if (out.trim()) console.log(out.trimEnd());
  console.log(`(exit ${got.status})`);
  return { ok: got.status === 0, status: got.status, out, stdout: got.stdout ?? "" };
};
const must = (command, cwd) => {
  const got = run(command, cwd);
  if (!got.ok) red(`failed: ${typeof command === "string" ? command : command.join(" ")}`, got.out);
  return got;
};
// Every run without --apply that shows its plan ends as declined: exit 6 and this line, and nothing else is one.
const dryRun = (got) => got.status === 6 && got.out.includes("This was a dry run and nothing was changed. Add --apply to make these changes.");
const commit = (message) => {
  must(["git", "add", "-A"]);
  return run(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "-m", message]);
};

function insertBeforeLast(text, pattern, line) {
  const lines = text.split("\n");
  const at = lines.findLastIndex((l) => pattern.test(l));
  if (at < 0) return null;
  lines.splice(at, 0, line);
  return lines.join("\n");
}

// The last release and the walked gragas answer on the same folder: same exit code, same findings.
const answer = (program, cwd) => {
  const got = run([program, "check", "--json"], cwd);
  try {
    const doc = JSON.parse(got.stdout);
    const body = doc.data ?? doc;
    if (!Array.isArray(body.findings)) throw new Error("no list of findings");
    const { word, findings, exempt, not_checked, not_judged, suppressed } = plain(body, program);
    return { status: got.status, said: JSON.stringify({ word, findings, exempt, not_checked, not_judged, suppressed }, null, 2) };
  } catch (e) {
    red(`check --json can't be read: ${e.message}`, got.out);
    return { status: got.status, said: got.out };
  }
};
const same = (label, cwd) => {
  const before = answer(process.env.GRAGAS_OLD, cwd);
  const after = answer("gragas", cwd);
  console.log(`SAME ${which} | ${label} | v0.12.0 ${before.status} | walked ${after.status} | findings ${before.said === after.said ? "equal" : "differ"}`);
  if (before.status !== after.status) red(`${label}: exit ${after.status} where v0.12.0 ends ${before.status}`);
  if (before.said !== after.said) red(`${label}: other findings than v0.12.0`, `v0.12.0:\n${before.said}\nwalked:\n${after.said}`);
};

// A step 2 or 3 that fails ends the walk: what follows would only repeat it.
const later = [
  "step 3: follow the rulebook", "step 5: trust the plugins",
  "step 6: the lines init prints", "step 6c: the CI file init prints, three runs", "step 7: the fault goes red", "step 7b: the hook refuses the commit",
  "step 8: the reason", "step 9: the project sees itself", "step 9b: the rule switched off", "step 9e: the part a folder leaves out (mono)",
  "step 9f: a package answers for itself (mono)",
  "step 9c: a setting not read whole (web)", "step 9d: a cut history in CI (web)",
  "step 10: mended, all green",
];
const end = () => {
  const left = later.slice(later.indexOf(now) + 1);
  const tail = [
    ...left.map((name) => `not walked: ${name}`),
    "Lines a person adds: not counted, the walk ended before them.",
    `Red steps: ${reds.length}.`,
  ].join("\n");
  console.log(`\n${tail}\nfindings: ${report}`);
  appendFileSync(report, `\n${tail}\n`);
  process.exit(1);
};

step("step 1: make the project");
must(["git", "init", "--quiet"]);
for (const command of sample.make) must(command);
const here = join(import.meta.dirname, "samples", sample.folder ?? which);
for (const [src, dst] of sample.source) cpSync(join(here, src), join(dir, dst), { recursive: true });
// a project on GitHub has a workflow of its own, and init names a CI only by one;
// goparts stays without
if (which !== "goparts") {
  mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
  cpSync(join(import.meta.dirname, "sample-ci.yml"), join(dir, ".github", "workflows", "ci.yml"));
}
// goparts follows the gates, so it has the tiers they ask for, as its owner would write them
if (which === "goparts") {
  for (const [src, dst] of [["goparts-Taskfile.yml", "Taskfile.yml"], ["goparts-hooks", "hooks"], ["goparts-main_test.go", "main_test.go"]])
    cpSync(join(import.meta.dirname, src), join(dir, dst), { recursive: true });
}
for (const command of sample.after ?? []) must(command);
writeFileSync(join(dir, ".gitignore"), "node_modules/\n");
if (!commit("the project").ok) red("the first commit failed");

// These are the lines of the README's Install section for Linux, word for word.
step("step 2: get gragas");
const release = "https://github.com/birdtable/gragas/releases/download/v${VERSION}";
for (const line of [
  `curl -fsSLO "${release}/gragas_\${VERSION}_linux_amd64.tar.gz"`,
  `curl -fsSLO "${release}/checksums.txt"`,
  // one command, so that a wrong sum installs nothing when the lines are pasted
  [
    "sha256sum --check --ignore-missing checksums.txt &&",
    '  tar -xzf "gragas_${VERSION}_linux_amd64.tar.gz" &&',
    '  install -D "gragas_${VERSION}_linux_amd64/gragas" "$HOME/.local/bin/gragas"',
  ].join("\n"),
].filter(() => !process.env.GRAGAS_BUILT)) {
  if (!must(line, work).ok) end();
}
// a trial of an unreleased gragas: the build stands where the README installs the release
if (process.env.GRAGAS_BUILT) must('install -D "$GRAGAS_BUILT" "$HOME/.local/bin/gragas"', work);
const built = must("gragas version", work);
if (!built.out.split(/[^0-9.a-z-]+/i).some((word) => word === version || word === `v${version}` || (process.env.GRAGAS_BUILT && word.endsWith(process.env.WALK_HEAD.slice(0, 12))))) {
  red(`another gragas than ${version}`, built.out);
  end();
}

// The README says gragas does not look for git on PATH: a person names it in the settings file.
const git = run("command -v git").stdout.trim();
if (!git) red("no git on this runner to name");
const settings = join(process.env.XDG_CONFIG_HOME || join(process.env.HOME, ".config"), "gragas", "settings.yaml");
mkdirSync(dirname(settings), { recursive: true });
writeFileSync(settings, `version: 1\nprograms:\n  git: ${git}\n`);
console.log(`added by hand: ${settings} names git as ${git}`);

step("step 3: follow the rulebook");
// --kind answers the question a person at a terminal is asked first.
const init = ["gragas", "init", "--kind", "project", "--from", from, "--rulebook", rulebook, "--version", wanted, "--kinds", sample.kinds];
if (sample.parts) init.push("--parts", sample.parts);
// The rulebook's README: the run without --apply shows the plan, and where the release's plugins are not
// approved it prints the line that shows them. That line ends on the one that records the approval.
let plan = run(init);
const shows = new RegExp(`gragas plugin approve --from \\S+ --version ${wanted.replaceAll(".", "\\.")}\\s+(?:\\\\\\s+)?--content-hash (t2:[0-9a-f]{64})`);
const hash = shows.exec(plan.out)?.[1];
if (hash) {
  const trust = ["gragas", "plugin", "approve", "--from", from, "--version", wanted, "--content-hash", hash];
  const shown = must(trust);
  const digest = /--digest (sha256:[0-9a-f]{64}) --apply/.exec(shown.out)?.[1];
  if (!digest) {
    red("plugin approve prints no line that records the approval", shown.out);
    end();
  }
  if (!must([...trust, "--digest", digest, "--apply"]).ok) end();
  plan = run(init);
}
else console.log("init printed no approval line");
// The person takes the line the plan prints with --apply.
const taken = /^\s+(gragas init [A-Za-z0-9 ._:\/=-]+ --apply)$/m.exec(plan.out)?.[1];
if (!dryRun(plan) || !taken) {
  red(`init shows no whole plan with its apply line (exit ${plan.status}): ${init.join(" ")}`, plan.out);
  end();
}
// A tool that runs only behind the network block says which line turns it on; a person adds it.
if (plan.out.includes("write sandbox: netblock in ")) {
  appendFileSync(settings, "sandbox: netblock\n");
  console.log(`added by hand: sandbox: netblock in ${settings}`);
}
// The same project twice, each copy set up by one gragas alone: init, then the
// git add line init prints, typed as printed, then check; then check after git add -A.
if (process.env.GRAGAS_OLD) {
  const pair = [["gragas walked", "gragas"], ["v0.12.0", process.env.GRAGAS_OLD]].map(([name, program], i) => {
    const copy = `${dir}-pair-${i}`;
    cpSync(dir, copy, { recursive: true, verbatimSymlinks: true });
    console.log(`\npair, ${name}, in ${copy}`);
    const does = (...words) => run([program, ...words], copy);
    const set = does(...taken.split(" ").slice(1));
    const printed = /^[ \t]*(git add -- .+)$/m.exec(set.out)?.[1];
    if (!printed) red(`pair: ${name}: init prints no git add line`, set.out);
    else if (!run(printed, copy).ok) red(`pair: ${name}: the printed git add line fails`, printed);
    does("fetch", "--apply");
    const shown = does("plugin", "approve", "--from-lock");
    const digest = /--digest (sha256:[0-9a-f]{64}) --apply/.exec(shown.out)?.[1];
    if (digest) does("plugin", "approve", "--from-lock", "--digest", digest, "--apply");
    const first = does("check");
    run(["git", "add", "-A"], copy);
    return { name, copy, init: set.status, first: first.status, added: does("check").status };
  });
  console.log("\nPAIR (exit codes) project, gragas, init, check after the printed git add, check after git add -A");
  for (const c of pair) console.log(`PAIR ${which} | ${c.name} | ${c.init} | ${c.first} | ${c.added}`);
  for (const row of ["init", "first", "added"])
    if (pair[0][row] !== pair[1][row]) red(`pair: ${row} ends ${pair[0][row]} where v0.12.0 ends ${pair[1][row]}`);
  // the project v0.12.0 set up, as it is, answered by both
  same("a project v0.12.0 set up", pair[1].copy);
}
const applied = must([...taken.split(" "), "--json"]);
if (!applied.ok) end();
const pinned = JSON.parse(readFileSync(join(dir, ".gragas", "pin.json"), "utf8")).version;
console.log(`the project pins ${rulebook} ${pinned}`);
if (pinned !== wanted) {
  red(`another release than ${wanted}`, `pinned ${pinned}`);
  end();
}
if (!must(["gragas", "fetch", "--apply"]).ok) end();
let wiring = [];
let whole = [];
try {
  wiring = JSON.parse(applied.stdout).data.lines;
  if (!Array.isArray(wiring)) throw new Error("data.lines is no list");
  whole = JSON.parse(applied.stdout).data.files ?? [];
} catch (e) {
  red(`init's --json holds no wiring lines: ${e.message}`, applied.out);
  end();
}

// Without --apply the command shows the plugins and prints the line that records the approval; a person types that line.
const approve = (cwd) => {
  const shown = must(["gragas", "plugin", "approve", "--from-lock"], cwd);
  const line = /gragas plugin approve --from-lock --digest (sha256:[0-9a-f]{64}) --apply/;
  const digest = line.exec(shown.out)?.[1];
  // where all is approved no line is printed; the CI file's line is read on a machine that has approved nothing
  const fresh = digest ?? line.exec(run(["gragas", "plugin", "approve", "--from-lock"], cwd, { XDG_STATE_HOME: join(work, "fresh-state") }).out)?.[1];
  if (fresh) writeFileSync(join(work, "digest"), fresh);
  if (digest) {
    must(["gragas", "plugin", "approve", "--from-lock", "--digest", digest, "--apply"], cwd);
  }
  else if (shown.ok && !/already approved/.test(shown.out)) red("plugin approve prints no line that records the approval", shown.out);
};

step("step 5: trust the plugins");
approve(dir);

step("step 6: the lines init prints");
const files = new Set();
let toAdd = 0;
// the tools a person installs outside the project, for the tools file
const outside = [];
const aside = "<folder-outside-the-project>";
let unnamed = 0;
// how: line at the end, head as the very first line, first after a #! line
const put = (file, how, text) => {
  const path = join(dir, file);
  const old = existsSync(path) ? readFileSync(path, "utf8") : "";
  const lines = old === "" ? [] : old.replace(/\n$/, "").split("\n");
  const at = how === "head" ? 0 : how === "first" ? (lines[0]?.startsWith("#!") ? 1 : 0) : lines.length;
  lines.splice(at, 0, text);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`);
  console.log(`added to ${file} (${how}): ${text}`);
};
const setAt = (file, pointer, how, value) => {
  const path = join(dir, file);
  const doc = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  const keys = pointer.slice(1).split("/").map((k) => k.replaceAll("~1", "/").replaceAll("~0", "~"));
  const last = keys.pop();
  const holder = keys.reduce((o, k) => (o[k] ??= {}), doc);
  if (how === "entry") (holder[last] ??= []).push(value);
  else holder[last] = value;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`);
  console.log(`set in ${file} at ${pointer}: ${value}`);
};
// the files init prints whole are saved as printed, and their lines not added twice
const saved = new Set();
for (const f of whole) {
  if (!f.text) {
    // no whole file is fine where lines with a place make it
    if (!wiring.some((l) => l.place?.file === f.file)) red(`no whole ${f.file}`, f.unknown ?? "no reason given");
    else console.log(`no whole ${f.file}, made from its lines: ${f.unknown ?? "no reason given"}`);
    continue;
  }
  if (existsSync(join(dir, f.file))) continue;
  mkdirSync(dirname(join(dir, f.file)), { recursive: true });
  writeFileSync(join(dir, f.file), f.text);
  if (f.executable) chmodSync(join(dir, f.file), 0o755);
  saved.add(f.file);
  console.log(`saved whole: ${f.file}${f.note ? ` (${f.note})` : ""}`);
}
const ciLines = [];
const exported = {};
for (const line of wiring) {
  const { kind, text, where, place } = line;
  if (saved.has(place?.file)) continue;
  const named = `${kind} line "${text}" (goes in: ${where})`;
  // a person picks the folder; the settings line is written to the tools file
  if (text.includes(aside)) {
    const root = join(process.env.HOME, "walk-tools");
    const tool = /^(\S+@[\d.]+): <folder-outside-the-project>\/(.+)$/.exec(text);
    if (tool) outside.push([tool[1], join(root, tool[2])]);
    else must(text.replaceAll(aside, root), process.env.HOME);
    continue;
  }
  if (kind === "run") continue; // how a person runs a tool: nothing to add
  if (line.optional) {
    console.log(`optional, left out: ${named}`);
    continue;
  }
  const newCi = place?.new && place.file === ".github/workflows/gragas.yml";
  if (kind === "ci" && (newCi || place?.unknown === noCiPlace)) {
    ciLines.push(text);
    // the env gragas names beside a line has to stand in that workflow too
    const env = /GRAGAS_BASE_REF: origin\/\$\{\{.*?\}\}/.exec(where)?.[0];
    if (env) ciLines.push(env);
    continue;
  }
  if (!place || place.unknown || (!place.file && place.how !== "command" && place.how !== "words")) {
    unnamed += 1;
    red(`no place for the ${named}`, place?.unknown ?? "the line holds no place");
    continue;
  }
  if (place.how === "command") {
    if (text.startsWith("run the program ")) red(`a program can't follow the ${named}`, text);
    else {
      const got = must(text);
      // pnpm stops at a build script nobody has decided on: a person decides, here against it, and tries ast-grep
      if (!got.ok && got.out.includes("ERR_PNPM_IGNORED_BUILDS")) {
        run(["pnpm", "approve-builds", "!@ast-grep/cli"]);
        if (text.includes("@ast-grep/cli")) run(["node_modules/.bin/ast-grep", "--version"]);
      }
    }
    continue;
  }
  if (place.how === "words") continue; // part of the command line: the tool's hook line holds them
  toAdd += 1;
  const { how, file, at } = place;
  if (how === "line" || how === "head" || how === "first") put(file, how, text);
  else if ((how === "value" || how === "entry") && (file.endsWith(".json") || (place.new && file.endsWith(".jsonc")))) setAt(file, at, how, text);
  // a file that is not there yet, written as its place says
  else if (how === "entry" && place.new && /\.ya?ml$/.test(file) && /^\/[^/]+$/.test(at) && !existsSync(join(dir, file))) put(file, "line", `${at.slice(1)}:\n  - ${text}`);
  else if (how === "import" && place.new) put(file, "head", text);
  else if (how === "exported" && place.new) (exported[file] ??= []).push(text.replace(/,$/, ""));
  else {
    unnamed += 1;
    toAdd -= 1;
    red(`the walk can't write the ${named}: it edits JSON and whole lines only`, `${how} ${file} ${at ?? ""}: ${text}`);
    continue;
  }
  if (place.executable) chmodSync(join(dir, file), 0o755);
  files.add(file);
}
for (const [file, entries] of Object.entries(exported)) put(file, "line", `\nexport default [\n  ${entries.join(",\n  ")},\n];`);
if (ciLines.length) {
  const docs = join(import.meta.dirname, { web: "ci-node.yml", cli: "ci-go.yml", goparts: "ci-goparts.yml" }[which] ?? "none");
  const held = existsSync(docs) ? readFileSync(docs, "utf8") : "";
  // a whole line, alone or as a step's run: a comment or a longer command does not count
  const lines = new Set(held.split("\n").map((l) => l.trim().replace(/^- run: /, "")));
  const bare = (l) => l.replace(/sha256:[0-9a-f]{64}/, "");
  const has = new Set([...lines].map(bare));
  const lacking = ciLines.filter((l) => !l.startsWith("GRAGAS_BASE_REF") && !has.has(bare(l)));
  for (const text of lacking) red(`the docs page's workflow lacks the ci line "${text}"`);
  // a user adds what init prints to the CI file they took from the page
  // where no CI is set up init names no CI step for these two, and check asks
  // for one, followed through no task: the step holds the hook line init prints
  const steps = wiring.filter((l) => l.kind === "hook" && (l.tool === "actionlint" || l.tool === "zizmor")).map((l) => l.text).filter((t) => !has.has(bare(t)));
  writeFileSync(join(work, "ci-lines"), [...new Set([...lacking, ...steps])].map((l) => `      - run: ${l}\n`).join(""));
  red(noCiLine, ciLines.join("\n"));
}
// The install lines say it too: gragas starts no program below the project, so a person installs each
// tool once more, outside it, and names it. The tools file holds for every project, a clone too.
const binary = { eslint: ["eslint", "eslint"], tsc: ["tsc", "typescript"], "ast-grep": ["ast-grep", "@ast-grep/cli"], "markdownlint-cli2": ["markdownlint-cli2", "markdownlint-cli2"] };
// The release's three tools a runner holds already, outside the project: a person names each in the tools file.
const held = { actionlint: "1.7.12", zizmor: "1.32.0", agnix: "0.62.0" };
for (const [tool, version] of Object.entries(held)) {
  if (!wiring.some((l) => l.tool === tool)) continue;
  const found = process.env.PATH.split(":").map((d) => join(d, tool)).find(existsSync);
  if (found) outside.push([`${tool}@${version}`, found]);
  else red(`the walk holds no ${tool} outside the project`);
}
for (const line of wiring) {
  if (held[line.tool] || line.kind !== "install" || !line.where.includes("install one outside it too")) continue;
  if (outside.some(([key]) => key.startsWith(`${line.tool}@`))) continue;
  const goTool = /^go install \S+@v([\d.]+)$/.exec(line.text);
  if (goTool) {
    outside.push([`${line.tool}@${goTool[1]}`, join(process.env.HOME, "go", "bin", line.tool)]);
    continue;
  }
  const [program, pkg] = binary[line.tool] ?? [];
  const found = pkg && new RegExp(` ${pkg}@([\\d.]+)`).exec(line.text);
  if (!found) {
    red(`the walk can't install ${line.tool} outside the project`, line.text);
    continue;
  }
  const own = join(process.env.HOME, "walk-tools", line.tool);
  // the program alone, as docs/settings.md says: its plugins stay in the project
  must(`npm install --prefix ${own} ${pkg}@${found[1]}`, process.env.HOME);
  outside.push([`${line.tool}@${found[1]}`, join(own, "node_modules", ".bin", program)]);
}
if (outside.length) {
  const toolsFile = join(dirname(settings), "tools.yaml");
  writeFileSync(toolsFile, `version: 1\ntools:\n${outside.map(([key, path]) => `  ${key}: ${path}\n`).join("")}`);
  console.log(`added by hand: ${toolsFile}\n${readFileSync(toolsFile, "utf8")}`);
}
// A person reads the text plan too: it names config lines that --json leaves out.
const byText = /^ {2}(\S+) needs a line, which gragas never writes: (.+?),? goes in (.+)$/gm;
// a line worded another way must not be passed over in silence
const named = plan.out.split("needs a line, which gragas never writes").length - 1;
const read = [...plan.out.matchAll(byText)].length;
if (read < named) red(`the walk reads ${read} of the ${named} lines the text plan names`, plan.out);
for (const [, tool, text, where] of plan.out.matchAll(byText)) {
  const import_ = /^a line among the imports at the top of (\S+?),?(?: |$)/.exec(where)?.[1];
  const entry = /^an entry of the list (\S+) exports/.exec(where)?.[1];
  const keyed = /^(?:an entry of the list|the value) at \/\S+ in (\S+?)(?:,|$)/.exec(where)?.[1];
  const file = import_ ?? entry ?? keyed;
  if (wiring.some((l) => l.place?.file === file && l.text.replace(/,$/, "") === text)) continue;
  red(`--json holds no line for ${tool}, the text plan names it`, `${text} goes in ${where}`);
}
// goparts keeps its hooks in the repository, and git reads them only once the
// person says so: after init, since the format line names a file init places
if (which === "goparts") must(["git", "config", "core.hooksPath", "hooks"]);
const lint = () => run(sample.lint);
// init prints no whole CI file for these (K2): a user takes the docs page's, with
// the tools' own steps, before committing
// goparts first as a person who sets up the hooks before any CI file meets it
if (which === "goparts") {
  for (const tool of ["actionlint", "zizmor"]) {
    const hook = wiring.find((l) => l.tool === tool && l.kind === "hook")?.text;
    if (!hook) red(`init prints no hook line for ${tool}`);
    else {
      const got = run(hook);
      if (!got.ok) red(`${tool}'s hook line refuses a project with no workflow`, got.out);
    }
  }
}
// Before the page's workflow goes in: (a) no
// workflow at all has to be green; (c) init's own CI lines as the only workflow
// are printed beside the last release's answer, and count for nothing.
{
  const flows = join(dir, ".github", "workflows");
  const held = join(work, "flows");
  const had = existsSync(flows);
  if (had) renameSync(flows, held);
  console.log("a without git add, no term: the placed files not yet tracked");
  run(["gragas", "check"]);
  if (process.env.GRAGAS_OLD) {
    console.log("a without git add, the last release on the same project:");
    run([process.env.GRAGAS_OLD, "check"]);
  }
  must(["git", "add", "-A"]);
  console.log("TERM a: no workflow at all, after git add -A");
  const none = run(["gragas", "check"]);
  if (!none.ok) red("a: a project with no workflow is not green", none.out);
  console.log("c, no term: init's own CI lines as the only workflow");
  mkdirSync(flows, { recursive: true });
  const base = existsSync(join(held, "ci.yml")) ? join(held, "ci.yml") : join(import.meta.dirname, "sample-ci.yml");
  let text = readFileSync(base, "utf8") + ciLines.filter((l) => !l.startsWith("GRAGAS_BASE_REF")).map((l) => `      - run: ${l}\n`).join("");
  if (existsSync(join(work, "digest"))) text = text.replace(/--digest sha256:[0-9a-f]{64}/, `--digest ${readFileSync(join(work, "digest"), "utf8")}`);
  writeFileSync(join(flows, "ci.yml"), text);
  console.log(text);
  console.log("c, the gragas walked:");
  run(["gragas", "check"]);
  // beside a build not yet released, the last release answers on the same project
  if (process.env.GRAGAS_OLD) {
    console.log("c, the last release on the same project:");
    run([process.env.GRAGAS_OLD, "check"]);
  }
  rmSync(flows, { recursive: true });
  if (had) renameSync(held, flows);
}
mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
cpSync(join(import.meta.dirname, { web: "ci-node.yml", cli: "ci-go.yml", goparts: "ci-goparts.yml" }[which]), join(dir, ".github", "workflows", "ci.yml"));
if (existsSync(join(dir, ".github", "workflows", "ci.yml")) && existsSync(join(work, "ci-lines"))) appendFileSync(join(dir, ".github", "workflows", "ci.yml"), readFileSync(join(work, "ci-lines"), "utf8"));
if (existsSync(join(dir, ".github", "workflows", "ci.yml")) && existsSync(join(work, "digest"))) {
  const ci = join(dir, ".github", "workflows", "ci.yml");
  writeFileSync(ci, readFileSync(ci, "utf8").replace(/--digest sha256:[0-9a-f]{64}/, `--digest ${readFileSync(join(work, "digest"), "utf8")}`));
}
if (sample.old) {
  // without this the green below says nothing: the old code must hold findings
  const found = run(["golangci-lint", "run", "--no-config", "--default=none", "--enable=errcheck"]);
  if (found.status !== 1 || !found.out.includes(sample.old)) red(`${sample.old} holds no finding to start from`, found.out);
  const now = readFileSync(join(dir, sample.own), "utf8");
  const had = readFileSync(join(import.meta.dirname, "samples", which, sample.own), "utf8");
  const gone = had.split("\n").filter((l) => l.trim() && !now.includes(l));
  if (gone.length) red(`lines of the project's own ${sample.own} are gone`, gone.join("\n"));
}
console.log("TERM b: the docs page's workflow is in");
const checked = run(["gragas", "check"]);
if (!checked.ok) red("b: check with the docs page's workflow is not green", checked.out);
const green = lint();
if (!green.ok) red("the linter is red before the fault", green.out);
const wired = commit("wired");
if (!wired.ok) red("the commit of the wired project is refused", wired.out);

step("step 6c: the CI file init prints, three runs");
const printed = whole.find((f) => f.file.endsWith(workflowFile));
if (!printed?.text) red("init prints no whole CI file", printed?.unknown ?? "");
else {
  const fault = { src: join(here, sample.fault[0]), dst: sample.fault[1] };
  try {
    threeRuns({ dir, work, text: printed.text, linter: sample.linter, fault, run, must, red });
  } catch (e) {
    red(`the walk can't run the file: ${e.message}`, printed.text);
  }
}

step("step 7: the fault goes red");
// the web fault takes the place of a file of the sample; the cli fault is a file of its own
const mended = existsSync(join(dir, sample.fault[1])) ? readFileSync(join(dir, sample.fault[1]), "utf8") : null;
cpSync(join(here, sample.fault[0]), join(dir, sample.fault[1]));
const faulty = lint();
if (faulty.ok || !namesFault(faulty.out)) {
  red(`the linter did not name ${sample.entry}`, faulty.out);
}
if (sample.old && faulty.out.includes(sample.old)) red(`the old findings of ${sample.old} came in with the new one`, faulty.out);
// The fault is one for the project's own linter, which has to name it. check runs
// no linter, so it ends here as without the fault: its exit is no proof the
// source is clean. The linter's exit stands beside it.
if (process.env.GRAGAS_OLD) {
  console.log(`FAULT ${which} | the project's own linter ends ${faulty.status}`);
  same("with the fault in", dir);
}
// an exemptions row for one folder clears nothing outside it; the file's own row does
if (process.env.GRAGAS_OLD && sample.fault[0].endsWith(".go")) {
  const file = join(dir, "gate", "exemptions.yaml");
  const had = existsSync(file) ? readFileSync(file, "utf8") : null;
  const day = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const row = (path) => `exemptions:\n  - id: walk-folder\n    rule: go.errors.1\n    path: ${path}\n    reason: "a row of the walk"\n    exit: go.mod\n    owner: walk\n    expires: "${day}"\n`;
  mkdirSync(dirname(file), { recursive: true });
  const holds = (program) => {
    const got = run([program, "check", "--json"], dir);
    try {
      const doc = JSON.parse(got.stdout);
      return JSON.stringify((doc.data ?? doc).findings).includes(sample.fault[1]);
    } catch (e) {
      red(`check --json can't be read: ${e.message}`, got.out);
      return null;
    }
  };
  for (const [path, wanted] of [["tools", true], [sample.fault[1], false]]) {
    writeFileSync(file, row(path));
    const [before, after] = [holds(process.env.GRAGAS_OLD), holds("gragas")];
    console.log(`ROW ${which} | path ${path} | finding of the fault: v0.12.0 ${before} | walked ${after}`);
    if (after !== wanted) red(`a row for ${path}: the walked gragas ${after ? "keeps" : "clears"} the finding`);
  }
  if (had === null) rmSync(file);
  else writeFileSync(file, had);
}

step("step 7b: the hook refuses the commit");
const refused = commit("the fault");
// a hook that can't start refuses a commit too: the refusal has to name the fault
if (refused.ok) red("git commit took the fault", refused.out);
else if (!namesFault(refused.out)) red(`refused, but not for the fault (exit ${refused.status})`, refused.out);

step("step 8: the reason");
const reason = must(["gragas", "explain", sample.entry]);
if (reason.ok && !reason.out.includes(sample.rule)) red(`explain did not name ${sample.rule}`, reason.out);

step("step 9: the project sees itself");
// where the person's node is, and the PATH gragas is started with
// gragas leaves out a folder of the PATH that others can write, so each folder on the way to node is shown
run("command -v node; printf '%s\\n' \"$PATH\"; namei -m \"$(readlink -f \"$(command -v node)\")\"");
must(["gragas", "check"]);
if (which === "web") {
  // the same check with node copied to a folder only this account can write, to see whether its folder was the cause
  run('install -d -m 755 "$HOME/node/bin" && install -m 755 "$(command -v node)" "$HOME/node/bin/node"');
  run('namei -m "$HOME/node/bin/node"');
  const before = env.PATH;
  env.PATH = [join(process.env.HOME, "node", "bin"), before].join(delimiter);
  run(["gragas", "check"]);
  env.PATH = before;
}
must(["gragas", "status"]);

step("step 9b: the rule switched off");
let config = sample.configs.find((f) => existsSync(join(dir, f)));
let before = config && readFileSync(join(dir, config), "utf8");
let switched = config && sample.off(before);
// a Go project with no settings file of its own has the preset's project.yml
if (!config && sample.linter === "golangci-lint") {
  config = ".gragas/presets/golangci-lint/project.yml";
  before = existsSync(join(dir, config)) ? readFileSync(join(dir, config), "utf8") : null;
  switched = before === null ? `version: "2"\nlinters:\n  disable:\n    - ${sample.entry}\n` : sample.off(before);
}
if (!switched) red(`no place for one line that switches ${sample.entry} off (${config ?? "no linter config"})`);
else {
  writeFileSync(join(dir, config), switched);
  const seen = run(["gragas", "check"]);
  // 1 is the exit for findings; any other is check's own failure, and nothing was seen
  if (seen.status !== 0 && seen.status !== 1) red(`check failed of its own, nothing seen (exit ${seen.status})`, seen.out);
  else if (!namesFault(seen.out)) red(`check did not name the switched-off rule (exit ${seen.status})`, seen.out);
  else if (seen.ok) red("check named the switched-off rule and ended 0 (exit 0)", seen.out);
  if (before === null) rmSync(join(dir, config));
  else writeFileSync(join(dir, config), before);
}

if (sample.leftOut) {
  step("step 9e: the part a folder leaves out (mono)");
  const { folder, part } = sample.leftOut;
  const seen = run(["gragas", "check", "--json"]);
  // any one object that names the folder and the part
  const rows = [];
  const look = (node) => {
    if (node === null || typeof node !== "object") return;
    const values = Object.values(node).flat().filter((v) => typeof v === "string");
    if (values.some((v) => v.includes(folder)) && values.includes(part)) rows.push(node);
    for (const child of Object.values(node)) look(child);
  };
  try {
    look(JSON.parse(seen.stdout));
  } catch (e) {
    red(`check --json is no JSON: ${e.message}`, seen.out);
  }
  if (rows.length !== 1) red(`${rows.length} rows name ${folder} and the part ${part} it leaves out, not one`, seen.out);
  else if (/"(holds|held|green|ok)"/.test(JSON.stringify(rows[0]))) red("the left-out part is counted green", JSON.stringify(rows[0]));
}

// Inside a package, explain says of the fault's rule what check says there:
// held while the rule is on, not held once one line has switched it off.
if (sample.leftOut) {
  step("step 9f: a package answers for itself (mono)");
  const inside = join(dir, sample.leftOut.folder);
  const ask = (when, held) => {
    const check = run(["gragas", "check"], inside);
    if (check.status !== 0 && check.status !== 1) red(`check in the package failed of its own, ${when}`, check.out);
    const said = run(["gragas", "explain", "--json", sample.entry], inside);
    let words = [];
    try {
      words = JSON.parse(said.stdout).data.observations.map((o) => o.word);
    } catch (e) {
      red(`explain in the package gave no observations, ${when}: ${e.message}`, said.out);
      return;
    }
    const holds = words.length > 0 && words.every((w) => w === "as-set" || w === "tighter");
    if (holds !== held) red(`explain in the package says "${words.join(", ")}", ${when}`, said.out);
    if (!held && !namesFault(check.out)) red(`check in the package does not name the rule, ${when}`, check.out);
  };
  ask("with the rule on", true);
  if (switched) {
    writeFileSync(join(dir, config), switched);
    ask("with the rule switched off", false);
    writeFileSync(join(dir, config), before);
  }
}

// the fault is taken back first, so that what is red below is the step's own
if (mended === null) rmSync(join(dir, sample.fault[1]));
else writeFileSync(join(dir, sample.fault[1]), mended);

// every file git would show, so that a step leaves the project as it found it
const snapshot = () => {
  const names = run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"]).stdout.split("\0");
  return new Map(names.filter((f) => f && existsSync(join(dir, f))).map((f) => [f, readFileSync(join(dir, f))]));
};
const restore = (saved) => {
  for (const f of snapshot().keys()) if (!saved.has(f)) rmSync(join(dir, f));
  for (const [f, data] of saved) writeFileSync(join(dir, f), data);
};

// From here the walk does only what a red message says.
if (which === "web") {
  step("step 9c: a setting not read whole (web)");
  const saved = snapshot();
  const computed = config && sample.computed(before);
  if (!computed) red(`no place for a computed setting (${config ?? "no linter config"})`);
  else {
    writeFileSync(join(dir, config), computed);
    const seen = run(["gragas", "check"]);
    const line = /gragas waive [^`\n]+/.exec(seen.out)?.[0].trim();
    if (seen.status !== 1) red(`check is not red for the setting (exit ${seen.status})`, seen.out);
    if (!namesFault(seen.out)) red("check did not name the setting", seen.out);
    // or the row check names for gate/exemptions.yaml
    const row = /the row (\{id: [^}]*\})/.exec(seen.out)?.[1];
    if (!line && !row) red("check names no way to waive the setting", seen.out);
    else if (!line) {
      const until = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const filled = row
        .replace("<a name for the row>", "walk-waives-it")
        .replace("<why>", "the walk waives it")
        .replace("<an issue like owner/repo#12 or a file of this repository that retires it>", "package.json")
        .replace("<who>", "walk")
        .replace("YYYY-MM-DD", until);
      const file = join(dir, "gate", "exemptions.yaml");
      const had = existsSync(file) ? readFileSync(file, "utf8") : "exemptions:\n";
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, had.replace(/^exemptions:.*$/m, () => `exemptions:\n  - ${filled}`));
      console.log(`added to gate/exemptions.yaml: ${filled}`);
      const after = run(["gragas", "check"]);
      if (!after.ok) red(`check is still red with the row in (exit ${after.status})`, after.out);
    } else {
      if (/<rule>|<id>|<path>/.test(line)) red("the waive line leaves the rule or the path to guess", line);
      if (line.includes("<kind>") && !seen.out.includes("planned-fix")) red("the message names no waiver kind", seen.out);
      // what a person says of their own: why, who, and until when
      const year = new Date().getFullYear() + 1;
      const filled = line
        .replace(/<rule>|<id>/g, sample.rule)
        .replace("<path>", "src/counter.tsx")
        .replace(/"?<one sentence>"?/, '"the walk waives it"')
        .replace("<kind>", "planned-fix")
        .replace("<who>", "walk")
        .replace("<YYYY-MM-DD>", `${year}-01-31`);
      // without --apply a waive shows the plan, and the person then adds it
      if (filled.includes("--apply")) must(filled);
      else {
        const shown = run(filled);
        if (dryRun(shown)) must(`${filled} --apply`);
        else red(`the waive line shows no plan (exit ${shown.status})`, shown.out);
      }
      const after = run(["gragas", "check"]);
      if (!after.ok) red(`check is still red with the waiver in (exit ${after.status})`, after.out);
    }
  }
  restore(saved);

  step("step 9d: a cut history in CI (web)");
  // a change one commit past main, cloned one commit deep: no merge base.
  // Made in a copy, so the project's own branch is not moved.
  const main = run(["git", "branch", "--show-current"]).stdout.trim();
  const upstream = join(work, "upstream");
  const clone = join(work, "clone");
  must(["git", "clone", "--quiet", dir, upstream], work);
  // the wired project, which the hooks of the walked one may have refused: a
  // clone has no hooks, and without .gragas check has nothing to judge
  must(["rsync", "-a", "--exclude=.git", "--exclude=node_modules", `${dir}/`, `${upstream}/`], work);
  must(["git", "add", "-A"], upstream);
  must(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "--allow-empty", "-m", "the project"], upstream);
  must(["git", "switch", "--quiet", "--create", "change"], upstream);
  writeFileSync(join(upstream, "change.txt"), "a change\n");
  must(["git", "add", "change.txt"], upstream);
  must(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "-m", "a change"], upstream);
  must(["git", "clone", "--quiet", "--depth", "1", "--no-single-branch", "--branch", "change", `file://${upstream}`, clone], work);
  if (existsSync(clone)) {
    must(["pnpm", "install", "--frozen-lockfile"], clone);
    approve(clone);
    // the base is named as the printed CI job names it
    const ci = { CI: "true", GRAGAS_BASE_REF: `origin/${main}` };
    const seen = run(["gragas", "check"], clone, ci);
    const fetch = /git fetch [^`),;\n]*--unshallow[^`),;\n]*/.exec(seen.out)?.[0].trim();
    if (seen.status !== 1) red(`check is not red for the cut history (exit ${seen.status})`, seen.out);
    if (!fetch) red("check does not say how to fetch the whole history", seen.out);
    else {
      must(fetch, clone);
      const after = run(["gragas", "check"], clone, ci);
      if (!after.ok) red(`check is still red with the history fetched (exit ${after.status})`, after.out);
    }
  }
}

step("step 10: mended, all green");
if (!lint().ok) red("the linter is still red");
must(["gragas", "check"]);
// a commit that the hook let through in step 7b leaves the mend to commit too
const last = commit("mended");
if (!last.ok && !last.out.includes("nothing to commit")) red("the commit of the mended project is refused", last.out);
if (process.env.GRAGAS_OLD) same("the finished project", dir);

for (const [words, ticket] of unseen) red(`a KNOWN row did not show (${ticket}): ${words}`);
const total = [
  `Files a person saves whole: ${saved.size}. Lines a person adds: ${toAdd}, in ${files.size} files the walk could name` +
    (unnamed ? `, and ${unnamed} lines whose place a program can't follow.` : "."),
  `Red steps: ${reds.length}. Known gaps met: ${met}.`,
].join("\n");
console.log(`\n${total}\nfindings: ${report}`);
appendFileSync(report, `\n${total}\n`);
process.exit(reds.length ? 1 : 0);
