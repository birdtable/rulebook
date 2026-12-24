// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { one, pairsCheck, places } from "./run.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));

function read(dir) {
	const files = {};
	if (!existsSync(dir)) return files;
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// A pair with before/ and after/ is a change against its base. boundaries.json is what the job made, and
// places.json is what this side says where its files lie, over the folder's own.
function run(entry, dir) {
	const before = existsSync(join(dir, "before")) ? read(join(dir, "before")) : undefined;
	const all = existsSync(join(dir, "after")) ? read(join(dir, "after")) : read(dir);
	const { "boundaries.json": text, "places.json": own, ...files } = all;
	const made = text === undefined ? {} : { boundaries: { path: "boundaries.json", text } };
	return pairsCheck({ entries: [{ entry, places: { ...places, ...JSON.parse(own ?? "{}") }, made }], files, before });
}

for (const { entry, pair, path } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(run(entry, join(dir, "good")), { findings: [], notJudged: [] });
		const bad = run(entry, join(dir, "bad"));
		assert.deepEqual(bad.notJudged, []);
		assert.ok(bad.findings.some((f) => f.path === path && f.entry === entry), JSON.stringify(bad.findings));
	});
}

const laid = { parameters: "project.json", layers: { core: ["internal/core/**"], all: ["cmd/**", "internal/**", "pkg/**", "tool/**"] }, "library-adapters": { mailer: ["internal/mail/**"] } };
const program = (files, { kind = "cli", placed = laid } = {}) => one("go-layout-1", { "go.mod": "module example.org/p\n", "project.json": JSON.stringify({ kind }), ...files }, { placed });
const said = (got) => got.findings.map((f) => f.message).sort();
const main = "// Command p.\npackage main\n";

test("a pkg folder, a main outside cmd, a package outside the two folders and an adapter outside the host are found", () => {
	assert.deepEqual(said(program({ "pkg/a/a.go": "package a\n" })), ["pkg/a: a folder is named pkg", "pkg/a: a package outside cmd/ and internal/"]);
	assert.deepEqual(said(program({ "tool/main.go": main })), ["tool: a main package outside cmd/<name>/"]);
	assert.deepEqual(said(program({ "internal/mail/m.go": "package mail\n" })), ["internal/mail: an adapter outside internal/host/"]);
	assert.deepEqual(said(program({ "other/o.go": "package other\n" })), ["other: a package in no layer", "other: a package outside cmd/ and internal/"]);
});

test("the laid out program, its tests and unread folders, and a library are clean", () => {
	const files = { "cmd/p/main.go": main, "internal/core/a.go": "package core\n", "vendor/x/pkg/y/y.go": "package y\n", "tools/g/main.go": main, "p_test.go": "package p_test\n", "gen.go": "//go:build ignore\n\npackage main\n" };
	assert.deepEqual(program(files), { findings: [], notJudged: [] });
	assert.deepEqual(program({ "pkg/a/a.go": "package a\n" }, { kind: "lib" }), { findings: [], notJudged: [] });
});

test("no kind is not judged, and an unfilled table leaves the other parts judged", () => {
	const none = program({ "tool/main.go": main }, { kind: "" });
	assert.equal(none.findings.length, 0);
	assert.equal(none.notJudged.length, 1);
	const part = program({ "tool/main.go": main }, { placed: { parameters: "project.json" } });
	assert.equal(part.findings.length, 1);
	assert.equal(part.notJudged.length, 2);
});

test("a core package under the host folder is found", () => {
	const placed = { ...laid, layers: { core: ["internal/host/rules/**"] } };
	assert.deepEqual(said(program({ "internal/host/rules/r.go": "package rules\n" }, { placed })), ["internal/host/rules: a core package under internal/host/"]);
});

test("an adapter named by a file pattern is held to the host folder", () => {
	for (const pattern of ["internal/mail/*.go", "internal/mail/*", "internal/mail/m.go"]) {
		const placed = { ...laid, "library-adapters": { mailer: [pattern] } };
		assert.deepEqual(said(program({ "internal/mail/m.go": "package mail\n" }, { placed })), ["internal/mail: an adapter outside internal/host/"], pattern);
	}
});

test("a library is exempt by the word lib alone", () => {
	for (const kind of ["library", "platform-library", undefined]) {
		const got = program({ "pkg/a/a.go": "package a\n" }, { kind: kind ?? null });
		assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1], String(kind));
	}
});
