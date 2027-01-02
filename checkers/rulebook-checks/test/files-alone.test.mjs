// Which entries the runner can judge from a project's tracked files alone: files-alone.json, held to the checks
// by their own good and bad projects, both ways. The runner fills no place, no made file and no base.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { read } from "./pairs-run.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const listed = JSON.parse(readFileSync(new URL("files-alone.json", import.meta.url), "utf8"));

// The checkers that name no entries of their own. The list only shrinks.
const UNNAMED = ["coverage-floor", "name-lists", "package-pins", "tsconfig-overlay"];

// A good and a bad project for each entry whose checker keeps none on disk.
const go = { "go.mod": "module example.com/m\n" };
const hook = (...commands) => ({ ...go, "lefthook.yml": commands.map((run, n) => `j${n}:\n  run: ${run}\n`).join("") });
const licences = { "package.json": "{}\n", "licence-exceptions.json": "[]\n" };
const released = (...commands) => ({ ".github/workflows/release.yml": `on: [workflow_dispatch]\njobs:\n  release:\n    steps:\n${commands.map((run) => `      - run: ${run}\n`).join("")}` });
const embedding = (pattern) => ({ ...go, "web/embed.go": `package web\n\n//go:embed ${pattern}\nvar page embed.FS\n`, "web/dist/.gitkeep": "" });
const PLANTED = {
	"fuzz-targets/tests-generated-1": [{ "p/p_test.go": "package p\n" }, { "p/p.go": "package p\n" }],
	"gate-records/exit-fields": [{ "calls.json": '{"allow":[]}\n' }, { "calls.json": '{"allow":[{"path":"a.go"}]}\n' }],
	"structure/daemon-lifecycle-4": [embedding("dist"), embedding("all:dist")],
	"gate-steps/softened-gate": [hook("golangci-lint run"), hook("golangci-lint run --issues-exit-code=0")],
	"gate-steps/shell-linted": [
		{ ...hook("shellcheck scripts/a.sh"), "scripts/a.sh": "#!/bin/sh\necho ok\n" },
		{ ...hook("echo ok"), "scripts/a.sh": "#!/bin/sh\necho ok\n" },
	],
	"gate-steps/line-ends": [{ ".gitattributes": "* text=auto eol=lf\n" }, { ".gitattributes": "* text=auto\n" }],
	"gate-steps/secrets-scanned": [
		{ "lefthook.yml": "pre-commit:\n  jobs:\n    - run: gitleaks git --staged --redact\npre-push:\n  jobs:\n    - run: gitleaks git --redact\n" },
		{ "lefthook.yml": "pre-commit:\n  jobs:\n    - run: gitleaks git --staged --redact\n" },
	],
	"gate-steps/module-sums": [hook("go mod verify"), hook("go mod download")],
	"gate-steps/vet-32-bit": [hook("GOARCH=386 go build ./...", "GOARCH=386 go vet ./..."), hook("GOARCH=386 go build ./...", "go vet ./...")],
	"gate-steps/golden-written": [hook("go test ./..."), hook("go test ./... -update")],
	"gate-steps/cached-test-run": [hook("go test -count=1 ./..."), hook("go test ./...")],
	"gate-steps/go-race-release": [
		{ ...hook("go test -race ./..."), "a.go": "package a\n\nfunc f() {\n\tgo func() {}()\n}\n" },
		{ ...hook("go test ./..."), "a.go": "package a\n\nfunc f() {\n\tgo func() {}()\n}\n" },
	],
	"gate-steps/own-scripts-gated": [
		{ "a.sh": "#!/bin/sh\necho ok\n", "hooks/pre-push": "#!/bin/sh\nshellcheck a.sh\nnode --test\n" },
		{ "a.sh": "#!/bin/sh\necho ok\n", "hooks/pre-push": "#!/bin/sh\nsh a.sh\n" },
	],
	"gate-steps/runner-flags-once": [
		{ "hooks/pre-push": "#!/bin/sh\ngo test -race ./a\n", ".github/workflows/t.yml": "jobs:\n  t:\n    steps:\n      - run: go test ./...\n" },
		{ "hooks/pre-push": "#!/bin/sh\ngo test -race ./a\n", ".github/workflows/t.yml": "jobs:\n  t:\n    steps:\n      - run: go test -race ./a\n" },
	],
	"gate-steps/supply-release-2": [released("oasdiff breaking a b", "git push origin v2.0.0"), released("git push origin v2.0.0", "oasdiff breaking a b")],
	"licence-exceptions/allowlist": [licences, licences],
	"licence-exceptions/spdx": [licences, licences],
	"licence-exceptions/exceptions": [licences, licences],
};

