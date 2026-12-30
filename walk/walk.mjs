// The walk of the CI file init prints: from an empty folder to a wired project,
// then five runs of the printed file (five.mjs), or with SETUP=true a check by
// the walked gragas beside a build of main (beside.mjs). HOSTED ONLY: it
// approves plugins. Linux only.
//   node walk.mjs <cli|plain|web|goparts|sub|nolint> <gragas version> <release source> <rulebook> <empty folder>
// GRAGAS_BUILT is the gragas to walk, WALK_MAIN the build of main, WALK_ARCHIVES
// the folder that holds the walked archive and checksums.txt, WALK_RELEASE the
// rulebook's release.
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { besideMain } from "./beside.mjs";
import { workflowFile } from "./ci.mjs";
import { fiveRuns, fromFolder, listsChecked, personEdits } from "./five.mjs";

if (process.env.GITHUB_ACTIONS !== "true") {
  console.error("walk: hosted runs only, it approves plugins");
  process.exit(2);
}

// The log is a pipe, and process.exit drops what a pipe has not taken yet.
process.stdout._handle?.setBlocking(true);

// `plant` is the finding of run 2, and `rule` what check names it by.
const samples = {
  // a Go project
  cli: {
    make: [["go", "mod", "init", "example.com/count"]],
    source: [["main.go", "main.go"]],
    tags: "part:code,part:go,part:cli,kind:cli",
    rule: "go.errors.1",
    entry: "errcheck",
    plant: (folder) => {
      const at = join(folder, ".gragas/presets/golangci-lint/project.yml");
      const had = existsSync(at) ? readFileSync(at, "utf8") : "";
      const off = /^ {2}disable:\s*$/m.test(had)
        ? had.replace(/^( {2}disable:\s*)$/m, "$1\n    - errcheck")
        : `${had || 'version: "2"\n'}linters:\n  disable:\n    - errcheck\n`;
      writeFileSync(at, off);
    },
  },
  // a project with neither go.mod nor package.json
  plain: {
    make: [],
    source: [["README.md", "README.md"], ["Taskfile.yml", "Taskfile.yml"], ["hooks", "hooks"], ["scripts", "scripts"]],
    hooks: "hooks",
    tags: "part:gates,kind:cli",
    rule: "gates.shared.8",
    entry: "uncalled-scripts",
    // a script is asked for a caller only in the folders the checks file names
    folders: ["scripts"],
    plant: (folder) => writeFileSync(join(folder, "scripts", "unused.sh"), "#!/bin/sh\nexit 0\n"),
  },
};

// a function that drops an error, with the comment that lets it
const dropped = (pkg, name, comment) => `package ${pkg}\n\nimport "os"\n\nfunc ${name}() {\n\tos.Remove("count.tmp") ${comment}\n}\n`;
// a function of package main that drops an error: used, and no init, which the linter refuses
const used = (name, comment) => `${dropped("main", name, comment)}\nvar _ = ${name}\n`;
// for the setup runs alone; the workflow of trial/walk-from-nothing walked these
samples.web = {
  make: [["pnpm", "init"], ["pnpm", "add", "react", "react-dom"], ["pnpm", "add", "-D", "typescript", "@types/react"]],
  source: [["src", "src"], ["tsconfig.json", "tsconfig.json"]],
  tags: "part:code,part:ts,part:web,part:react,kind:web-app",
  rule: "react.lint.1",
  // ast-grep holds rules for views, routes and layers only once the project names them
  places: { views: ["src/**"], routes: ["src/routes/**"], layers: { core: ["src/core/**"], domain: ["src/domain/**"] } },
};
// a Go project that follows the general parts, with the tiers they ask for, and no workflow of its own
samples.goparts = {
  folder: "cli",
  make: [["go", "mod", "init", "example.com/count"]],
  source: [["main.go", "main.go"]],
  beside: [["goparts-Taskfile.yml", "Taskfile.yml"], ["goparts-hooks", "hooks"], ["goparts-main_test.go", "main_test.go"]],
  noWorkflow: true,
  hooks: "hooks",
  // where its scripts are; and a CI job that runs the landing tier, which a person writes
  folders: ["hooks"],
  landing: true,
  tags: "part:go,part:code,part:gates,part:supply,part:tests,kind:cli",
  rule: "go.errors.1",
};
// pinned in app/, set up by main's build: an old comment in that folder and one beside it
samples.sub = {
  ...samples.cli,
  folder: "cli",
  at: "app",
  // ast-grep is served in no folder of a repository, by neither build
  tools: "golangci-lint",
  old: [["app/old.go", used("drop", "//nolint:errcheck // old code")], ["beside/old.go", dropped("beside", "Clean", "//nolint:errcheck // old code")]],
};
// set up by main's build with a comment that names no linter; a second one is added after the upgrade
samples.nolint = {
  ...samples.cli,
  folder: "cli",
  old: [["old.go", used("drop", "//nolint")]],
  // gragas records the bare comment; the project's own linter refuses it all the same
  refused: /old\.go:\d+:\d+: .*\(nolintlint\)/,
  later: { file: "old.go", after: 'os.Remove("count.tmp") //nolint', line: '\tos.Remove("count.old") //nolint' },
};

