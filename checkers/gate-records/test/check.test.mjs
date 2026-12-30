// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";
import { check as judged } from "../check.mjs";
import { asRunner as runnerInput } from "../../runner-input.mjs";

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

test("a registry row is held to each of its fields, and what cannot be told is not judged", () => {
	const row = { id: "a.b.1", status: "active", check: "c", tier: "commit", budget_s: 5, plant: "p", control: "q", refusal: "r", two_sided: true, level: "gate", other_plant: "s" };
	const got = (entry, rows) => {
		const done = one(entry, { "r.json": JSON.stringify({ rules: rows }, null, 2) }, { registry: "r.json" });
		return [done.findings.length, done.notJudged.length];
	};
	const without = (...keys) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
	for (const entry of ["registry-check", "registry-tier", "registry-plants", "registry-sides"]) {
		assert.deepEqual(got(entry, [row]), [0, 0], entry);
		assert.deepEqual(got(entry, []), [0, 1], entry);
		assert.deepEqual(got(entry, [without("id")]), [0, 1], entry);
	}
	assert.deepEqual(got("registry-check", [{ ...without("check"), instruction: true }, { ...without("check"), status: "proposed" }]), [0, 0]);
	assert.deepEqual(got("registry-check", [{ ...without("check"), instruction: "no" }]), [1, 0]);
	assert.deepEqual(got("registry-check", [without("status", "check")]), [0, 1]);
	for (const bad of [without("tier"), { ...row, budget_s: 0 }, { ...row, budget_s: "5" }]) assert.deepEqual(got("registry-tier", [bad]), [1, 0]);
	// A retired row, and an instruction no check runs, are in no tier.
	assert.deepEqual(got("registry-tier", [{ ...without("tier"), status: "retired" }, { ...without("tier", "check"), instruction: true }]), [0, 0]);
	assert.deepEqual(got("registry-tier", [{ ...without("tier"), instruction: true }]), [1, 0]);
	assert.deepEqual(got("registry-tier", [without("tier", "status")]), [0, 1]);
	for (const key of ["plant", "control", "refusal"]) assert.deepEqual(got("registry-plants", [without(key)]), [1, 0], key);
	assert.deepEqual(got("registry-plants", [without("check", "plant")]), [0, 0]);
	assert.deepEqual(got("registry-sides", [without("plant")]), [1, 0]);
	assert.deepEqual(got("registry-sides", [{ ...without("other_plant"), level: "review" }, without("other_plant", "two_sided")]), [0, 0]);
	assert.deepEqual(got("registry-sides", [without("other_plant", "level")]), [0, 1]);
});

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
		const { notes, ...narrowed } = against(entry, "e.json", exempt("src/client.ts"), exempt("src/"));
		assert.deepEqual(narrowed, { findings: [], notJudged: [] });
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

// What an entry cannot judge is said, not passed.
{
	const run = (entry, places, files, before, options) => judged(runnerInput({ entries: [{ entry, places, options }], files, before }));
	const unjudged = (got, reason) => assert.ok(got.notJudged.some((n) => reason.test(n.reason)), JSON.stringify(got));
	const found = (got, message) => assert.ok(got.findings.some((f) => message.test(f.message)), JSON.stringify(got));
	const j = JSON.stringify;

	const places = { exemptions: "e.json", changes: "c.json", budgets: "b.json", ceilings: "s.json" };
	const budget = (...rows) => j({ budgets: rows });
	const row = { id: "t", limit: 8, floor: 8, floor_by: "a run" };
	const ceiling = (path) => j({ shared: [{ path, max_files: 0 }] });
	const exempt = j({ exemptions: [{ id: "a", rule: "r", path: "src/a.ts" }] });
	const none = j({ changes: [] });

	test("a list that moved is not compared with nothing", () => {
		const moved = (entry, key, files, before) => unjudged(run(entry, { ...places, [key]: "new.json" }, files, before), /^new\.json is not at the merge base$/);
		moved("budget-raise", "budgets", { "new.json": budget({ ...row, limit: 20 }) }, { "b.json": budget(row) });
		moved("shared-ceiling-raise", "ceilings", { "new.json": ceiling("shared") }, { "s.json": ceiling("shared") });
		moved("new-exemption", "changes", { "e.json": exempt, "new.json": none }, { "e.json": exempt, "c.json": none });
		moved("widened-exemption", "exemptions", { "new.json": exempt }, { "e.json": exempt });
	});

	test("a floor that is taken away lets no limit rise", () => {
		const got = run("budget-raise", places, { "b.json": budget({ id: "t", limit: 20, floor: "unmeasured" }) }, { "b.json": budget(row) });
		found(got, /rose from 8 to 20/);
	});

	test("two budget rows with one id are not judged", () => {
		unjudged(run("budget-raise", places, { "b.json": budget(row, { ...row, limit: 20 }) }, { "b.json": budget(row) }), /two rows with one id/);
	});

	test("an unmeasured budget beside a measured one is named", () => {
		unjudged(run("budget-margin", places, { "b.json": budget(row, { id: "u", limit: 1, floor: "unmeasured" }) }, undefined, { margin: 2 }), /^u has no measured floor$/);
	});

	test("a ceiling's folder is read however it is written, and one that holds nothing is named", () => {
		found(run("shared-over-ceiling", places, { "s.json": ceiling("./shared/"), "shared/a.ts": "" }), /1 files, ceiling 0/);
		unjudged(run("shared-over-ceiling", places, { "s.json": ceiling("common"), "shared/a.ts": "" }), /common names no tracked file/);
	});
}

test("widened-exemption: base settings that name another exemptions, or can't be read, leave it not judged", () => {
	const row = pairs.find((p) => p.entry === "widened-exemption" && p.pair === "gates.exemptions.6/2");
	const dir = join(here, "pairs", ...row.pair.split("/"), "good");
	const files = { ...read(dir), ...read(join(dir, "after")) };
	const before = read(join(dir, "before"));
	const named = { ...row.places };
	const run = (basePlaces, was = before) =>
		judged(runnerInput({ entries: [{ entry: row.entry, places: named, options: row.options, basePlaces }], files, before: was }));
	const unjudged = (got, words) => assert.ok(got.notJudged.some((n) => n.reason.includes(words)), JSON.stringify(got));
	unjudged(run({ ...named, "exemptions": "elsewhere/x" }), "name elsewhere/x for exemptions");
	unjudged(run(null), "settings at the merge base can't be read");
	// A first adoption: the base holds neither the settings nor the file, and one line says so.
	const was = { ...before };
	for (const path of [named["exemptions"]].flat()) delete was[path];
	const got = run({}, was);
	assert.ok(got.notes?.some((n) => n.message.endsWith("nothing to compare with")), JSON.stringify(got));
});