// A side with before/ and after/ is a change against its base, which the runner does not give.
const side = (dir) => read(existsSync(join(dir, "after")) ? join(dir, "after") : dir);

// The [good, bad] projects of an entry: planted above, in a folder of its name, or by its checker's pairs.json. A
// checker whose folders say neither is asked over every pair it has.
function projects(checker, entry) {
	const planted = PLANTED[`${checker}/${entry}`];
	if (planted) return [planted];
	const pairs = join(root, checker, "test", "pairs");
	const all = existsSync(pairs) ? readdirSync(pairs, { recursive: true }).filter((at) => existsSync(join(pairs, at, "good")) && existsSync(join(pairs, at, "bad"))) : [];
	const index = join(root, checker, "test", "pairs.json");
	const rows = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")).filter((row) => row.entry === entry).map((row) => row.pair) : [];
	const own = all.filter((at) => at === entry || rows.includes(at.split(sep).join("/")));
	const named = existsSync(index) || all.some((at) => !at.includes(sep));
	return (named ? own : all).map((at) => [side(join(pairs, at, "good")), side(join(pairs, at, "bad"))]);
}

const checkers = {};
for (const name of readdirSync(root).sort()) {
	const at = join(root, name, "check.mjs");
	if (existsSync(at)) checkers[name] = await import(pathToFileURL(at).href);
}
const every = Object.entries(checkers).flatMap(([checker, { ENTRIES }]) => Object.keys(ENTRIES ?? {}).map((entry) => `${checker}/${entry}`));

function ask(id, files, before) {
	const [checker, entry] = id.split("/");
	return checkers[checker].check(asRunner({ entries: [{ entry, options: { today: "2026-06-01" } }], files, ...(before && { before }) }));
}
const clean = { findings: [], notJudged: [] };

test("the list is sorted, names each entry once, and names none that is not there", () => {
	assert.deepEqual(listed, [...new Set(listed)].sort());
	assert.deepEqual(listed.filter((id) => !every.includes(id)), []);
	assert.deepEqual(Object.keys(checkers).filter((name) => !checkers[name].ENTRIES), UNNAMED);
	assert.deepEqual(Object.keys(PLANTED).filter((id) => !every.includes(id)), []);
});

for (const id of every) {
	const [checker, entry] = id.split("/");
	if (listed.includes(id)) {
		test(`${id} is judged from the files alone`, () => {
			const held = projects(checker, entry);
			assert.ok(held.length > 0, "no good and bad project of this entry was found");
			for (const [good, bad] of held) {
				assert.deepEqual(ask(id, good), clean);
				const got = ask(id, bad);
				assert.ok(got.findings.length > 0, "the bad project is not found");
				assert.deepEqual(got.notJudged, []);
				// The base changes nothing, so leaving it out hides nothing.
				for (const before of [{}, good]) assert.deepEqual(ask(id, bad, before), got);
			}
			assert.equal(ask(id, {}).notJudged.length, 1, "an empty project passes");
		});
	} else {
		test(`${id} needs more than the files, and says so`, () => {
			const held = projects(checker, entry);
			assert.ok(held.length > 0, "no good and bad project of this entry was found");
			assert.ok(held.some(([good, bad]) => ask(id, good).notJudged.length + ask(id, bad).notJudged.length > 0), "it is judged from the files alone: add it to files-alone.json");
			for (const [, bad] of held) {
				const got = ask(id, bad);
				assert.ok(got.findings.length + got.notJudged.length > 0, "the bad project passes in silence");
			}
		});
	}
}
