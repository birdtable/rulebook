// tests.runners.3: the runner's race and shuffle flags are written in one gate file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../check.mjs";

const run = (files) => check({ entries: [{ entry: "runner-flags-once" }], files });
const green = (files) => assert.deepEqual(run(files), { findings: [], notJudged: [] }, JSON.stringify(files));
const red = (files, paths) => {
	const done = run(files);
	assert.deepEqual(done.notJudged, [], JSON.stringify(files));
	assert.deepEqual(done.findings.map((f) => f.path), paths, JSON.stringify(done));
};
const open = (files) => {
	const done = run(files);
	assert.deepEqual(done.findings, [], JSON.stringify(files));
	assert.equal(done.notJudged.length, 1, JSON.stringify(done));
};

const hook = (command) => `#!/bin/sh\n${command}\n`;
const flow = (command) => `jobs:\n  t:\n    steps:\n      - run: ${command}\n`;
const W = ".github/workflows/t.yml";

test("a flag written in one gate file passes", () => {
	green({ "hooks/pre-push": hook("go test -race -shuffle=on ./a\ngo test -race ./b"), [W]: flow("go test ./...") });
	green({ "hooks/pre-push": hook("go test -race ./a"), [W]: flow("go test -shuffle=on ./a") });
	green({ "hooks/pre-push": hook("go test -race ./a"), [W]: flow("go test -race=false -shuffle=off ./a") });
	// A build with the detector is no run of the test runner.
	green({ "hooks/pre-push": hook("go test -race ./a"), [W]: flow("go build -race ./a") });
});

test("a flag written in two gate files is found at the second", () => {
	red({ "hooks/pre-push": hook("go test -race ./a"), [W]: flow("go test -race ./a") }, ["hooks/pre-push"]);
	red({ Makefile: "t:\n\t@go test -shuffle=on ./a\n", [W]: flow("go test -shuffle 1 ./a") }, ["Makefile"]);
	red({ "Taskfile.yml": "tasks:\n  t: gotestsum -- -race ./a\n", [W]: `env:\n  GOFLAGS: -race\n${flow("go test ./a")}` }, ["Taskfile.yml"]);
	red({ "package.json": '{"scripts":{"t":"vitest run --sequence.shuffle"}}', "lefthook.yml": "pre-push:\n  jobs:\n    - run: npx jest --randomize\n" }, ["package.json"]);
});

test("what can't be read is not judged", () => {
	open({ "a.go": "package a\n" });
	open({ "hooks/pre-push": hook("go test $FLAGS ./a") });
	open({ [W]: "jobs:\n  t:\n    uses: o/r/.github/workflows/t.yml@v1\n" });
});
