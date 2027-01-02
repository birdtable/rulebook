// Runs every entry over its own pair: the bad side is found, the good side gives nothing.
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

const pairs = fileURLToPath(new URL("pairs", import.meta.url));
const OPTIONS = {};
const PLACES = { tokens: "tokens.json", brand: "brand.json" };

function read(dir) {
	const files = {};
	if (!existsSync(dir)) return files;
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath ?? e.path, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// A pair with before/ and after/ is a change against its base.
function run(entry, dir) {
	const before = read(join(dir, "before"));
	const files = existsSync(join(dir, "after")) ? read(join(dir, "after")) : read(dir);
	return check({ entries: [{ entry, options: OPTIONS[entry], places: PLACES }], files, before });
}

for (const entry of Object.keys(ENTRIES)) {
	test(`${entry} over its pair`, () => {
		assert.deepEqual(run(entry, join(pairs, entry, "good")), { findings: [], notJudged: [] });
		const bad = run(entry, join(pairs, entry, "bad"));
		assert.ok(bad.findings.length, JSON.stringify(bad));
		assert.deepEqual(bad.notJudged, []);
		for (const f of bad.findings) assert.deepEqual([f.entry, f.line > 0, f.message.startsWith(`${entry.split("-", 3).join(".")}: `), f.path !== ""], [entry, true, true, true]);
	});
}

// An entry with nothing to read says so: it never passes without having judged.
for (const entry of Object.keys(ENTRIES)) {
	test(`${entry} over an empty project`, () => {
		const got = check({ entries: [{ entry, options: OPTIONS[entry], places: PLACES }], files: {}, before: {} });
		assert.deepEqual(got.findings, []);
		assert.deepEqual(got.notJudged.map((n) => n.entry), [entry]);
	});
}

for (const entry of ["web-accessibility-15", "web-tokens-8", "web-tokens-9", "web-tokens-18"]) {
	test(`${entry}: a token file with no text is not judged`, () => {
		const got = check({ entries: [{ entry, places: PLACES }], files: { "tokens.json": null } });
		assert.deepEqual(got, { findings: [], notJudged: [{ entry, reason: "tokens.json is there without text" }] });
	});
}

for (const entry of ["web-content-8-colours", "web-content-8-hashes"]) {
	test(`${entry}: a brand record with no text is not judged`, () => {
		const got = check({ entries: [{ entry, places: PLACES }], files: { "brand.json": null } });
		assert.deepEqual(got, { findings: [], notJudged: [{ entry, reason: "brand.json is there without text" }] });
	});
}

// What an entry cannot judge is said, not passed.
{
	const run = (entry, places, files, before, options) => judged(runnerInput({ entries: [{ entry, places, options }], files, before }));
	const unjudged = (got, reason) => assert.ok(got.notJudged.some((n) => reason.test(n.reason)), JSON.stringify(got));
	const found = (got, message) => assert.ok(got.findings.some((f) => message.test(f.message)), JSON.stringify(got));
	const j = JSON.stringify;

	const roles = (more = {}, large) =>
		j({ roles: { ink: { kind: "text", large, on: ["page"], light: "#000000", dark: "#ffffff" }, page: { kind: "fill", light: "#ffffff", dark: "#000000" }, ...more } });
	const judge = (text, options) => run("web-accessibility-15", { tokens: "t.json" }, { "t.json": text }, {}, options);

	test("a role of no known kind is named", () => {
		unjudged(judge(roles({ odd: { kind: "Text" } })), /odd \(Text\)/);
	});

	test("no mode, or a large that is not true or false, is not judged", () => {
		unjudged(judge(roles(), { modes: [] }), /modes names no mode/);
		unjudged(run("web-tokens-8", { tokens: "t.json" }, { "t.json": roles({}, "false") }, {}), /large is not true or false/);
	});
}
