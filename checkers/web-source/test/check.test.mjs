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
const PLACES = { "component-folders": ["parts/"] };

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

test("web-parts-20 with no merge base", () => {
	const got = check({ entries: [{ entry: "web-parts-20", places: PLACES }], files: {} });
	assert.deepEqual(got.notJudged, [{ entry: "web-parts-20", reason: "there is no merge base" }]);
});

test("web-content-10-placeholders: plural kept in another order", () => {
	const got = check({ entries: [{ entry: "web-content-10-placeholders" }], files: {"locales/en.json": "{\"a\":\"{n} of {m} {n, plural, other {x}}\"}", "locales/pl.json": "{\"a\":\"{m} {n} {n, plural, other {x}}\"}"} });
	assert.equal(got.findings.length, 0);
});

test("web-parts-20: a folder with files that have no text is judged by their names", () => {
	const got = check({ entries: [{ entry: "web-parts-20", places: PLACES }], files: { "parts/Save/Save.tsx": null }, before: {} });
	assert.deepEqual([got.findings.length, got.notJudged], [1, []]);
});

test("web-parts-20: a named folder that holds no component is named", () => {
	const got = check({ entries: [{ entry: "web-parts-20", places: { "component-folders": ["parts/", "gone/"] } }], files: { "parts/a/a.tsx": "" }, before: { "parts/a/a.tsx": "" } });
	assert.match(got.notJudged[0]?.reason ?? "", /gone/);
});

test("web-content-10: a folder of locales without the base language is named", () => {
	const files = { "a/en.json": '{"k":"v"}', "a/de.json": '{"k":"v"}', "b/fr.json": "{}" };
	const got = check({ entries: [{ entry: "web-content-10-keys", options: { messages: ["*/*.json"] } }], files });
	assert.match(got.notJudged[0]?.reason ?? "", /b\/fr\.json/);
});

test("web-content-10: a base language with no message is not judged", () => {
	for (const held of ["{}", "[]", "5"]) {
		const got = check({ entries: [{ entry: "web-content-10-keys" }], files: { "locales/en.json": held, "locales/de.json": "{}" } });
		assert.match(got.notJudged[0]?.reason ?? "", /locales\/en\.json/);
	}
});

test("the astro entries name a file that has no text", () => {
	for (const [entry, path] of [["astro-lint-1-inline", "a.astro"], ["astro-build-1-static", "a.astro"]]) {
		const got = check({ entries: [{ entry }], files: { [path]: null, "astro.config.mjs": "export default {};" } });
		assert.match(got.notJudged[0]?.reason ?? "", /a\.astro is there without text/);
	}
});

test("astro-build-1-static: actions and an adapter are found beside their config, also in a folder", () => {
	const files = { "web/astro.config.ts": "export default { adapter: x() };", "web/src/actions.ts": "", "web/a.astro": "", "other/src/actions/a.ts": "" };
	const got = check({ entries: [{ entry: "astro-build-1-static" }], files });
	assert.deepEqual(got.findings.map((f) => f.path).sort(), ["web/astro.config.ts", "web/src/actions.ts"]);
});
