// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing, and with no
// merge base the bad side does not pass.
import { required } from "../shared.mjs";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check, ENTRIES } from "../check.mjs";
import { check as judged } from "../check.mjs";
import { asRunner as runnerInput } from "../../runner-input.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));

function read(dir) {
	const files = {};
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

for (const { entry, pair, path, places, options } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	const run = (side, withBase = true) => {
		const files = read(join(dir, side, "after"));
		const before = withBase ? read(join(dir, side, "before")) : undefined;
		return check(asRunner({ entries: [{ entry, places, options }], files, before }));
	};
	test(`${entry} over ${pair}`, () => {
		// A records file the change adds is said in a note, which is no finding.
		const { notes, ...good } = run("good");
		assert.deepEqual(good, { findings: [], notJudged: [] });
		const { findings, notJudged } = run("bad");
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === path), `found at ${findings.map((f) => f.path)}, not at ${path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
	test(`${entry} with no merge base is not judged`, () => {
		assert.deepEqual(run("good", false).notJudged.map((n) => n.entry), [entry]);
	});
}

const one = (entry, places, before, files) => check(asRunner({ entries: [{ entry, places }], files, before }));

test("an edit of the record of no document is not a document", () => {
	const places = { "behaviour-records": ["commands.json"], documents: ["docs/**"], "no-docs": "docs/no-docs.json" };
	const record = (rows) => JSON.stringify({ none: rows });
	const got = one("docs-samples-3", places, { "commands.json": "1", "docs/no-docs.json": record([]) }, { "commands.json": "2", "docs/no-docs.json": record([{ path: "other", why: "" }]) });
	assert.equal(got.findings.length, 1);
});

test("a place that takes nothing is not judged", () => {
	const got = one("web-delivery-5", { surfaces: ["pages/**"], "surface-signatures": "s.json" }, { "a.ts": "" }, { "a.ts": "" });
	assert.equal(got.notJudged.length, 1);
});

test("a counter with no hyphen is refused", () => {
	// The made-up ids are put together from two parts, so that no line holds a whole one.
	for (const id of ["D" + "2", "ADR_" + "3", "12"]) {
		const got = one("arch-decisions-5", { "id-files": ["d.md"] }, { "d.md": "" }, { "d.md": `## ${id}\n` });
		assert.equal(got.findings.length, 1, id);
	}
	const sections = one("arch-decisions-5", { "id-files": ["d.md"] }, { "d.md": "## a-slug\n" }, { "d.md": "## a-slug\n### 1.1\n### 1.2\n### D" + "2.1\n" });
	assert.deepEqual(sections.findings, []);
});

test("every entry has a pair", () => {
	assert.deepEqual(pairs.map((p) => p.entry).sort(), Object.keys(ENTRIES).sort());
});

test("a require block with a comment, a replacing module and an alias are all read", () => {
	const x = { json: (path, files) => JSON.parse(files[path]) };
	const mod = "require ( // direct\n\ta.test/one v1.0.0\n)\nreplace a.test/one => b.test/two v1.0.0\nreplace a.test/three => ./three\n";
	assert.deepEqual(required(x, "go.mod", { "go.mod": mod }), ["a.test/one", "b.test/two"]);
	assert.deepEqual(required(x, "package.json", { "package.json": '{"dependencies":{"x":"npm:@o/other@1.0.0"}}' }), ["@o/other"]);
});

// What an entry cannot judge is said, not passed.
{
	const run = (entry, places, files, before, options) => judged(runnerInput({ entries: [{ entry, places, options }], files, before }));
	const unjudged = (got, reason) => assert.ok(got.notJudged.some((n) => reason.test(n.reason)), JSON.stringify(got));
	const found = (got, message) => assert.ok(got.findings.some((f) => message.test(f.message)), JSON.stringify(got));
	const j = JSON.stringify;

	const budgets = (file) => j({ runs: [{ run: file, budget_cpu: 2, measured_cpu: 1, budget_memory: 2, measured_memory: 1, machine: "m", date: "2026-01-01" }] });
	const runs = { "recurring-runs": ["units/*.timer"], "run-budgets": "b.json" };
	const moved = (got) => unjudged(got, /^new\.json is not at the merge base$/);

	test("run budgets that moved are not compared with nothing", () => {
		const got = run("daemon-resilience-7", { ...runs, "run-budgets": "new.json" }, { "new.json": budgets("units/a.timer"), "units/a.timer": "1" }, { "b.json": budgets("units/a.timer"), "units/a.timer": "1" });
		moved(got);
	});

	test("a run that moved and changed under one measure is found", () => {
		const got = run("daemon-resilience-7", runs, { "b.json": budgets("units/b.timer"), "units/b.timer": "2" }, { "b.json": budgets("units/a.timer"), "units/a.timer": "1" });
		found(got, /moved and changed/);
	});

	test("a ban list, a no-docs record or a refactor record that moved is not compared with nothing", () => {
		const bans = j({ banned: [{ name: "l", trigger: "t", family: ["l"] }] });
		moved(run("supply-intake-8", { "banned-libraries": "new.json" }, { "new.json": bans }, { "banned.json": bans }));
		const none = j({ none: [] });
		const docs = { "behaviour-records": ["c.txt"], documents: ["docs/**"], "no-docs": "new.json" };
		moved(run("docs-samples-3", docs, { "c.txt": "2", "new.json": none }, { "c.txt": "1", "n.json": none }));
		const rows = j({ refactors: [] });
		moved(run("arch-structure-8", { "live-paths": ["src/**"], "refactor-records": "new.json" }, { "new.json": rows }, { "src/a.ts": "a", "r.json": rows }));
	});

	test("release days that are no number are not judged", () => {
		const places = { manifests: ["package.json"], "intake-record": "i.json" };
		const got = run("supply-intake-3", places, { "package.json": j({ dependencies: { a: "1" } }), "i.json": j({ intake: [] }) }, { "package.json": "{}" }, { today: "2026-12-24", releaseDays: "1y" });
		unjudged(got, /releaseDays is not a number/);
	});

	test("one pattern of a place that matches nothing is named", () => {
		const tree = { "src/a.ts": "a" };
		unjudged(run("arch-structure-8", { "live-paths": ["src/**", "gone/**"], "refactor-records": "r.json" }, tree, tree), /gone\/\*\* matches nothing/);
	});
}

