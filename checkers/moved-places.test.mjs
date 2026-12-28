// A place narrowed in the change that loses what it judged: what the base's places or options took is not judged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check as builtWeb } from "./built-web/check.mjs";
import { check as docs } from "./docs/check.mjs";
import { check as nameLists } from "./name-lists/check.mjs";
import { check as layers } from "./layers/check.mjs";
import { places as layerPlaces } from "./layers/test/run.mjs";
import { check as lintReports } from "./lint-reports/check.mjs";
import { check as projectConfig } from "./project-config/check.mjs";
import { asRunner } from "./runner-input.mjs";
import { check as structure } from "./structure/check.mjs";
import { check as stylesheets } from "./stylesheets/check.mjs";
import { check as unitFiles } from "./unit-files/check.mjs";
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

// The rows below are not about moved places alone: what a check passed in silence before.
test("an accepted decision set back is found, its text unchanged", () => {
	const places = { decisions: "d/**" };
	const got = judge(docs, "docs-freshness-5-edited", { "d/1.md": "Status: proposed.\nNow.\n" }, { "d/1.md": "Status: accepted.\nNow.\n" }, { places, basePlaces: places });
	assert.equal(got.findings.length, 1, JSON.stringify(got));
});

test("a record named with + or a dot is linked by its name", () => {
	const files = { "d/0001-c++-v1.0.md": "Status: accepted.\n", "d/0002-b.md": "Status: accepted.\nSupersedes 0001-c++-v1.0.\n" };
	const got = judge(docs, "docs-freshness-5-unmarked", files, undefined, { places: { decisions: "d/**" } });
	assert.deepEqual([got.findings.map((f) => f.message), got.notJudged], [["0001-c++-v1.0 is not marked as superseded by 0002-b"], []]);
});

test("a tsconfig that is gone, and a family taken out, are named", () => {
	const got = judge(projectConfig, "ts-compiler-2", { "tsconfig.json": strict }, { "tsconfig.json": strict, "web/tsconfig.json": strict });
	assert.deepEqual(why(got), ["web/tsconfig.json is at the merge base and is gone, so its flags are not compared"]);
	const family = judge(projectConfig, "supply-age-5-together", {}, {}, { places: { "package-families": ["a"] }, basePlaces: { "package-families": ["a", "b"] } });
	assert.ok(why(family).includes(named("package-families", "b")), JSON.stringify(family));
});

test("a time in a variable is motion, and a narrower reduce block stops nothing", () => {
	const found = (css) => judge(stylesheets, "web-accessibility-5", { "a.css": css }).findings.length;
	assert.equal(found(".a { transition: opacity var(--fast) }"), 1);
	assert.equal(found(".a { transition: opacity calc(1s) }"), 1);
	const stop = "(prefers-reduced-motion: reduce)";
	assert.equal(found(`.a { transition: opacity 1s }\n@media ${stop} { .a { transition: none } }`), 0);
	for (const outer of [`@media ${stop} and (min-width: 40em) {`, `@media (min-width: 40em) { @media ${stop} {`]) {
		assert.equal(found(`.a { transition: opacity 1s }\n${outer} .a { transition: none } ${"}".repeat(outer.split("{").length - 1)}`), 1, outer);
	}
});

test("a nested message key that is missing is found", () => {
	const got = judge(webSource, "web-content-10-keys", { "m/en.json": '{"a":{"b":"x","c":"y"}}', "m/de.json": '{"a":{"b":"x"}}' }, undefined, { places: { messages: ["m/*.json"], base: "en" } });
	assert.deepEqual(got.findings.map((f) => f.message.split(": ")[1]), ["a.c of the base language is missing"]);
});

test("a unit template is read, and SuccessfulExit after a nested dict", () => {
	const places = { files: "d" };
	const template = judge(unitFiles, "restart", { "d/b.service.tmpl": "[Service]\nRestart=always\n" }, undefined, { places });
	assert.ok(template.findings.length > 0, JSON.stringify(template));
	const plist = '<plist version="1.0"><dict><key>KeepAlive</key><dict><key>PathState</key><dict><key>/a</key><true/></dict><key>SuccessfulExit</key><true/></dict></dict></plist>';
	assert.equal(judge(unitFiles, "keep-alive", { "d/a.plist": plist }, undefined, { places }).findings.length, 1);
});