const setup = process.env.SETUP === "true";
const [which, version, from, rulebook, target] = process.argv.slice(2);
const sample = samples[which];
const asked = setup ? Boolean(process.env.WALK_MAIN) : ["cli", "plain"].includes(which);
if (!sample || !asked || !/^\d+\.\d+\.\d+$/.test(version ?? "") || !from || !rulebook || !target) {
  console.error("usage: walk.mjs <cli|plain|web|goparts|sub|nolint> <version> <release source> <rulebook> <folder>");
  process.exit(2);
}

// the release this walk is of; another one, or another gragas, ends it
// A workflow that builds the branch's own release names its version.
const wanted = process.env.WALK_RELEASE || "7.0.0";
console.log(`walk of ${rulebook} ${wanted} with gragas ${version}`);
// root is the git repository, dir the folder the pin is in: the same one but for one sample
const root = resolve(target);
const dir = join(root, sample.at ?? "");
const work = `${root}-work`;
const report = `${root}-findings.md`;
mkdirSync(root, { recursive: true });
mkdirSync(work, { recursive: true });
if (readdirSync(root).length > 0) throw new Error(`${root} is not empty`);
mkdirSync(dir, { recursive: true });
writeFileSync(report, "# Red steps, and what a person saw\n\n");

const bin = join(process.env.HOME, ".local", "bin");
// A person's machine is not CI: gragas holds a check to more there. A step that stands for CI says so itself.
const person = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CI$|GITHUB_|RUNNER_)/.test(name)));
const env = { ...person, VERSION: version, PATH: [bin, join(process.env.HOME, "go", "bin"), process.env.PATH].join(delimiter) };
const reds = [];
let now = "";

const namesRule = (out) => out.includes(sample.rule);
const step = (name) => {
  now = name;
  console.log(`\n## ${name}`);
};

// A red step is kept and the walk goes on, so one run shows every gap. The
// word match on "next step" is rough: a person reads each line of the list.
const red = (what, seen = "") => {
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

const end = () => {
  console.log(`\nRed steps: ${reds.length}.\n${reds.join("\n")}\nfindings: ${report}`);
  process.exit(1);
};

step("step 1: make the project");
must(["git", "init", "--quiet", "-b", "main"], root);
for (const command of sample.make) must(command);
const here = join(import.meta.dirname, "samples", sample.folder ?? which);
for (const [src, dst] of sample.source) cpSync(join(here, src), join(dir, dst), { recursive: true });
// a project on GitHub has a workflow of its own, and init names a CI only by one
if (!sample.noWorkflow) {
  mkdirSync(join(root, ".github", "workflows"), { recursive: true });
  cpSync(join(import.meta.dirname, "sample-ci.yml"), join(root, ".github", "workflows", "ci.yml"));
}
for (const [src, dst] of sample.beside ?? []) cpSync(join(import.meta.dirname, src), join(dir, dst), { recursive: true });
for (const [file, text] of sample.old ?? []) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}
writeFileSync(join(root, ".gitignore"), "node_modules/\n");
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
// a project with old comments is set up by main's build, which keeps no record of them
if (process.env.GRAGAS_BUILT) must(`install -D "$${sample.old ? "WALK_MAIN" : "GRAGAS_BUILT"}" "$HOME/.local/bin/gragas"`, work);
const built = must("gragas version", work);
if (!built.out.split(/[^0-9.a-z-]+/i).some((word) => word === version || word === `v${version}` || (process.env.GRAGAS_BUILT && (word === process.env.WALK_HEAD || word.endsWith(process.env.WALK_HEAD.slice(0, 12)))))) {
  red(`another gragas than ${version}`, built.out);
  end();
}

// The README says gragas does not look for git on PATH: a person names it in the settings file.
const git = run("command -v git").stdout.trim();
if (!git) red("no git on this runner to name");
const settings = join(process.env.XDG_CONFIG_HOME || join(process.env.HOME, ".config"), "gragas", "settings.json");
mkdirSync(dirname(settings), { recursive: true });
// both of gragas's own files are one JSON object
const writeObject = (file, object) => writeFileSync(file, `${JSON.stringify(object, null, 2)}\n`);
const chosen = { version: 1, programs: { git } };
writeObject(settings, chosen);
console.log(`added by hand: ${settings} names git as ${git}`);

