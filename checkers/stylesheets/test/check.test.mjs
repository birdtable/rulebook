// Runs every entry over its own pair: the bad side is found, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";

const pairs = fileURLToPath(new URL("pairs", import.meta.url));
const check = (input) => checkInput(asRunner(input));
const OPTIONS = {};
const PLACES = { "tokens-css": "tokens.css", "tokens-go": "tokens.go", "ui-parameters": "ui.json" };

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

test("web-tokens-11-mode: a layered default counts", () => {
	const got = check({ entries: [{ entry: "web-tokens-11-mode" }], files: {"a.css": "@layer t { :root { --a: 1 } }\n:root[data-theme=dark] { --a: 2 }"} });
	assert.equal(got.findings.length, 0);
});

test("web-accessibility-5: *::before covers no element", () => {
	const got = check({ entries: [{ entry: "web-accessibility-5" }], files: {"a.css": ".p { animation: x 1s }\n@media (prefers-reduced-motion: reduce) { *::before { animation: none !important } }"} });
	assert.equal(got.findings.length, 1);
});

test("web-accessibility-5: *:hover covers no element", () => {
	const got = check({ entries: [{ entry: "web-accessibility-5" }], files: {"a.css": ".p { animation: x 1s }\n@media (prefers-reduced-motion: reduce) { *:hover { animation: none !important } }"} });
	assert.equal(got.findings.length, 1);
});

for (const entry of ["web-accessibility-5", "web-tokens-11-override", "web-tokens-11-mode"]) {
	test(`${entry}: a stylesheet with no text is not judged`, () => {
		const got = check({ entries: [{ entry }], files: { "a.css": null } });
		assert.deepEqual(got, { findings: [], notJudged: [{ entry, reason: "a.css is there without text" }] });
	});
}

for (const entry of ["web-tokens-19-names", "web-tokens-19-values"]) {
	test(`${entry}: a generated file with no text is not judged`, () => {
		const got = check({ entries: [{ entry, places: PLACES }], files: { "tokens.css": ":root { --ink: #000 }", "tokens.go": null } });
		assert.deepEqual(got, { findings: [], notJudged: [{ entry, reason: "tokens.go is there without text" }] });
	});
}

test("web-tokens-19: a colour in a form that is not read is not judged", () => {
	const files = { "tokens.css": ":root { --ink: #000 }", "tokens.go": 'package look\nvar Ink = Adaptive{Light: "#000"}\n' };
	const got = check({ entries: [{ entry: "web-tokens-19-names", places: PLACES }], files });
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
});

test("web-tokens-13: a parameters file or a stylesheet with no text is not judged", () => {
	const entries = [{ entry: "web-tokens-13", places: PLACES }];
	for (const [files, path] of [[{ "ui.json": null }, "ui.json"], [{ "ui.json": '{"styles":{"scope":"prefix","prefix":"a-"}}', "a.css": null }, "a.css"]]) {
		assert.deepEqual(check({ entries, files }), { findings: [], notJudged: [{ entry: "web-tokens-13", reason: `${path} is there without text` }] });
	}
});

for (const entry of ["web-tokens-17-undefined", "web-tokens-17-unread"]) {
	test(`${entry}: a stylesheet with no text is not judged`, () => {
		const got = check({ entries: [{ entry }], files: { "a.css": null }, before: {} });
		assert.deepEqual(got, { findings: [], notJudged: [{ entry, reason: "a.css is there without text" }] });
	});
}

test("web-tokens-17-unread with no merge base", () => {
	const got = check({ entries: [{ entry: "web-tokens-17-unread" }], files: { "a.css": ":root { --a: 1 }" } });
	assert.deepEqual(got, { findings: [], notJudged: [{ entry: "web-tokens-17-unread", reason: "there is no merge base" }] });
});

test("web-tokens-17-unread: what was unread before is not found", () => {
	const got = check({ entries: [{ entry: "web-tokens-17-unread" }], files: { "a.css": ":root { --old: 1; --new: 2 }" }, before: { "a.css": ":root { --old: 1 }" } });
	assert.deepEqual(got.findings.map((f) => f.message), ["web.tokens.17: --new is defined and nothing reads it"]);
});

test("web-tokens-19: a constant of one mode is not judged, and so are two files with no role in common", () => {
	const mode = { "tokens.css": ":root { --ink: #000 }", "tokens.go": 'const InkDark = "#fff"\n' };
	const apart = { "tokens.css": ":root { --ink: #000 }", "tokens.go": 'const Paper = "#fff"\n' };
	for (const [entry, files] of [["web-tokens-19-names", mode], ["web-tokens-19-values", mode], ["web-tokens-19-values", apart]]) {
		const got = check({ entries: [{ entry, places: PLACES }], files });
		assert.deepEqual([got.findings, got.notJudged.length], [[], 1]);
	}
});

test("an option of the wrong type is not judged, and named", () => {
	for (const [option, value] of [["attribute", 5], ["essential", []], ["defined", "--ab"], ["styles", "a.css"]]) {
		const got = check({ entries: [{ entry: "web-tokens-17-undefined", options: { [option]: value } }], files: { "a.css": ".p { color: var(--a) }" } });
		assert.deepEqual(got.findings, []);
		assert.match(got.notJudged[0]?.reason ?? "", new RegExp(`the option ${option} `));
	}
});

test("web-tokens-13: a scoping mechanism that is no text is not judged", () => {
	const got = check({ entries: [{ entry: "web-tokens-13", places: PLACES }], files: { "ui.json": '{"styles":{"scope":5}}', "a.css": ".p {}" } });
	assert.match(got.notJudged[0]?.reason ?? "", /ui\.json/);
});

test("web-tokens-13: with module sheets alone nothing is judged", () => {
	const got = check({ entries: [{ entry: "web-tokens-13", places: PLACES }], files: { "ui.json": '{"styles":{"scope":"prefix","prefix":"x-"}}', "a.module.css": ".p {}" } });
	assert.equal(got.notJudged.length, 1);
});

test("a misspelled scoping mechanism is not judged", () => {
	const got = check({ entries: [{ entry: "web-tokens-13", places: PLACES }], files: { "ui.json": '{"styles":{"scope":"prefx","prefix":"a-"}}', "a.css": ".p {}" } });
	assert.match(got.notJudged[0]?.reason ?? "", /prefx/);
});

test("a styles pattern that matches nothing is named", () => {
	const got = check({ entries: [{ entry: "web-accessibility-5", options: { styles: ["a.css", "gone/*.css"] } }], files: { "a.css": ".p {}" } });
	assert.deepEqual(got.notJudged.map((n) => n.reason), ["the styles pattern gone/*.css matches nothing"]);
});