test("an address a browser loads from elsewhere is found however it is written", () => {
	const loaded = (html) => {
		const input = { entries: [{ entry: "web-speed-7", made: { out: { path: "dist/", files: [{ path: "dist/a.html", text: html }] } } }], files: {} };
		return builtWeb(asRunner(input));
	};
	for (const html of ['<script src=" https://x.test/a.js"></script>', '<script src="https:/x.test/a.js"></script>', '<script src="\\\\x.test/a.js"></script>', '<base href="https://x.test/"><script src="a.js"></script>', '<script src="https://x.test/a.js" src="a.js"></script>', '<!--><script src="https://x.test/a.js"></script>-->']) {
		assert.equal(loaded(html).findings.length, 1, `${html}: ${JSON.stringify(loaded(html))}`);
	}
	assert.deepEqual(loaded('<script src="/a.js"></script><img src="data:image/png;base64,x">').findings, []);
});

test("an app shell pattern that matches nothing is named", () => {
	const sources = ["src/shell/compose.ts", "src/shell/router.ts", "src/modules/a/manifest.ts", "src/modules/a/index.ts"];
	const files = { ...Object.fromEntries(sources.map((path) => [path, ""])), "graph.json": '{"modules":[]}' };
	const made = { boundaries: { path: "b.json", text: JSON.stringify({ files: Object.fromEntries(sources.map((path) => [path, []])) }) } };
	const got = judge(layers, "arch-ports-13", files, undefined, { places: { ...layerPlaces, "app-shell": ["src/shell/**", "gone/**"] }, made });
	assert.ok(why(got).includes("the app-shell pattern gone/** matches nothing"), JSON.stringify(got));
});

test("a part, a root config and a token source taken out of their place are named", () => {
	const cases = [
		[structure, "arch-structure-2", "parts", ["a/*"], ["a/*", "b/*"], "b/*"],
		[lintReports, "ts-lint-config-7-ignored", "configs", ["a.config.js"], ["a.config.js", "b.config.js"], "b.config.js"],
	];
	for (const [check, entry, key, now, was, lost] of cases) {
		const got = judge(check, entry, { "a.config.js": "" }, { "a.config.js": "" }, { places: { [key]: now }, basePlaces: { [key]: was } });
		assert.ok(why(got).includes(named(key, lost)), `${entry} ${key}: ${JSON.stringify(got)}`);
	}
	const files = { "a.css": ":root { --a: 1 }", "src/a.ts": "" };
	const got = judge(stylesheets, "web-tokens-17-unread", files, files, { places: { sources: [] }, basePlaces: { sources: ["src/**"] } });
	assert.deepEqual(why(got), ["src/a.ts was read by the settings at the merge base and is read no more"]);
});

test("a place that takes no file is named beside one that does", () => {
	const gone = (got, text) => assert.ok(why(got).includes(text), JSON.stringify(got));
	const files = { "d/a.service": "[Service]\n", "d/a.md": "## Trust\nx\n" };
	for (const entry of ["restart", "well-formed", "trust-line"]) {
		const key = entry === "trust-line" ? "daemon-notes" : "files";
		gone(judge(unitFiles, entry, files, undefined, { places: { [key]: ["d", "typo"] } }), `the place ${key}: typo holds no tracked file`);
	}
	gone(judge(webSource, "web-testing-8-file", { "p/a.tsx": "" }, undefined, { places: { pages: ["p/*", "typo/*"] } }), "the pages pattern typo/* matches nothing");
	gone(judge(webSource, "web-content-10-keys", { "m/en.json": '{"a":"x"}' }, undefined, { places: { messages: ["m/*.json", "typo/*"], base: "en" } }), "the messages pattern typo/* matches nothing");
});
