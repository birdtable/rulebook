// The runner reads the workflow init prints, held in testdata/printed.yml.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkStep, runnerAt, runSteps, stepsOf, without } from "./ci.mjs";
import { fromFolder, personEdits } from "./five.mjs";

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

test("a person writes the digest in and leaves a step with a named place out", () => {
  const got = personEdits(filled, "sha256:abc");
  assert.ok(got.text.includes("--digest sha256:abc --apply"));
  assert.deepEqual(got.changed, ["the approval's digest written into its place", "a step left out: <the install of the project's packages>"]);
  assert.equal(names(stepsOf(got.text)).at(-1), "run: golangci-lint run ./...");
  assert.equal(names(stepsOf(got.text)).length, names(stepsOf(filled)).length - 1);
});

test("only the download's address is read from a folder", () => {
  const got = fromFolder(printed, "/a/b");
  assert.ok(got.includes('"file:///a/b/gragas_${version}_$system.tar.gz"'));
  assert.throws(() => fromFolder(got, "/a/b"), /not in the file once/);
});