step("step 3: follow the rulebook");
// --kind answers the question a person at a terminal is asked first.
const init = ["gragas", "init", "--kind", "project", "--from", from, "--rulebook", rulebook, "--version", wanted, "--tags", sample.tags];
if (sample.tools) init.push("--tools", sample.tools);
if (sample.places) {
  const places = join(work, "places.json");
  writeObject(places, { places: sample.places });
  init.push("--places", places);
  console.log(`CHANGED ${which} | the places are named to init: ${JSON.stringify(sample.places)}`);
}
const sums = ["--gragas-checksums", join(process.env.WALK_ARCHIVES, "checksums.txt")];
init.push(...sums);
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
// A release with checks by publishers the project has not said yes to is declined; a person names them.
const unsaid = /by publishers this project has not said yes to: ([a-z0-9 ,.-]+)$/m.exec(plan.out)?.[1];
if (unsaid) {
  for (const publisher of unsaid.split(/, | and /)) init.push("--publisher", publisher);
  console.log(`added by hand: a yes to the publishers ${unsaid}`);
  plan = run(init);
}
// The person takes the line the plan prints with --apply.
const taken = /^\s+(gragas init [A-Za-z0-9 ._:,\/=-]+ --apply(?: --publisher [A-Za-z0-9.-]+)*)$/m.exec(plan.out)?.[1];
if (!dryRun(plan) || !taken) {
  red(`init shows no whole plan with its apply line (exit ${plan.status}): ${init.join(" ")}`, plan.out);
  end();
}
// A tool that runs only behind the network block says which line turns it on; a person adds it.
if (plan.out.includes('write "sandbox": "netblock" in ')) {
  writeObject(settings, { ...chosen, sandbox: "netblock" });
  console.log(`added by hand: sandbox: netblock in ${settings}`);
}
// a plan's line that leaves the sums out writes no gragas row in the lock: a person adds them
const line = taken.includes("--gragas-checksums") ? taken.split(" ") : [...taken.split(" "), ...sums];
const applied = must([...line, "--json"]);
if (!applied.ok) end();
// either form of the pin: one release, or a list of rulebooks
const pin = JSON.parse(readFileSync(join(dir, ".gragas", "pin.json"), "utf8"));
const pinned = pin.version ?? pin.rulebooks?.[0]?.version;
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
// the entries of a list a config file exports, written once all are known
const exported = {};
// the files init prints whole are saved as printed, and their lines not added twice
const saved = new Set();
for (const f of whole) {
  // below the repository's root a person writes the CI file, at the step that reads the printed one
  if (!f.text && sample.at && f.file.endsWith(workflowFile)) {
    console.log(`no whole ${f.file} below the root: ${f.unknown ?? "no reason given"}`);
    continue;
  }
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
  // the printed workflow holds the CI's lines
  if (kind === "ci") {
    ciLines.push(text);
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
      const got = run(text);
      // pnpm stops at a build script nobody has decided on. Where gragas says so beside the line, a person
      // runs the refusal it prints; every other failure of a line is red
      const told = plan.out.replace(/\s+/g, " ").includes("pnpm adds it and ends with ERR_PNPM_IGNORED_BUILDS: run pnpm approve-builds '!<package>'");
      if (!got.ok && told && got.out.includes("ERR_PNPM_IGNORED_BUILDS") && text.includes("@ast-grep/cli")) {
        must(["pnpm", "approve-builds", "!@ast-grep/cli"]);
        must(["node_modules/.bin/ast-grep", "--version"]);
      } else if (!got.ok) red(`failed: ${text}`, got.out);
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
  const toolsFile = join(dirname(settings), "tools.json");
  writeObject(toolsFile, { version: 1, tools: Object.fromEntries(outside) });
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
// git reads a hooks folder only once the person says so
if (sample.hooks) must(["git", "config", "core.hooksPath", sample.hooks]);

step("step 6c: the CI file, as a person commits it");
const printed = whole.find((f) => f.file.endsWith(workflowFile));
// a pin in a subfolder may name the file from the repository's root
const printedAt = printed && [dir, root].map((folder) => join(folder, printed.file)).find(existsSync);
let edited;
if (sample.at) {
  // GitHub reads workflows at the root alone, so init gives no whole one here: a person writes its lines
  // there, each step run in the pinned folder
  console.log(`no whole CI file below the root: ${printed?.unknown ?? "no reason given"}`);
  const approved = existsSync(join(work, "digest")) ? readFileSync(join(work, "digest"), "utf8") : "";
  const steps = [...new Set([...ciLines, "gragas check --ci"])].map((text) =>
    `      - run: ${JSON.stringify(text.replace("sha256:<the digest the plan printed>", approved))}\n        working-directory: ${sample.at}\n`);
  console.log(`CI lines written in ${which}: ${ciLines.length}`);
  if (!ciLines.length) red("init names no CI line for the folder", plan.out);
  writeFileSync(join(root, ".github", "workflows", "pinned.yml"), [
    "on: [push, pull_request]",
    "permissions:",
    "  contents: read",
    "jobs:",
    "  pinned:",
    "    runs-on: ubuntu-24.04",
    "    env:",
    "      GRAGAS_BASE_REF: origin/${{ github.base_ref || github.event.repository.default_branch }}",
    "    steps:",
    "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    "        with:",
    "          fetch-depth: 0",
    "          persist-credentials: false",
    steps.join(""),
  ].join("\n"));
  console.log(`CHANGED ${which} | ${ciLines.length} CI lines written into .github/workflows/pinned.yml at the root`);
} else if (!printed?.text || !printedAt) {
  red("init prints no whole CI file", printed?.unknown ?? "");
  if (!setup) end();
} else {
  console.log(`--- as init printed it\n${printed.text}`);
  const digest = existsSync(join(work, "digest")) ? readFileSync(join(work, "digest"), "utf8") : null;
  edited = personEdits(readFileSync(printedAt, "utf8"), digest);
  writeFileSync(printedAt, edited.text);
  for (const what of edited.changed) console.log(`CHANGED ${which} | ${what}`);
  for (const what of edited.notPlayed) console.log(`NOT PLAYED ${which} | ${what}`);
}
if (sample.folders) {
  const at = join(dir, ".gragas", "checks.json");
  const had = existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : { checks: [], format: 1 };
  const doc = Object.fromEntries(Object.entries({ ...had, check_folders: sample.folders }).toSorted());
  writeFileSync(at, `${JSON.stringify(doc)}\n`);
  console.log(`CHANGED ${which} | check_folders written into .gragas/checks.json: ${sample.folders.join(", ")}`);
}
if (sample.landing) {
  writeFileSync(join(root, ".github", "workflows", "landing.yml"), `${readFileSync(join(import.meta.dirname, "sample-ci.yml"), "utf8")}      - run: task landing\n`);
  console.log(`CHANGED ${which} | a person writes .github/workflows/landing.yml, whose job runs task landing`);
}
// init prints no hook line for a tool with nothing to judge yet. Once the CI file is saved, check names
// the line, and a person adds what it names
if (sample.noWorkflow) {
  const asks = run(["gragas", "check"]).out.matchAll(/^wiring-missing .* Fix: add to a line of (hooks\/pre-commit): (.+)$/gm);
  for (const [, file, line] of asks) {
    put(file, "line", line);
    console.log(`CHANGED ${which} | check asks for a line init did not print: ${line}`);
  }
}
// a setup run judges its checks beside main's build
if (!setup) must(["gragas", "check"]);
const wired = commit("wired");
// a sample that holds what the linter refuses: expected only where each problem it names is that one
const expected = (out) => {
  const problems = out.split("\n").filter((l) => /^(##\[error\])?\S+\.go:\d+:\d+: /.test(l));
  return Boolean(sample.refused) && problems.length > 0 && problems.every((l) => sample.refused.test(l));
};
if (!wired.ok && !expected(wired.out)) red("the commit of the wired project is refused", wired.out);
// stands in for the ref a clone has: without a merge base no comment is counted
const atMergeBase = () => must(["git", "update-ref", "refs/remotes/origin/main", "HEAD"], root);
if (setup) atMergeBase();

const finish = () => {
  if (setup && sample.old) console.log("\nSteps 1 to 6c ran main's build.");
  console.log(`\nRed steps: ${reds.length}.\n${reds.join("\n")}\nfindings: ${report}`);
  process.exit(reds.length ? 1 : 0);
};
if (setup) {
  // from here on the walked build is the one a person has
  if (sample.old) must('install -D "$GRAGAS_BUILT" "$HOME/.local/bin/gragas"', work);
  besideMain({ which, sample, root, dir, run, commit, atMergeBase, red, approve, step, dryRun, expected });
  finish();
}

step("step 7: five runs of the printed file");
const played = fromFolder(edited.text, process.env.WALK_ARCHIVES);
console.log(`CHANGED ${which} | played only, never committed: the download's address is the folder of the built archive`);
try {
  fiveRuns({ dir, work, text: played, plant: sample.plant, names: namesRule, lists: (out) => listsChecked(out, sample.rule), red });
} catch (e) {
  red(`the walk can't run the file: ${e.message}`, e.stack);
}
finish();
