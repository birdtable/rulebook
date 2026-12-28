// What a line of skip, an own linter file and a built file do, on a project
// walk.mjs has set up from an empty folder. HOSTED ONLY: it runs on a machine
// where walk.mjs has approved the rulebook's plugins.
//
//   node step5.mjs <web|cli> <the walked project> <empty folder>
//
// Each row works on a copy of the project. A row is green only where all it
// asks holds. PLANTED=1: the gragas on PATH leaves nothing out of a build, and
// the run is green only where row 1 is red.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, delimiter, dirname, join, resolve } from "node:path";

if (!process.env.GITHUB_ACTIONS) {
  console.error("step5.mjs runs on a hosted runner only");
  process.exit(2);
}
const [which, walked, target] = process.argv.slice(2);
const samples = {
  cli: {
    rule: "go.errors.2",
    entry: "errorlint",
    // the same breach in two folders of their own
    breach: ["legacy", "other"].map((at) => ({ at, file: `${at}/fault.go`, text: `package ${at}\n\nimport "errors"\n\nvar errGone = errors.New("gone")\n\n// Gone compares an error by identity, which a wrapped one fails.\nfunc Gone(err error) bool {\n\treturn err == errGone\n}\n` })),
    built: ".gragas/presets/golangci-lint/.golangci.yml",
    lint: "golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml",
  },
  web: {
    rule: "react.lint.1",
    entry: "react-hooks/rules-of-hooks",
    breach: ["src/legacy", "src/other"].map((at) => ({ at, file: `${at}/fault.tsx`, text: readFileSync(join(import.meta.dirname, "samples", "web", "fault.tsx"), "utf8") })),
    lint: "pnpm exec eslint .",
  },
};
const sample = samples[which];
if (!sample || !walked || !target) {
  console.error("usage: step5.mjs <web|cli> <walked project> <empty folder>");
  process.exit(2);
}
const from = resolve(walked);
const base = resolve(target);
mkdirSync(base, { recursive: true });
if (readdirSync(base).length > 0) throw new Error(`${base} is not empty`);

const bin = join(process.env.HOME, ".local", "bin");
const person = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CI$|GITHUB_|RUNNER_)/.test(name)));
const env = { ...person, PATH: [bin, join(process.env.HOME, "go", "bin"), process.env.PATH].join(delimiter) };

const run = (command, cwd, extra = {}) => {
  console.log(`$ ${command}`);
  const got = spawnSync(command, { cwd, env: { ...env, ...extra }, encoding: "utf8", shell: true });
  const out = `${got.stdout ?? ""}${got.stderr ?? ""}${got.error?.message ?? ""}`;
  if (out.trim()) console.log(out.trimEnd());
  console.log(`(exit ${got.status})`);
  return { status: got.status, out, stdout: got.stdout ?? "" };
};