test("arch-structure-8: base settings that name another refactor-records, or can't be read, leave it not judged", () => {
	const row = pairs.find((p) => p.entry === "arch-structure-8" && p.pair === "arch.structure.8/1");
	const dir = join(here, "pairs", ...row.pair.split("/"), "good");
	const files = { ...read(dir), ...read(join(dir, "after")) };
	const before = read(join(dir, "before"));
	const named = { ...row.places };
	const run = (basePlaces, was = before) =>
		judged(runnerInput({ entries: [{ entry: row.entry, places: named, options: row.options, basePlaces }], files, before: was }));
	const unjudged = (got, words) => assert.ok(got.notJudged.some((n) => n.reason.includes(words)), JSON.stringify(got));
	unjudged(run({ ...named, "refactor-records": "elsewhere/x" }), "name elsewhere/x for refactor-records");
	unjudged(run(null), "settings at the merge base can't be read");
	// A first adoption: the base holds neither the settings nor the file, and one line says so.
	const was = { ...before };
	for (const path of [named["refactor-records"]].flat()) delete was[path];
	const got = run({}, was);
	assert.ok(got.notes?.some((n) => n.message.endsWith("nothing to compare with")), JSON.stringify(got));
});

test("supply-bumps-1: what counts as a bump, and what may stand beside one", () => {
	const j = JSON.stringify;
	const places = { manifests: ["package.json", "go.mod"] };
	const npm = (deps) => j({ dependencies: deps });
	const gomod = (one, two) => `module m\n\nrequire (\n\ta.test/one ${one}\n\ta.test/two ${two} // indirect\n)\n`;
	const found = (before, files, options) => check(asRunner({ entries: [{ entry: "supply-bumps-1", places, options }], files, before })).findings.map((f) => f.path);
	const old = { "package.json": npm({ a: "1", b: "1" }), "go.mod": gomod("v1.0.0", "v1.0.0"), "a.ts": "1", "go.sum": "1", "vendor/a/x.go": "1" };
	const bumped = { ...old, "package.json": npm({ a: "2", b: "1" }) };
	// One bump with what a package manager writes beside it.
	assert.deepEqual(found(old, { ...bumped, "go.sum": "2", "vendor/a/x.go": "2" }), []);
	assert.deepEqual(found(old, { ...bumped, "a.ts": "2" }), ["a.ts"]);
	// An indirect requirement is not a direct bump, and a dependency added or dropped is none.
	assert.deepEqual(found(old, { ...old, "go.mod": gomod("v1.0.0", "v2.0.0"), "a.ts": "2" }), []);
	assert.deepEqual(found(old, { ...old, "package.json": npm({ a: "1", c: "1" }), "a.ts": "2" }), []);
	const two = { ...old, "package.json": npm({ a: "2", b: "1" }), "go.mod": gomod("v1.1.0", "v1.0.0") };
	assert.deepEqual(found(old, two), ["go.mod"]);
	// Names of one family count as one.
	const pair = { ...old, "package.json": npm({ "@f/x": "1", "@f/y": "1" }) };
	const both = { ...old, "package.json": npm({ "@f/x": "2", "@f/y": "2" }) };
	assert.deepEqual(found(pair, both), ["package.json"]);
	assert.deepEqual(found(pair, both, { families: ["@f/"] }), []);
});

test("supply-bumps-1: a manifest that comes or goes is no bump", () => {
	const places = { manifests: ["**/package.json"] };
	const npm = (v) => JSON.stringify({ dependencies: { r: v } });
	const found = (before, files) => check(asRunner({ entries: [{ entry: "supply-bumps-1", places }], files, before })).findings.map((f) => f.path);
	const one = { "a/package.json": npm("18"), "a/x.ts": "1" };
	const both = { ...one, "old/package.json": npm("17"), "old/x.ts": "1" };
	assert.deepEqual(found(both, one), []);
	assert.deepEqual(found(one, both), []);
	// A manifest that stays is still compared beside one that comes.
	assert.deepEqual(found(one, { ...both, "a/package.json": npm("19"), "a/x.ts": "2" }), ["a/x.ts", "old/x.ts"]);
});
