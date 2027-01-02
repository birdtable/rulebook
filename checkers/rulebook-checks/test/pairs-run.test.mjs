// The run of the pairs, held to planted folders: what it calls green, and each thing it has to call red.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PAIR_COMMIT } from "../rules.mjs";
import { run } from "./pairs-run.mjs";

const pairsOf = (checker) => fileURLToPath(new URL(`../../${checker}/test/pairs`, import.meta.url));

const row = { entry: "a.go:os.Remove", reason: "it removes its own file", exit: "docs/a.md", owner: "web-team", expires: "2027-06-30" };
const { owner, ...bare } = row;
const calls = (rows) => `${JSON.stringify({ allow: rows })}\n`;
const fields = { tool: "rulebook-checks", entry: "gate-records/exit-fields", pair: 1, pair_path: "gate/calls.json", options: { places: { allow: null } }, fills: { "/places/allow": "planted-allow" } };
const allowPlace = { place_id: "planted-allow", line: "The allow file.", shape: "paths", one: true, example: "gate/calls.json" };
const good = { "good/gate/calls.json": calls([row]), "good/docs/a.md": "# A\n" };
const bad = { "bad/gate/calls.json": calls([bare]), "bad/docs/a.md": "# A\n" };

// A rule's folder in the finishing form: its bindings, its pairs by number, and the places it adds.
async function ran(t, { bindings = [fields], pairs = { 1: { ...good, ...bad } }, places = [allowPlace], copied = [] } = {}) {
	const folder = join(mkdtempSync(join(tmpdir(), "pairs-run-")), "planted.rule.1");
	t.after(() => rmSync(dirname(folder), { recursive: true, force: true }));
	const put = (path, text) => {
		mkdirSync(dirname(join(folder, path)), { recursive: true });
		writeFileSync(join(folder, path), text);
	};
	put("binding.json", JSON.stringify(bindings));
	put("place.json", JSON.stringify(places));
	for (const [n, files] of Object.entries(pairs)) for (const [path, text] of Object.entries(files)) put(`pairs/${n}/${path}`, text);
	for (const [from, n] of copied) cpSync(from, join(folder, "pairs", String(n)), { recursive: true });
	return run({ folder });
}
const said = "planted.rule.1 1 gate-records/exit-fields";
const red = async (t, planted, why) => {
	const got = await ran(t, planted);
	assert.equal(got.red, 1, got.lines.join("\n"));
	assert.match(got.lines[0], why);
};

test("a good pair with its place filled from the example is one line", async (t) => {
	assert.deepEqual(await ran(t), { lines: [`ran ${said}`], red: 0 });
});

test("a finding on the good side, none on the bad side, and one elsewhere are red", async (t) => {
	await red(t, { pairs: { 1: { ...bad, "good/gate/calls.json": calls([bare]), "good/docs/a.md": "# A\n" } } }, /the good side has a finding at gate\/calls\.json/);
	await red(t, { pairs: { 1: { ...good, "bad/gate/calls.json": calls([row]), "bad/docs/a.md": "# A\n" } } }, /the bad side has no finding at gate\/calls\.json/);
	await red(t, { bindings: [{ ...fields, pair_path: "gate/other.json" }] }, /no finding at gate\/other\.json, but one at gate\/calls\.json/);
});