// atTerminal runs command on a terminal of its own and types an answer each
// time the next question it knows shows. It answers with all that was shown and
// the questions that were asked, in their order.
const questions = {
  which: /follow the rule, keep your line for good, or keep it until a date\?[^\n]*/,
  whyKeep: /why, in one sentence\? \(enter writes none\) /,
  day: /keep it until which day\?[^\n]*/,
  why: /why, in one sentence\? (?!\(enter)/,
  owner: /who answers for it\? /,
  apply: /apply\?[^\n]*/,
  replace: /(replace|overwrite)[^\n]*\?[^\n]*/i,
};
const atTerminal = (command, cwd, answers) =>
  new Promise((done) => {
    console.log(`$ ${command}   (at a terminal)`);
    const child = spawn("script", ["-qefc", command, "/dev/null"], { cwd, env });
    let out = "";
    let seen = 0;
    const asked = [];
    const hear = (chunk) => {
      out += chunk.toString().replaceAll("\r", "");
      for (;;) {
        const rest = out.slice(seen);
        const next = Object.entries(questions)
          .map(([name, pattern]) => ({ name, hit: pattern.exec(rest) }))
          .filter((q) => q.hit)
          .sort((a, b) => a.hit.index - b.hit.index)[0];
        if (!next) return;
        seen += next.hit.index + next.hit[0].length;
        asked.push(next.name);
        const answer = answers[next.name] ?? "";
        child.stdin.write(`${answer}\n`);
      }
    };
    child.stdout.on("data", hear);
    child.stderr.on("data", hear);
    // only so that a question nobody knows ends the run and not the job
    const stop = setTimeout(() => child.kill(), 300_000);
    child.on("close", (status) => {
      clearTimeout(stop);
      console.log(out.trimEnd());
      console.log(`(exit ${status})`);
      done({ status, out, asked });
    });
  });

const rows = [];
const row = (name, holds) => {
  const red = Object.entries(holds).filter(([, ok]) => !ok).map(([what]) => what);
  rows.push({ name, red });
  console.log(`ROW ${name} | ${which} | ${red.length ? `RED: ${red.join("; ")}` : "green"}`);
};

const copyOf = (name, source = from) => {
  const at = join(base, name);
  cpSync(source, at, { recursive: true, verbatimSymlinks: true });
  console.log(`\n## ${name}: ${at}`);
  return at;
};
const write = (project, file, text) => {
  mkdirSync(dirname(join(project, file)), { recursive: true });
  writeFileSync(join(project, file), text);
  console.log(`wrote ${file}:\n${text}`);
};
const read = (project, file) => readFileSync(join(project, file), "utf8");
const commit = (project, message) => run(`git add -A && git -c user.name=walk -c user.email=walk@example.com commit --allow-empty --no-verify -m "${message}"`, project);
const pinOf = (project) => JSON.parse(read(project, ".gragas/pin.json"));
const setSkip = (project, skip) => write(project, ".gragas/pin.json", `${JSON.stringify({ ...pinOf(project), skip: [skip] }, null, 2)}\n`);

// The folders whose breach the linter names, by the lines that name the entry.
const named = (project) => {
  if (which === "web") {
    const got = run(`${sample.lint} --format json`, project);
    const files = JSON.parse(got.stdout.slice(got.stdout.indexOf("["))).filter((f) => f.messages.some((m) => m.ruleId === sample.entry)).map((f) => f.filePath);
    return sample.breach.filter((b) => files.some((f) => f.endsWith(`/${b.file}`))).map((b) => b.at);
  }
  const lines = run(sample.lint, project).out.split("\n").filter((l) => l.includes(`(${sample.entry})`));
  return sample.breach.filter((b) => lines.some((l) => l.includes(b.file))).map((b) => b.at);
};

// rows 1 and 2
const [inFolder, elsewhere] = sample.breach.map((b) => b.at);
const skipped = copyOf("skipped");
for (const b of sample.breach) write(skipped, b.file, b.text);
const before = named(skipped);
setSkip(skipped, { rule: sample.rule, in: [inFolder] });
const built = run("gragas preset --apply", skipped);
const after = named(skipped);
row("1 left out for one folder", {
  "before the skip the linter names both breaches": before.includes(inFolder) && before.includes(elsewhere),
  "the build ends 0": built.status === 0,
  "the linter is silent in the folder": !after.includes(inFolder),
  "the linter names the breach elsewhere": after.includes(elsewhere),
  "no comment in the code turns it off": sample.breach.every((b) => !/nolint|eslint-disable/.test(read(skipped, b.file))),
});

if (process.env.PLANTED) {
  // red for the reason planted: the build runs and the folder is still named
  const red = built.status === 0 && after.includes(inFolder);
  console.log(red ? "PLANTED: row 1 is red, as it has to be" : "PLANTED: row 1 is green with nothing left out");
  process.exit(red ? 0 : 1);
}

setSkip(skipped, { rule: sample.rule, in: [inFolder], until: "2020-01-01", reason: "moving it over", owner: "walk" });
const rebuilt = run("gragas preset --apply", skipped);
const ended = named(skipped);
commit(skipped, "a skip that has ended");
const said = run("gragas check", skipped);
row("2 the until has passed", {
  "the build ends 0": rebuilt.status === 0,
  "the linter names the breach in the folder again": ended.includes(inFolder),
  "check says why": said.out.includes("ended on 2020-01-01, so the rule applies again"),
});

// ast-grep and tsc, in the TypeScript project: each breach stands in two
// packages of its own, and the tool itself is asked what it names
if (which === "web") {
  const folders = ["legacy", "other"];
  const lay = (project, file, text) => {
    for (const at of folders) {
      write(project, `${at}/package.json`, `{ "name": "${at}", "private": true }\n`);
      write(project, `${at}/${file}`, text);
    }
  };

  const grep = copyOf("ast-grep");
  lay(grep, "eslint.config.ts", 'export default { rules: { "no-console": "warn" } };\n');
  commit(grep, "a warn level in the ESLint config of two packages");
  const grepNamed = () => {
    const got = run("pnpm exec ast-grep scan --json=compact", grep);
    const at = got.stdout.indexOf("[");
    const found = at < 0 ? [] : JSON.parse(got.stdout.slice(at));
    return folders.filter((d) => found.some((m) => m.ruleId === "ts-lint-3-warn-typescript" && m.file.startsWith(`${d}/`)));
  };
  const wired = run("gragas preset --apply", grep);
  const grepBefore = grepNamed();
  setSkip(grep, { rule: "ts.lint.3", in: ["legacy"] });
  const grepBuilt = run("gragas preset --apply", grep);
  const grepAfter = grepNamed();
  row("ast-grep: left out for one folder", {
    "before the skip it names both": wired.status === 0 && grepBefore.length === 2,
    "the build ends 0": grepBuilt.status === 0,
    "it is silent in the folder": !grepAfter.includes("legacy"),
    "it names the breach elsewhere": grepAfter.includes("other"),
  });

  const types = copyOf("tsc");
  lay(types, "pick.ts", "export const pick = (x: number) => {\n  if (x > 0) {\n    return x;\n  }\n};\n");
  // a package's compiler file extends what was built for its folder, where
  // there is one, and the project's otherwise
  const point = () => {
    for (const at of folders) {
      const own = `.gragas/presets/tsc/${at}/tsconfig.json`;
      const built = existsSync(join(types, own)) ? own : ".gragas/presets/tsc/tsconfig.json";
      write(types, `${at}/tsconfig.json`, `{ "extends": "../${built}", "include": ["*.ts"] }\n`);
    }
  };
  const typesNamed = () => folders.filter((at) => run(`pnpm exec tsc --noEmit --pretty false -p ${at}/tsconfig.json`, types).out.includes("TS7030"));
  point();
  commit(types, "a function that does not return on every path, in two packages");
  const first = run("gragas preset --apply", types);
  point();
  const typesBefore = typesNamed();
  setSkip(types, { rule: "ts.compiler.1", in: ["legacy"] });
  const typesBuilt = run("gragas preset --apply", types);
  point();
  const typesAfter = typesNamed();
  // where the tool can't leave a rule out by folder, what gragas says is shown
  const comment = typesBuilt.out.split("\n").find((l) => l.includes("ts.compiler.1") && l.includes("legacy") && /can(not|'t| not)/.test(l));
  console.log(typesAfter.includes("legacy") ? `tsc still names the folder; gragas says: ${comment ?? "nothing"}` : "tsc is silent in the folder by its own file");
  row("tsc: left out for one folder", {
    "before the skip it names both": first.status === 0 && typesBefore.length === 2,
    "the build ends 0": typesBuilt.status === 0,
    "it is silent in the folder, or gragas says it can't be": !typesAfter.includes("legacy") || Boolean(comment),
    "it names the breach elsewhere": typesAfter.includes("other"),
  });
}

// rows 3 and 4: the own file is the one golangci-lint's preset keeps for the
// project, and ESLint's own config, whose lines are not asked about
const own = which === "cli" ? ".gragas/presets/golangci-lint/project.yml" : "eslint.config.mjs";
const mine = copyOf("own");
if (which === "cli") {
  write(mine, own, `version: "2"
linters:
  disable:
    - dupl
  enable:
    - misspell
`);
}
else {
  const lines = read(mine, own).split("\n");
  const last = lines.findLastIndex((l) => /^\s*\]\)?;?\s*$/.test(l));
  if (last < 0) throw new Error(`no end of a list in ${own}`);
  lines.splice(last, 0, '  { rules: { "@typescript-eslint/no-explicit-any": "off" } },');
  write(mine, own, lines.join("\n"));
}
commit(mine, "a linter file of its own");

if (which === "web") {
  const got = await atTerminal("gragas preset", mine, { apply: "y" });
  row("3 ESLint's lines are not asked about", {
    "no question about a line": !got.asked.includes("which"),
    "the run ends 0": got.status === 0,
  });
}
else {
  const at = read(mine, own).split("\n").findIndex((l) => l.trim() === "- dupl") + 1;
  const told = run("gragas check", mine);
  // each copy answers from the same project, so the question is read in the first
  const answers = {
    follow: { which: "follow" },
    keep: { which: "keep", whyKeep: "the two tables are alike" },
    date: { which: "date", day: "2099-01-31", why: "the two tables are merged later", owner: "walk" },
  };
  let first = true;
  for (const [name, answer] of Object.entries(answers)) {
    const project = copyOf(`answer-${name}`, mine);
    const got = await atTerminal("gragas preset", project, { ...answer, apply: "y" });
    if (first) {
      first = false;
      row("3 one question, for the weaker line", {
        "check names the file and line of the line that turns it off": told.out.includes(`${own}:${at}`) || told.out.includes(`${own}:${at - 1}`),
        "the question comes once": got.asked.filter((q) => q === "which").length === 1,
        "it is about the weaker line": /dupl/.test(got.out.slice(0, got.out.search(questions.which))) && !/misspell|gocyclo/.test(got.out.slice(0, got.out.search(questions.which)).split("\n").slice(-6).join("\n")),
      });
    }
    // follow leaves the line to the person: it is taken out by hand, and
    // preset run once more, before check
    let named = true;
    if (name === "follow") {
      const said = /take out line (\d+)/.exec(got.out.replace(/\s+/g, " "));
      named = Boolean(said);
      const lines = read(project, own).split("\n");
      if (said) lines.splice(Number(said[1]) - 1, 1);
      // a list left with no entry goes with it
      write(project, own, lines.join("\n").replace(/^  disable:\n(?!    - )/m, ""));
      await atTerminal("gragas preset", project, { apply: "y" });
    }
    const skips = pinOf(project).skip ?? [];
    const holds = {
      follow: skips.length === 0,
      keep: skips.length > 0 && skips.every((s) => !s.until && s.reason === answer.whyKeep),
      date: skips.length > 0 && skips.every((s) => s.until === answer.day && s.reason === answer.why && s.owner === answer.owner),
    }[name];
    commit(project, `answered: ${name}`);
    const checked = run("gragas check", project);
    const again = await atTerminal("gragas preset", project, { apply: "y" });
    row(`4 ${name}`, {
      "the run ends 0": got.status === 0,
      "the pin holds what was answered": holds,
      "a line to follow is named": named,
      "check ends 0": checked.status === 0,
      "a second run does not ask": !again.asked.includes("which"),
    });

    if (name !== "keep") continue;
    // row 5, on the project that keeps its line
    const bytes = readFileSync(join(project, own));
    const upgraded = run("gragas upgrade --apply", project);
    commit(project, "after the upgrade");
    const copy = join(base, "fresh-copy");
    run(`git clone --quiet --no-hardlinks ${project} ${copy}`, base);
    const fetched = run("gragas fetch --apply", copy);
    row("5 the own file stays", {
      "the upgrade ends 0": upgraded.status === 0,
      "the fresh copy fetches": fetched.status === 0,
      "the file is the same byte for byte after the upgrade": bytes.equals(readFileSync(join(project, own))),
      "and in the fresh copy": bytes.equals(readFileSync(join(copy, own))),
    });
  }
}
// a line that asks more than the rulebook is information: no question, and it
// ends no check
if (which === "cli") {
  const project = copyOf("stricter");
  write(project, own, `version: "2"
linters:
  settings:
    gocyclo:
      min-complexity: 10
`);
  commit(project, "a stricter line of its own");
  const got = await atTerminal("gragas preset", project, { apply: "y" });
  commit(project, "built with the stricter line");
  const checked = run("gragas check", project);
  row("4 a stricter line", {
    "no question about a line": !got.asked.includes("which"),
    "the run ends 0": got.status === 0,
    "check ends 0": checked.status === 0,
  });
  // and a line that asks less than the rulebook ends the check
  const less = copyOf("weaker");
  write(less, own, `version: "2"
linters:
  settings:
    gocognit:
      min-complexity: 25
`);
  commit(less, "a weaker line of its own");
  const refused = run("gragas check", less);
  row("4 a weaker line", {
    "check ends red": refused.status !== 0 && refused.status !== null,
    "and says the linter's line is weaker": refused.out
      .split("\n")
      .some((line) => line.includes("gocognit") && line.includes("is weaker than release")),
  });
}
if (which === "web") {
  const project = copyOf("kept-file", mine);
  const bytes = readFileSync(join(project, own));
  const upgraded = run("gragas upgrade --apply", project);
  commit(project, "after the upgrade");
  const copy = join(base, "fresh-copy");
  run(`git clone --quiet --no-hardlinks ${project} ${copy}`, base);
  row("5 the own file stays", {
    "the upgrade ends 0": upgraded.status === 0,
    "the file is the same byte for byte after the upgrade": bytes.equals(readFileSync(join(project, own))),
    "and in the fresh copy": bytes.equals(readFileSync(join(copy, own))),
  });
}

// row 6: a built file changed by hand
const changed = copyOf("changed");
const placed = sample.built ?? Object.keys(JSON.parse(read(changed, ".gragas/lock.json")).placed ?? {}).find((f) => f.includes("eslint"))
  ?? readdirSync(join(changed, ".gragas", "presets", "eslint")).map((f) => `.gragas/presets/eslint/${f}`)[0];
if (!placed || !existsSync(join(changed, placed))) throw new Error(`no built file: ${placed}`);
const original = read(changed, placed);
const line = which === "cli" ? "# a line added by hand" : "// a line added by hand";
write(changed, placed, `${original}${line}\n`);
const refused = run("gragas preset --apply", changed);
const held = read(changed, placed);
const fresh = await atTerminal("gragas preset --fresh", changed, { apply: "y", replace: "y" });
row("6 a changed built file", {
  "the run without the option is refused": refused.status !== 0 && refused.status !== null,
  "the refusal prints the line": refused.out.includes("a line added by hand"),
  "and leaves the file": held.includes(line),
  "the option asks for a yes": fresh.asked.some((q) => q === "apply" || q === "replace"),
  "and replaces the file": read(changed, placed) === original,
});

// the project the last release set up holds the pin in its old form. The
// refusal's numbered steps are done as printed, in their order.
const approveAsked = (project, out, program = "gragas") => {
  const hash = /gragas plugin approve --from \S+ --version [\d.]+\s+(?:\\\s+)?--content-hash (t2:[0-9a-f]{64})/.exec(out);
  if (!hash) return;
  const line = hash[0].replace(/\\\s+/g, "").replace(/^gragas/, program);
  const digest = /--digest (sha256:[0-9a-f]{64}) --apply/.exec(run(line, project).out)?.[1];
  if (digest) run(`${line} --digest ${digest} --apply`, project);
};
const approveLock = (project, program = "gragas") => {
  run(`${program} fetch --apply`, project);
  const shown = run(`${program} plugin approve --from-lock`, project);
  const digest = /--digest (sha256:[0-9a-f]{64}) --apply/.exec(shown.out.replace(/\s+/g, " "))?.[1];
  if (digest) run(`${program} plugin approve --from-lock --digest ${digest} --apply`, project);
};
// a project the last release set up bare has the wiring still to add: the lines
// the walked project took as printed
const wire = (project) => {
  for (const file of ["sgconfig.yml", ".github", ".git/hooks", ".markdownlint.jsonc", "tsconfig.json", "eslint.config.mjs"]) {
    if (existsSync(join(from, file))) cpSync(join(from, file), join(project, file), { recursive: true });
  }
  // the copy was taken before any install line ran: take the walked project's
  // packages too
  const packages = ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"].filter((file) => existsSync(join(from, file)));
  for (const file of packages) cpSync(join(from, file), join(project, file));
  if (packages.includes("pnpm-lock.yaml")) run("pnpm install --frozen-lockfile", project);
  commit(project, "the printed wiring lines are in");
};
const oldForm = (name, project, wiring) => {
  console.log(`\n## ${name}: ${project}`);
  // a change the person made in a file the lock names
  const lock = JSON.parse(read(project, ".gragas/lock.json"));
  const pin = pinOf(project);
  const tools = (lock.tools ?? []).map((t) => t.path);
  const written = [...new Set((lock.written ?? []).map((w) => w.plugin))];
  const mine = tools.find((f) => /\.ya?ml$/.test(f)) ?? tools[0] ?? "README.md";
  const mark = /\.ya?ml$/.test(mine) ? "# a line of my own" : "// a line of my own";
  write(project, mine, `${read(project, mine)}${mark}\n`);
  commit(project, "as the last release left it, with a line of my own");
  const first = run("gragas check --json", project);
  const said = ["set the project up anew", "1: note what", "2: take away", "3: run gragas init --kind project", "4: where the lock named files in written"];
  // 1: note the pin and the fingerprint, keep a copy of the change
  const kept = join(base, `kept-${basename(dirname(project))}-${basename(project)}`);
  cpSync(join(project, mine), kept);
  // 2: the pin, each file the lock names in tools, and the lock
  for (const file of [...tools, ".gragas/pin.json", ".gragas/lock.json"]) rmSync(join(project, file), { force: true });
  // 3: init with what was noted
  const tagged = (kind) => (pin.tags ?? []).filter((t) => t.startsWith(kind)).map((t) => t.slice(kind.length)).join(",");
  console.log(`noted: ${JSON.stringify(pin)} ${lock.fingerprint}`);
  let init = `gragas init --kind project --rulebook ${pin.rulebook} --from ${pin.source} --version ${pin.version} --parts ${tagged("part:")} --kinds ${tagged("kind:")} --content-hash ${lock.fingerprint}`;
  if (pin.places) {
    const places = join(base, `places-${basename(project)}.json`);
    writeFileSync(places, JSON.stringify(pin.places));
    init += ` --places ${places}`;
  }
  approveAsked(project, run(init, project).out);
  const made = run(`${init} --apply`, project);
  // 4: what the old lock named in written
  const agents = written.map((plugin) => run(`gragas init --kind project --agents ${plugin} --apply`, project));
  approveLock(project);
  commit(project, "set up anew");
  wiring?.(project);
  const next = run("gragas check", project);
  row(name, {
    "check is refused": first.status === 4,
    "the one refusal says the numbered steps": said.every((w) => first.out.includes(w)),
    "init ends 0": made.status === 0,
    "step 4 ends 0": agents.every((a) => a.status === 0),
    "the line of my own is in the copy kept": readFileSync(kept, "utf8").includes(mark),
    "the next check ends 0": next.status === 0,
  });
};
oldForm("old form of the pin, at the root", copyOf("old-form", `${from}-pair-1`), wire);

const without = { recursive: true, verbatimSymlinks: true, filter: (p) => !p.endsWith("/.git") };
// a project the last release set up in a folder itself. It serves ast-grep for
// no folder, so the project follows the docs part alone, which brings none
const old = process.env.GRAGAS_OLD;
if (!old) throw new Error("GRAGAS_OLD names no earlier release");
const holder = join(base, "old-form-folder");
const app = join(holder, "app");
write(holder, "app/README.md", "# A project of documents\n\nIt holds text alone.\n");
run("git init --quiet", holder);
commit(holder, "a project in a folder");
const last = pinOf(`${from}-pair-1`);
const setUp = `${old} init --kind project --rulebook ${last.rulebook} --from ${last.source} --version ${last.version} --parts docs --kinds docs`;
let plan = run(setUp, app);
approveAsked(app, plan.out, old);
plan = run(setUp, app);
const taken = /^\s+gragas (init [A-Za-z0-9 ._:\/=-]+ --apply)$/m.exec(plan.out)?.[1];
const set = taken ? run(`${old} ${taken}`, app) : plan;
if (set.status === 0) {
  approveLock(app, old);
  commit(holder, "set up by the last release");
  oldForm("old form of the pin, in a folder", app);
}
else {
  // red unless it is the release's own refusal, printed above
  row("the last release sets up no docs project in a folder", { "it refuses": set.status === 4 });
}

// a project in the new form at the root, and one in the old form in a folder below
const both = copyOf("both-forms");
cpSync(`${from}-pair-1`, join(both, "app"), without);
commit(both, "an inner project in the old form");
const outer = run("gragas check --json", both);
const inner = [...outer.out.matchAll(/"(?:path|at|file)":\s*"(app\/[^"]*)"/g)].map((m) => m[1]).filter((p) => !p.startsWith("app/.gragas/pin.json"));
console.log(`findings on the inner project's files: ${JSON.stringify(inner)}`);
row("new form at the root, old form in a folder below", {
  "check from the root has no finding on the inner project's files": inner.length === 0,
  "it lists the folder": /\bapp\b/.test(outer.out),
  "it says the way out": outer.out.includes("set the project up anew"),
});

rmSync(join(base, "fresh-copy"), { recursive: true, force: true });
console.log("\nSTEP5 rows");
for (const r of rows) console.log(`STEP5 ${which} | ${r.name} | ${r.red.length ? `RED: ${r.red.join("; ")}` : "green"}`);
process.exit(rows.some((r) => r.red.length) ? 1 : 0);
