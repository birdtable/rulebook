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

const CASES = [];

test("a verdict the base already holds lets no count rise", () => {
	const register = JSON.stringify({ format: 1, baselines: [{ tool: "eslint", tool_file: "s.json" }] });
	const count = (n) => JSON.stringify({ "a.ts": { "no-x": { count: n } } });
	const verdicts = JSON.stringify({ verdicts: [{ baseline: "s.json", key: "a.ts", to: 2, by: "reviewer" }] });
	const side = (n) => ({ "r.json": register, "s.json": count(n), "v.json": verdicts });
	const places = { register: "r.json", verdicts: "v.json" };
	const got = check({ entries: [{ entry: "ceiling-raise", places, options: { author: "builder" } }], files: side(2), before: side(1) });
	assert.equal(got.findings.length, 1);
});

test("an entry with no merge base is not judged", () => {
	const got = check({ entries: [{ entry: "baseline-rename", places: { register: "r.json" } }], files: {} });
	assert.deepEqual(got, { findings: [], notJudged: [{ entry: "baseline-rename", reason: "there is no merge base" }] });
});

test("an oversize file moved and edited is not a new one, and one more file is", () => {
	const text = (n) => "x\n".repeat(n);
	const judge = (files) => check({ entries: [{ entry: "oversize-count" }], files, before: { "a.go": text(1001), "b.go": text(1000) } });
	assert.deepEqual(judge({ "c.go": text(1002), "b.go": text(1000) }), { findings: [], notJudged: [] });
	assert.deepEqual(judge({ "a.go": text(1001), "b.go": text(1001) }).findings.map((f) => f.path), ["b.go"]);
	assert.deepEqual(judge({ "c.go": text(1001), "b.go": text(1001) }).findings.map((f) => f.path), ["b.go"]);
});

test("the oversize count is not judged with no merge base", () => {
	const got = check({ entries: [{ entry: "oversize-count" }], files: { "a.go": "x\n" } });
	assert.deepEqual(got, { findings: [], notJudged: [{ entry: "oversize-count", reason: "there is no merge base" }] });
});

// A register and one suppressions file under the name given, with the count given.
const registered = (name, count) => ({
	".gragas/baselines.json": JSON.stringify({ format: 1, baselines: [{ id: "b", rule: "r", tool: "eslint", tool_file: name }] }),
	[name]: JSON.stringify({ "a.ts": { x: { count } } }),
});

test("a tool file under a new name starts no count anew", () => {
	const places = { register: ".gragas/baselines.json", verdicts: "gate/verdicts.json" };
	for (const entry of ["ceiling-raise", "baseline-rename"]) {
		const files = { ...registered("new.json", 9), "b.ts": "moved" };
		const before = { ...registered("old.json", 1), "a.ts": "moved" };
		if (entry === "ceiling-raise") delete files["b.ts"], delete before["a.ts"];
		else files["new.json"] = JSON.stringify({ "b.ts": { x: { count: 9 } } });
		const sha256 = (of) => Object.fromEntries(Object.entries(of).map(([path, text]) => [path, text]));
		const got = check({ entries: [{ entry, options: { author: "u" }, places }], files, sha256: sha256(files), base: { files: before, sha256: sha256(before) } });
		assert.deepEqual([got.findings.length, got.notJudged], [1, []], `${entry}: ${JSON.stringify(got)}`);
	}
});

test("a submodule that comes beside a file that goes does not stop the rename entry", () => {
	const places = { register: ".gragas/baselines.json" };
	const before = { ...registered("s.json", 1), "gone.ts": "g" };
	const files = { ...registered("s.json", 1), dep: null };
	const sha256 = { "gone.ts": "1", "s.json": "2", ".gragas/baselines.json": "3" };
	const got = check({ entries: [{ entry: "baseline-rename", places }], files, submodules: ["dep"], sha256, base: { files: before, sha256 } });
	assert.deepEqual([got.findings, got.notJudged], [[], []], JSON.stringify(got));
});

test("a record whose tool file is not in the tree is named, beside one whose file is there", () => {
	const files = {
		".gragas/baselines.json": JSON.stringify({ format: 1, baselines: ["s.json", "gone.json"].map((tool_file) => ({ id: tool_file, tool: "eslint", tool_file })) }),
		"s.json": JSON.stringify({ "a.ts": { x: { count: 1 } } }),
		"a.ts": "a",
	};
	const got = check({ entries: [{ entry: "baseline-missing-file", places: { register: ".gragas/baselines.json" } }], files });
	assert.deepEqual([got.findings, got.notJudged.map((n) => n.reason.includes("gone.json"))], [[], [true]], JSON.stringify(got));
});

test("two records with no id and no rule are not each other", () => {
	const at = (name) => ({ ".gragas/baselines.json": JSON.stringify({ format: 1, baselines: [{ tool: "eslint", tool_file: name }] }), [name]: JSON.stringify({ "a.ts": { x: { count: name === "new.json" ? 9 : 1 } } }) });
	const got = check({ entries: [{ entry: "ceiling-raise", options: { author: "u" }, places: { register: ".gragas/baselines.json", verdicts: "v.json" } }], files: at("new.json"), before: at("old.json") });
	assert.deepEqual([got.findings, got.notJudged.map((n) => n.reason.includes("new.json"))], [[], [true]], JSON.stringify(got));
});

