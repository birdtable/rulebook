// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";

const check = (input) => checkInput(asRunner(input));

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

// A pair with before/ and after/ is a change against its base.
function run({ entry, places, options }, dir) {
	const change = existsSync(join(dir, "after"));
	const files = read(change ? join(dir, "after") : dir);
	const before = change ? read(join(dir, "before")) : undefined;
	return check({ entries: [{ entry, places, options }], files, before });
}

for (const one of pairs) {
	const dir = join(here, "pairs", ...one.pair.split("/"));
	test(`${one.entry} over ${one.pair}`, () => {
		assert.deepEqual(run(one, join(dir, "good")), { findings: [], notJudged: [] });
		const { findings, notJudged } = run(one, join(dir, "bad"));
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === one.path), `found at ${findings.map((f) => f.path)}, not at ${one.path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [one.entry, true, true]);
	});
}

test("every entry has a pair or a case of its own", () => {
	const covered = new Set([...pairs.map((p) => p.entry), ...CASES]);
	assert.deepEqual([...covered].sort(), Object.keys(ENTRIES).sort());
});

const CASES = [];

test("an entry with no merge base is not judged", () => {
	const got = check({ entries: [{ entry: "byte-budget-shrinks", places: { limits: "l.json" } }], files: {} });
	assert.deepEqual(got, { findings: [], notJudged: [{ entry: "byte-budget-shrinks", reason: "there is no merge base" }] });
});

test("a budget with every byte limit removed is a finding", () => {
	const input = { entries: [{ entry: "byte-budget-shrinks", places: { limits: "l.json" } }], files: { "l.json": "[]" }, before: { "l.json": '[{"name":"app","limit":"10 kB"}]' } };
	const got = check(input);
	assert.deepEqual(got.notJudged, []);
	assert.equal(got.findings.length, 1);
	assert.match(got.findings[0].message, /app is gone/);
});

const places = { lists: ["l.json"], limits: "l.json", manifest: "package.json", banned: "banned.json" };
const judge = (entry, files, before) => check({ entries: [{ entry, places }], files, before });
const reason = (got) => got.notJudged[0]?.reason ?? "";

test("a file the merge base lacks is green, and named in a note", () => {
	const manifest = '{"dependencies":{"a":"1"}}';
	for (const [entry, path, files] of [
		["allowed-list-shrinks", "l.json", { "l.json": '["x"]' }],
		["byte-budget-shrinks", "l.json", { "l.json": '[{"name":"app","limit":"10 kB"}]' }],
		["dependency-count-shrinks", "package.json", { "package.json": manifest }],
		["banned-present-shrinks", "package.json", { "package.json": manifest, "banned.json": '["a"]' }],
	]) {
		const got = judge(entry, files, {});
		// A banned dependency is newly present whatever the base holds.
		assert.deepEqual([got.findings.length, got.notJudged], [entry === "banned-present-shrinks" ? 1 : 0, []], entry);
		assert.deepEqual(got.notes.map((n) => n.message), [`${path} is not at the merge base: nothing to compare with`]);
	}
});

test("dependencies that are no object are not judged", () => {
	const was = { "package.json": '{"dependencies":{"a":"1"}}' };
	const got = judge("banned-present-shrinks", { "package.json": '{"dependencies":["left-pad"]}', "banned.json": '["left-pad"]' }, was);
	assert.match(reason(got), /package\.json/);
});

test("a banned name that is no text is not judged", () => {
	const manifest = '{"dependencies":{"a":"1"}}';
	const got = judge("banned-present-shrinks", { "package.json": manifest, "banned.json": '[{"name":"a"}]' }, { "package.json": manifest });
	assert.match(reason(got), /banned\.json/);
});

test("a new limit that is no byte size is named", () => {
	const got = check({
		entries: [{ entry: "byte-budget-shrinks", places: { limits: "s.json" } }],
		files: { "s.json": '[{"name":"a","limit":"1 kB"},{"name":"b","limit":"lots"}]' },
		base: { files: { "s.json": '[{"name":"a","limit":"1 kB"}]' } },
	});
	assert.match(got.notJudged[0]?.reason ?? "", /lots/);
});

test("base settings that name another limits file, or can't be read, leave the budget not judged", () => {
	const files = { "l.json": '[{"name":"app","limit":"10 kB"}]' };
	const run = (basePlaces) => check({ entries: [{ entry: "byte-budget-shrinks", places: { limits: "l.json" }, basePlaces }], files, before: files });
	assert.ok(run({ limits: "old.json" }).notJudged[0].reason.includes("name old.json for limits"));
	assert.ok(run(null).notJudged[0].reason.includes("can't be read"));
});
