// Runs every entry over its own pair: the bad side is found, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";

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

for (const entry of ["web-accessibility-15", "web-tokens-8"]) {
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