test("a binding with no pair, and a pair with a side missing, are red", async (t) => {
	await red(t, { pairs: {} }, /it has no pair 1/);
	await red(t, { bindings: [{ ...fields, pair: undefined }] }, /has no pair and pair_path/);
	await red(t, { pairs: { 1: good } }, /the bad side is missing/);
	await red(t, { pairs: { 1: bad } }, /the good side is missing/);
	await red(t, { pairs: { 1: { ...bad, "good/after/gate/calls.json": calls([row]) } } }, /only one of before\/ and after\//);
});

test("an entry that is not judged is red, and so is a place nobody can fill", async (t) => {
	const { options, fills, ...unfilled } = fields;
	await red(t, { bindings: [unfilled] }, /the good side is not judged/);
	await red(t, { places: [] }, /names the place planted-allow, which no place\.json and not places\.jsonl has/);
	await red(t, { bindings: [{ ...fields, options: {} }] }, /names no option that is null/);
	await red(t, { bindings: [{ ...fields, entry: "no-such-check/x" }] }, /Cannot find module/);
});

test("each bad file of a single-file pair has to draw the finding, at pair_path", async (t) => {
	const binding = { ...fields, options: { places: { allow: "gate/calls.json" } }, fills: undefined };
	const files = { "good.json": calls([row]), "bad.json": calls([bare]) };
	assert.equal((await ran(t, { bindings: [binding], pairs: { 1: files } })).red, 0);
	await red(t, { bindings: [binding], pairs: { 1: { ...files, "bad-2.json": calls([row]) } } }, /the bad-2\.json side has no finding/);
});

test("before/ is the base of after/", async (t) => {
	const places = { exemptions: "gate/exemptions.json", changes: "gate/changes.json" };
	const binding = { tool: "rulebook-checks", entry: "gate-records/widened-exemption", pair: 1, pair_path: "gate/exemptions.json", options: { places } };
	const copied = [[join(pairsOf("gate-records"), "gates.exemptions.6", "2"), 1]];
	assert.deepEqual((await ran(t, { bindings: [binding], pairs: {}, copied })).red, 0);
});

test("a made file comes from the side, and one that is not there is red", async (t) => {
	const binding = { tool: "rulebook-checks", entry: "licence-exceptions/allowlist", pair: 1, pair_path: "all.json", options: { made: { all: "all.json", prod: "prod.json" } } };
	const copied = [[join(pairsOf("licence-exceptions"), "supply.licences.1", "1"), 1]];
	assert.deepEqual((await ran(t, { bindings: [binding], pairs: {}, copied })).red, 0);
	await red(t, { bindings: [{ ...binding, options: { made: { all: "none.json", prod: "prod.json" } } }], pairs: {}, copied }, /made\.all: none\.json is not there/);
});

test("a folder that binds nothing of the tool is red", async (t) => {
	assert.deepEqual(await ran(t, { bindings: [{ tool: "eslint" }] }), { lines: ["red: no binding of rulebook-checks was read"], red: 1 });
});

test("a place the folder adds may not differ from a row that is there", async (t) => {
	await assert.rejects(ran(t, { places: [allowPlace, { ...allowPlace, example: "other.json" }] }), /is there twice, in two forms/);
	assert.equal((await ran(t, { places: [allowPlace, allowPlace] })).red, 0);
});

test("no side and no file of a pair is passed over", async (t) => {
	const copy = (kind, from) => Object.fromEntries(Object.entries(from).map(([path, text]) => [path.replace(/^[a-z]+/, kind), text]));
	await red(t, { pairs: { 1: { ...good, ...bad, ...copy("good-2", bad) } } }, /the good-2 side has a finding/);
	await red(t, { pairs: { 1: { ...good, ...bad, ...copy("goood", good) } } }, /holds goood, which is no good and no bad side/);
	const split = { "good/before/gate/calls.json": calls([row]), "good/after/gate/calls.json": calls([row]), "good/left.txt": "x\n" };
	await red(t, { pairs: { 1: { ...bad, ...split } } }, /the good side holds left\.txt beside before\/ and after\//);
});

test("a pair is given the one made-up commit", async (t) => {
	const root = mkdtempSync(join(tmpdir(), "pairs-run-root-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const put = (path, text) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	};
	put("checkers/reports/check.mjs", `export function check({ entries: [{ entry }], files, commit }) {
	return { findings: files["report.txt"] === commit ? [] : [{ entry, path: "report.txt", line: 1, message: "another commit" }], notJudged: [] };
}
`);
	put("planted.rule.1/binding.json", JSON.stringify([{ tool: "rulebook-checks", entry: "reports/commit", pair: 1, pair_path: "report.txt" }]));
	put("planted.rule.1/pairs/1/good/report.txt", PAIR_COMMIT);
	put("planted.rule.1/pairs/1/bad/report.txt", "1".repeat(40));
	assert.deepEqual(await run({ folder: join(root, "planted.rule.1"), root }), { lines: ["ran planted.rule.1 1 reports/commit"], red: 0 });
});
