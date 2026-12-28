// A place narrowed in the change that loses what it judged: what the base's places or options took is not judged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check as docs } from "./docs/check.mjs";
import { check as layers } from "./layers/check.mjs";
import { check as projectConfig } from "./project-config/check.mjs";
import { asRunner } from "./runner-input.mjs";
import { check as structure } from "./structure/check.mjs";
import { check as stylesheets } from "./stylesheets/check.mjs";
import { check as webSource } from "./web-source/check.mjs";

const judge = (check, entry, files, before, rest = {}) => check(asRunner({ entries: [{ entry, ...rest }], files, before }));
const why = (got) => got.notJudged.map((n) => n.reason);

const strict = '{"compilerOptions":{"strict":true}}';
const off = '{"compilerOptions":{"strict":false}}';
const gone = "web/tsconfig.json was read by the settings at the merge base and is read no more";

test("a compiler file the change takes out of the settings is named", () => {
	const before = { "tsconfig.json": strict, "web/tsconfig.json": strict };
	const files = { "tsconfig.json": strict, "web/tsconfig.json": off };
	const kept = (rest) => why(judge(projectConfig, "ts-compiler-2", files, before, rest));
	// Named at the base, named first now over the default pattern, and skipped wider now.
	assert.deepEqual(kept({ places: { tsconfigs: ["tsconfig.json"] }, basePlaces: { tsconfigs: ["tsconfig.json", "web/tsconfig.json"] } }), [gone]);
	assert.deepEqual(kept({ places: { tsconfigs: ["tsconfig.json"] }, basePlaces: {} }), [gone]);
	assert.deepEqual(kept({ options: { skip: ["web/**"] }, basePlaces: {}, baseOptions: {} }), [gone]);
	assert.deepEqual(kept({ basePlaces: null }), ["the settings at the merge base can't be read"]);
});

test("a stylesheet the change takes out of the settings is named", () => {
	const files = { "a.css": ":root { --a: 1 }", "b.css": ":root { --b: 1 }" };
	const got = judge(stylesheets, "web-tokens-17-unread", files, files, { places: { styles: ["a.css"] }, basePlaces: {} });
	assert.deepEqual(why(got), ["b.css was read by the settings at the merge base and is read no more"]);
});

const named = (key, was) => `the settings at the merge base name ${was} for ${key}, which they name no more`;

test("a manifest, a pattern or a root the change takes out of its place is named", () => {
	const files = { "package.json": "{}", "src/a.ts": "" };
	const cases = [
		[structure, "arch-decisions-2", "manifests", ["package.json"], ["package.json", "web/package.json"], "web/package.json"],
		[structure, "arch-structure-9", "lists", "lists.json", "old.json", "old.json"],
		[layers, "arch-ports-15", "manifests", ["package.json"], ["package.json", "web/package.json"], "web/package.json"],
		[layers, "arch-ports-15", "port-files", ["src/**"], ["src/**", "lib/**"], "lib/**"],
		[webSource, "web-parts-20", "component-folders", ["parts/"], ["parts/", "more/"], "more/"],
	];
	for (const [check, entry, key, now, was, lost] of cases) {
		const got = judge(check, entry, files, files, { places: { [key]: now }, basePlaces: { [key]: was } });
		assert.ok(why(got).includes(named(key, lost)), `${entry} ${key}: ${JSON.stringify(got)}`);
	}
});

test("a manifests pattern that matched at the base and matches nothing is not judged in layers", () => {
	const places = { manifests: ["package.json", "go.mod"], "port-files": ["src/**"] };
	const got = judge(layers, "arch-ports-15", { "package.json": "{}", "src/a.ts": "" }, { "package.json": "{}", "go.mod": "module m\n", "src/a.ts": "" }, { places });
	assert.ok(why(got).includes("the manifests pattern go.mod matched at the merge base and matches nothing"), JSON.stringify(got));
});

test("a flag the compiler reads as off and no line shows is named", () => {
	for (const text of ['{ "compilerOptions": { "strict":\n false } }', '{ "compilerOptions": {\n/* a\n// */ "strict": false\n} }', '{ "other": { "strict": true },\n"compilerOptions": { "strict":\n false } }']) {
		const got = judge(projectConfig, "ts-compiler-4", { "tsconfig.json": text });
		assert.deepEqual(why(got), ['tsconfig.json: strict is off and no line of it was read for an "off:" reason'], text);
	}
});

test("new records of another ending in a moved place are said", () => {
	const got = judge(docs, "docs-freshness-5-edited", { "adr/a.txt": "Status: accepted.\n" }, { "d/a.txt": "Status: accepted.\n" }, { places: { decisions: "adr/**" }, basePlaces: { decisions: "d/**" } });
	assert.deepEqual(why(got), [named("decisions", "d/**")]);
});
