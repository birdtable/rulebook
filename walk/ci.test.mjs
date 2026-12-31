// The runner reads the workflow init prints, held in testdata/printed.yml.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { nothingToUpgrade } from "./beside.mjs";
import { checkStep, nextStep, runnerAt, runSteps, stepsOf, without } from "./ci.mjs";
import { fromFolder, listsChecked, personEdits, refused } from "./five.mjs";

const printed = readFileSync(new URL("testdata/printed.yml", import.meta.url), "utf8");
const names = (steps) => steps.map((s) => s.name ?? "uses");

test("every step of the printed file is read, one-line runs and comments too", () => {
  const steps = stepsOf(printed);
  assert.equal(steps.at(-1).name, checkStep);
  assert.deepEqual(steps.at(-1).run, ["gragas check --ci"]);
  assert.deepEqual(steps.find((s) => s.name === "fetch the rulebook's release").run, ["gragas fetch --apply"]);
  assert.deepEqual(steps.env, { GRAGAS_GIT: "/usr/bin/git" });
});

test("a step taken out takes its own lines and no comment or neighbour", () => {
  const cut = without(printed, "fetch the rulebook's release");
  assert.deepEqual(names(stepsOf(cut)), names(stepsOf(printed)).filter((n) => n !== "fetch the rulebook's release"));
  assert.equal(cut.split("\n").length, printed.split("\n").length - 2);
});

test("a step gets the job's env and the branch the push event would name", () => {
  const work = mkdtempSync(join(tmpdir(), "ci-"));
  try {
    const steps = stepsOf(printed).filter((s) => s.name === checkStep);
    steps.env = stepsOf(printed).env;
    steps[0].run = ['echo "$GRAGAS_GIT $GRAGAS_BASE_REF"'];
    const [seen] = runSteps(steps, work, runnerAt(work, "main"));
    assert.equal(seen.out, "/usr/bin/git origin/main\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// what init appends for a Go project that also runs node: unnamed steps, and a
// place it could not fill
const filled = `${printed}      - run: |
          <the install of the project's packages>
      - run: |
          golangci-lint run ./...
`;

test("an appended step is read, named by its first line", () => {
  assert.deepEqual(names(stepsOf(filled)).slice(-2), ["run: <the install of the project's packages>", "run: golangci-lint run ./..."]);
});

test("a comment at the head of a block is no command of the step", () => {
  const got = stepsOf(`${printed}      # why\n      - run: | # zizmor: ignore[adhoc-packages]\n          npm install --prefix "$RUNNER_TEMP/a" a@1.0.0\n`);
  assert.deepEqual(got.at(-1).run.filter(Boolean), ['npm install --prefix "$RUNNER_TEMP/a" a@1.0.0']);
});

test("a person writes the digest in and leaves a step with a named place out", () => {
  const got = personEdits(filled, "sha256:abc");
  assert.ok(got.text.includes("--digest sha256:abc --apply"));
  assert.deepEqual(got.changed, ["the approval's digest written into its place", "a step left out: <the install of the project's packages>"]);
  assert.equal(names(stepsOf(got.text)).at(-1), "run: golangci-lint run ./...");
  assert.equal(names(stepsOf(got.text)).length, names(stepsOf(filled)).length - 1);
});

test("a uses step's places are named, and every step the walk does not play", () => {
  const text = printed.replace("    steps:\n", "    steps:\n      - uses: actions/setup-node@abc # v7\n        with:\n          node-version: <the version of node>\n");
  const got = personEdits(text, null);
  assert.equal(got.changed[0], "a person writes <the version of node> in the step uses actions/setup-node@abc");
  // with no digest known nothing is written, and the step that wants it is left out
  assert.match(got.changed[1], /^a step left out: /);
  assert.equal(got.changed.length, 2);
  assert.equal(got.notPlayed[0], "uses actions/setup-node@abc");
  assert.equal(got.notPlayed.length, 2);
});

test("a listed rule counts only as checked", () => {
  assert.ok(listsChecked("  - go.errors.1 (must, active): checked in part\n", "go.errors.1"));
  assert.ok(listsChecked("go.errors.1 (must, active): checked; skipped in a", "go.errors.1"));
  for (const state of ["waiting, x", "not checked, y", "text only", "left out", "not taken"]) {
    assert.ok(!listsChecked(`go.errors.1 (must, active): ${state}\n`, "go.errors.1"), state);
  }
  assert.ok(!listsChecked("go.errors.10 (must, active): checked", "go.errors.1"));
});

test("a red run is a refusal only in the refusal's words", () => {
  assert.ok(refused({ ok: false, out: "the release is not the tree the lock accepted" }));
  assert.ok(refused({ ok: false, out: "the cached release 8.0.0 of gragas-rules is not held to the lock, and is not read: x" }));
  assert.ok(!refused({ ok: false, out: "gragas: command not found" }));
  assert.ok(!refused({ ok: true, out: "is not the tree the lock accepted" }));
});

test("the played runner holds no folder the job made", () => {
  const work = mkdtempSync(join(tmpdir(), "ci-"));
  const { PATH, RUNNER_TEMP } = process.env;
  try {
    process.env.RUNNER_TEMP = join(work, "job");
    process.env.PATH = [join(work, "job", "tools"), join(work, "job", "tools", "npm", "bin"), join(work, "job", "walk-node"), PATH].join(":");
    const got = runnerAt(work, "main").env.PATH.split(":");
    assert.deepEqual(got.filter((p) => p.startsWith(join(work, "job"))), []);
  } finally {
    process.env.PATH = PATH;
    if (RUNNER_TEMP === undefined) delete process.env.RUNNER_TEMP;
    else process.env.RUNNER_TEMP = RUNNER_TEMP;
    rmSync(work, { recursive: true, force: true });
  }
});

test("only the download's address is read from a folder", () => {
  const got = fromFolder(printed, "/a/b");
  assert.ok(got.includes('"file:///a/b/gragas_${version}_$system.tar.gz"'));
  assert.throws(() => fromFolder(got, "/a/b"), /not in the file once/);
});

test("the step init names is run as given, and only a git add of named paths is one", () => {
  const next = (line) => nextStep(JSON.stringify({ command: "init", next: line }));
  assert.deepEqual(next("git add -- .gragas/presets"), ["git", "add", "--", ".gragas/presets"]);
  assert.deepEqual(next("git add -- .gragas/presets web/.gragas/presets"), ["git", "add", "--", ".gragas/presets", "web/.gragas/presets"]);
  assert.throws(() => next(undefined), /names no next step/);
  assert.throws(() => next(""), /names no next step/);
  const others = [
    "git add -A", "git add .gragas/presets", "git add --", "git add -- .", "git add -- ./", "git add -- .gragas/presets ..", "git add -- .gragas/..",
    "git add -- :/", "git add -- *", "git add -- .gragas/presets; id", "git add -- .gragas/presets && id",
    "git add -- $(id)", "git add -- .gragas/presets\nid", "git add -- 'a b'", "gragas plugin add <folder>",
  ];
  for (const line of others) assert.throws(() => next(line), /no git add of named paths/, line);
});

test("an upgrade with nothing to write is told from a plan that is missing", () => {
  const done = "  done       .gragas/lock.json holds release 8.0.0 of gragas-rules, and its source lists\n" +
    "             none newer that is not withdrawn: nothing to upgrade\n";
  assert.equal(nothingToUpgrade({ status: 0, out: done }), true);
  assert.equal(nothingToUpgrade({ status: 1, out: done }), false);
  assert.equal(nothingToUpgrade({ status: 0, out: "What changes\n  the lock keeps release 8.0.0\n" }), false);
});