const reg = (names) => JSON.stringify({ format: 1, baselines: names.map((tool_file) => ({ id: tool_file, tool: "eslint", tool_file })) });
const sup = (count) => JSON.stringify({ "a.ts": { x: { count } } });
const run1 = (entry, files, before, options = {}) =>
	check({ entries: [{ entry, options: { author: "u", ...options }, places: { register: "r.json", verdicts: "v.json", suppressions: "s.json", excluded: [] } }], files, before });

test("a row taken out of the register, a count below zero and a setting of the wrong type are named", () => {
	const before = { "r.json": reg(["s.json", "t.json"]), "s.json": sup(1), "t.json": sup(1) };
	assert.equal(run1("ceiling-raise", { ...before, "r.json": reg(["t.json"]), "s.json": sup(9) }, before).notJudged.length, 1);
	assert.equal(run1("ceiling-raise", { ...before, "s.json": sup(-8) }, before).notJudged.length, 1);
	assert.equal(run1("oversize-count", { "a.ts": "x" }, {}, { max: "many" }).notJudged.length, 1);
	assert.equal(run1("escape-suppressions-shrink", before, before, { escapes: [] }).notJudged.length, 1);
	assert.equal(run1("escape-suppressions-shrink", { "s.json": sup(9) }, { "old.json": sup(1) }).notJudged.length, 1);
});

// What an entry cannot judge is said, not passed.
{
	const run = (entry, places, files, before, options) => judged(runnerInput({ entries: [{ entry, places, options }], files, before }));
	const unjudged = (got, reason) => assert.ok(got.notJudged.some((n) => reason.test(n.reason)), JSON.stringify(got));
	const found = (got, message) => assert.ok(got.findings.some((f) => message.test(f.message)), JSON.stringify(got));
	const j = JSON.stringify;

	const supp = j({ "a.ts": { "no-x": { count: 1 } } });
	const register = (file) => j({ format: 1, baselines: [{ id: "x", tool: "eslint", tool_file: file }] });

	test("a moved file is told by the ending of its own name, for a bare name and a dotted folder", () => {
		for (const [from, to] of [["gate/duplicates", "gate/baseline"], [".gate/duplicates", ".gate/baseline"]]) {
			unjudged(run("escape-suppressions-shrink", { suppressions: to }, { [to]: supp }, { [from]: supp }), /is not at the merge base/);
		}
	});

	test("a register that moved, or a verdicts file, is not compared with nothing", () => {
		const places = { register: "new.json", verdicts: "v.json" };
		const got = run("ceiling-raise", places, { "new.json": register("t.json"), "t.json": supp }, { "r.json": register("s.json"), "s.json": supp }, { author: "a" });
		unjudged(got, /^new\.json is not at the merge base$/);
		const files = { "r.json": register("s.json"), "s.json": supp, "new.json": j({ verdicts: [] }) };
		const before = { "r.json": register("s.json"), "s.json": supp, "v.json": j({ verdicts: [] }) };
		unjudged(run("ceiling-raise", { register: "r.json", verdicts: "new.json" }, files, before, { author: "a" }), /^new\.json is not at/);
	});

	test("an author that is no name is not judged", () => {
		const files = { "r.json": register("s.json"), "s.json": supp };
		unjudged(run("ceiling-raise", { register: "r.json", verdicts: "v.json" }, files, files, { author: null }), /author is not a name/);
	});

	test("a suppressions file that is a list is not judged", () => {
		unjudged(run("suppressed-file-lines", { suppressions: "s.json" }, { "s.json": "[1]" }, {}), /not a suppressions file/);
	});
}

test("ceiling-raise: base settings that name another verdicts, or can't be read, leave it not judged", () => {
	const row = pairs.find((p) => p.entry === "ceiling-raise" && p.pair === "gates.ratchets.2/1");
	const dir = join(here, "pairs", ...row.pair.split("/"), "good");
	const files = { ...read(dir), ...read(join(dir, "after")) };
	const before = read(join(dir, "before"));
	const named = { ...row.places };
	const run = (basePlaces, was = before) =>
		judged(runnerInput({ entries: [{ entry: row.entry, places: named, options: row.options, basePlaces }], files, before: was }));
	const unjudged = (got, words) => assert.ok(got.notJudged.some((n) => n.reason.includes(words)), JSON.stringify(got));
	unjudged(run({ ...named, "verdicts": "elsewhere/x" }), "name elsewhere/x for verdicts");
	unjudged(run(null), "settings at the merge base can't be read");
	// A first adoption: the base holds neither the settings nor the file, and one line says so.
	const was = { ...before };
	for (const path of [named["verdicts"]].flat()) delete was[path];
	const got = run({}, was);
	assert.ok(got.notes?.some((n) => n.message.endsWith("nothing to compare with")), JSON.stringify(got));
});
