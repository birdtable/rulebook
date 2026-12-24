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

// The drafted pair of exit-fields is a Go comment, which takes a parser: the allow-file half is planted here.
const CASES = ["exit-fields"];

const one = (entry, files, places, before, options) => check({ entries: [{ entry, places, options }], files, before });

test("exit-fields finds an allow row with no owner and passes a whole one", () => {
	const row = { entry: "a.go:os.Remove", reason: "it removes its own file", exit: "docs/a.md", expires: "2027-06-30" };
	const got = (rows) => one("exit-fields", { "calls.json": JSON.stringify({ allow: rows }, null, 2) }, { allow: "calls.json" });
	assert.deepEqual(got([row]).findings.map((f) => [f.path, f.line]), [["calls.json", 4]]);
	assert.deepEqual(got([{ ...row, owner: "web-team" }]).findings, []);
});

const exempt = (path) => JSON.stringify({ exemptions: [{ id: "a", rule: "r", path }] });
const places = { exemptions: "e.json", changes: "c.json", budgets: "b.json", ceilings: "s.json" };
const against = (entry, path, now, was) => one(entry, { [path]: now }, places, { [path]: was });

test("an exemption narrowed to less than it held passes both entries, and a path that climbs does not", () => {
	for (const entry of ["new-exemption", "widened-exemption"]) {
		assert.deepEqual(against(entry, "e.json", exempt("src/client.ts"), exempt("src/")), { findings: [], notJudged: [] });
		assert.equal(against(entry, "e.json", exempt("src/a/../x"), exempt("src/a/")).findings.length, 1);
	}
});

test("a budget or a ceiling that is taken out is found", () => {
	const budgets = (rows) => JSON.stringify({ budgets: rows });
	const row = { id: "t", limit: 10, cpu_limit: 5, floor: 8, floor_by: "a run" };
	const { cpu_limit, ...less } = row;
	for (const now of [[less], []]) {
		assert.equal(against("budget-raise", "b.json", budgets(now), budgets([row])).findings.length, 1);
	}
	const shared = (rows) => JSON.stringify({ shared: rows });
	const got = against("shared-ceiling-raise", "s.json", shared([]), shared([{ path: "pkg/", max_files: 2 }]));
	assert.equal(got.findings.length, 1);
});

test("an entry with no merge base, an unfilled place or a form not read is not judged", () => {
	const places = { exemptions: "e.json", changes: "c.json", watch: "w.json" };
	const got = check({
		entries: [{ entry: "new-exemption", places }, { entry: "null-metric", places }, { entry: "parked-fields", places }],
		files: { "w.json": "watch: []\n" },
	});
	assert.deepEqual(got, {
		findings: [],
		notJudged: [
			{ entry: "new-exemption", reason: "there is no merge base" },
			{ entry: "null-metric", reason: "metrics is not filled" },
			{ entry: "parked-fields", reason: "w.json is not JSON" },
		],
	});
});
