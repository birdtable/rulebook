// A place narrowed in the change that loses what it judged: what the base's places or options took is not judged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check as baselines } from "./baselines/check.mjs";
import { check as builtWeb } from "./built-web/check.mjs";
import { check as changeRecords } from "./change-records/check.mjs";
import { check as docs } from "./docs/check.mjs";
import { check as gateRecords } from "./gate-records/check.mjs";
import { check as nameLists } from "./name-lists/check.mjs";
import { check as layers } from "./layers/check.mjs";
import { places as layerPlaces } from "./layers/test/run.mjs";
import { check as lintReports } from "./lint-reports/check.mjs";
import { check as projectConfig } from "./project-config/check.mjs";
import { asRunner } from "./runner-input.mjs";
import { check as sqlFiles } from "./sql-files/check.mjs";
import { check as structure } from "./structure/check.mjs";
import { check as stylesheets } from "./stylesheets/check.mjs";
import { check as unitFiles } from "./unit-files/check.mjs";
import { check as webBudget } from "./web-budget/check.mjs";
import { check as webSource } from "./web-source/check.mjs";
import { required as changeRequired } from "./change-records/shared.mjs";
import { required as layersRequired } from "./layers/new-ways.mjs";
import { required as structureRequired } from "./structure/check.mjs";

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

// A change that loosens the setting that judges it, and forms an entry passed in silence.
const has = (got, part) => assert.ok(why(got).some((r) => r.includes(part)), `${part}: ${JSON.stringify(got)}`);
const red = (got, count = 1) => assert.equal(got.findings.length, count, JSON.stringify(got));

test("oversize-count does not judge a change that raises max or widens excluded", () => {
	const before = { "a.js": "1\n", "gen/b.js": "1\n" };
	const files = { "a.js": "1\n2\n3\n", "gen/b.js": "1\n2\n3\n" };
	const got = (options, baseOptions) => judge(baselines, "oversize-count", files, before, { options, baseOptions, basePlaces: {} });
	has(got({ max: 5 }, { max: 2 }), "max rose from 2 to 5");
	has(got({ max: 2, excluded: ["gen/**"] }, { max: 2 }), "gen/b.js is excluded now");
	has(judge(baselines, "oversize-count", files, before, { options: { max: 2 }, baseOptions: null, basePlaces: null }), "can't be read");
});

test("suppressed-file-lines does not judge a suppressions place pointed elsewhere", () => {
	const files = { "a.json": '{"x.js":{}}', "b.json": '{"y.js":{}}', "x.js": "1\n2\n", "y.js": "1\n" };
	const got = judge(baselines, "suppressed-file-lines", files, { ...files, "x.js": "1\n" }, { places: { suppressions: "b.json" }, basePlaces: { suppressions: "a.json" } });
	has(got, named("suppressions", "a.json"));
});

test("change-records does not judge a pattern place narrowed or pointed elsewhere", () => {
	const files = { "a.md": "# a-b\n", "README.md": "", "package.json": "{}", "u.timer": "", "b.json": '{"runs":[]}' };
	const cases = [
		["arch-structure-8", "live-paths", { "refactor-records": "r.json" }],
		["supply-intake-3", "manifests", { "intake-record": "i.json" }],
		["web-delivery-5", "surfaces", { "surface-signatures": "s.json" }],
		["docs-samples-3", "behaviour-records", { documents: ["README.md"], "no-docs": "n.json" }],
		["docs-samples-3", "documents", { "behaviour-records": ["u.timer"], "no-docs": "n.json" }],
		["arch-decisions-5", "id-files", {}],
		["daemon-resilience-7", "recurring-runs", { "run-budgets": "b.json" }],
	];
	for (const [entry, key, rest] of cases) {
		const held = key === "manifests" ? "package.json" : "a.md";
		const got = judge(changeRecords, entry, files, files, { places: { ...rest, [key]: [held] }, basePlaces: { ...rest, [key]: [held, "gone.md"] } });
		has(got, named(key, "gone.md"));
	}
});

test("a document the change adds to the documents place does not stand for the change's document", () => {
	const before = { "c.json": "1", "README.md": "", "x.ts": "1" };
	const files = { "c.json": "2", "README.md": "", "x.ts": "2", "n.json": '{"none":[]}' };
	const places = { "behaviour-records": ["c.json"], "no-docs": "n.json" };
	const got = judge(changeRecords, "docs-samples-3", files, before, { places: { ...places, documents: ["README.md", "x.ts"] }, basePlaces: { ...places, documents: ["README.md"] } });
	has(got, "x.ts is a document now");
});

test("docs-freshness-3-date-only does not judge a narrowed docs folder", () => {
	const files = { "docs/a.md": "Status: open. As of 2026-01-02.\n", "notes/b.md": "x\n" };
	const got = judge(docs, "docs-freshness-3-date-only", files, files, { places: { "docs-folder": "notes/**" }, basePlaces: { "docs-folder": "docs/**" } });
	has(got, named("docs-folder", "docs/**"));
});

test("new-exemption does not judge an exemptions place pointed elsewhere", () => {
	const file = '{"exemptions":[{"id":"a","rule":"r","path":"x"}]}';
	const files = { "narrow.json": file, "wide.json": file, "changes.json": '{"changes":[]}' };
	const places = { changes: "changes.json" };
	const got = judge(gateRecords, "new-exemption", files, files, { places: { ...places, exemptions: "wide.json" }, basePlaces: { ...places, exemptions: "narrow.json" } });
	has(got, "narrow.json for exemptions");
});

test("legacy-files does not judge narrowed sources", () => {
	const before = { "l.json": '{"layers":["src"]}', "old/a.go": "1" };
	const files = { ...before, "old/b.ts": "2" };
	const got = judge(gateRecords, "legacy-files", files, before, { places: { layout: "l.json" }, basePlaces: { layout: "l.json" }, options: { sources: [".go"] }, baseOptions: {} });
	has(got, "old/b.ts is not read now");
});

test("a column a MySQL form retypes is destroyed", () => {
	for (const sql of ["ALTER TABLE a MODIFY COLUMN b int;", "ALTER TABLE a MODIFY b int;", "ALTER TABLE a ADD c int, CHANGE COLUMN b d int;"]) {
		const got = judge(sqlFiles, "planned", { "m/2.sql": sql, "plans/p.md": "x\n" }, {}, { places: { files: "m/**", plans: "plans/**" }, basePlaces: {} });
		assert.ok(got.findings.some((f) => f.message.includes("the type of a.b")), `${sql}: ${JSON.stringify(got)}`);
	}
});

test("structure does not judge a folder the change adds to skipped, or a forbidden name it drops", () => {
	const before = { "a/x.go": "" };
	const files = { ...before, "util/y.go": "" };
	for (const entry of ["arch-decisions-2", "arch-structure-1"]) {
		const got = judge(structure, entry, files, before, { places: { modules: ["*"], records: "d/", manifests: ["go.mod"], doors: "doors.json" }, options: { skipped: ["util"] }, baseOptions: {}, basePlaces: {} });
		has(got, "util/y.go is passed over now");
	}
	const got = judge(structure, "arch-structure-1", { ...before, "util/y.go": "" }, before, { places: { doors: "doors.json" }, options: { forbidden: [] }, baseOptions: {}, basePlaces: {} });
	has(got, "forbidden names util no more");
});

test("a require block with no space is read", () => {
	const places = { modules: ["*"], records: "d/", manifests: ["go.mod"] };
	const got = judge(structure, "arch-decisions-2", { "go.mod": "module m\nrequire(\n\tx.test/a v1.0.0\n)\n" }, { "go.mod": "module m\n" }, { places });
	red(got);
});

test("declarations straight inside an at-rule inside a rule are read", () => {
	const css = ":root { --a: 1; @media (prefers-color-scheme: dark) { --a: 2; --b: 3 } }";
	for (const entry of ["web-tokens-11-override", "web-tokens-11-mode"]) assert.ok(judge(stylesheets, entry, { "a.css": css }).findings.length > 0, entry);
	red(judge(stylesheets, "web-accessibility-5", { "a.css": ".p { @media (min-width: 1px) { animation: x 1s } }" }));
});

test("keep-alive finds every condition that restarts after a clean exit", () => {
	const plist = (alive) => `<plist version="1.0"><dict><key>KeepAlive</key><dict>${alive}</dict></dict></plist>`;
	const found = (alive) => judge(unitFiles, "keep-alive", { "d/a.plist": plist(alive) }, undefined, { places: { files: "d" } }).findings.length;
	assert.equal(found("<key>Crashed</key><false/>"), 1);
	assert.equal(found("<key>OtherJobEnabled</key><dict><key>b</key><true/></dict>"), 1);
	assert.equal(found("<key>PathState</key><dict><key>/a</key><true/></dict>"), 1);
	assert.equal(found("<key>Crashed</key><true/><key>SuccessfulExit</key><false/>"), 0);
});

test("banned-present-shrinks finds a name unbanned by the change, and an optional dependency", () => {
	const places = { manifest: "package.json", banned: "banned.json" };
	const base = { "package.json": '{"dependencies":{"a":"1"}}', "banned.json": '["x","y"]' };
	const got = (files, rest = {}) => judge(webBudget, "banned-present-shrinks", { ...base, ...files }, base, { places, basePlaces: places, ...rest });
	has(got({ "package.json": '{"dependencies":{"a":"1","x":"1"}}', "banned.json": '["y"]' }), "names it no more");
	red(got({ "package.json": '{"dependencies":{"a":"1"},"optionalDependencies":{"x":"1"}}' }));
	has(got({ "other.json": '["y"]' }, { places: { ...places, banned: "other.json" } }), named("banned", "banned.json"));
});

test("a require line with a comment and a replace by a module are read", () => {
	const places = { modules: ["*"], records: "d/", manifests: ["go.mod"] };
	const got = (mod) => judge(structure, "arch-decisions-2", { "go.mod": `module m\n${mod}` }, { "go.mod": "module m\n" }, { places });
	red(got("require ( // direct\n\tx.test/a v1.0.0\n)\n"));
	red(got("replace x.test/a => x.test/b v1.0.0\n"));
	red(got("replace (\n\tx.test/a => x.test/b v1.0.0\n)\n"));
});

test("arch-structure-2 does not judge a folder the change adds to skipped", () => {
	const before = { "parts/a/x.go": "", "c.md": "parts/a\n" };
	const got = judge(structure, "arch-structure-2", { ...before, "parts/new/y.go": "" }, before, { places: { parts: ["parts/*"], catalogue: "c.md" }, options: { skipped: ["new"] }, baseOptions: {}, basePlaces: {} });
	has(got, "parts/new/y.go is passed over now");
});

test("escape-suppressions-shrink does not judge a narrowed escapes", () => {
	const files = { "s.json": '{"a.ts":{"no-explicit-any":{"count":2}}}' };
	const got = (baseOptions) => judge(baselines, "escape-suppressions-shrink", files, { "s.json": "{}" }, { places: { suppressions: "s.json" }, basePlaces: { suppressions: "s.json" }, options: { escapes: ["ban-ts-comment"] }, baseOptions });
	has(got({ escapes: ["ban-ts-comment", "no-explicit-any"] }), "escapes names no-explicit-any no more");
	has(got({}), "no-explicit-any no more");
	has(got(null), "can't be read");
});

test("dependency-count-shrinks counts an optional dependency", () => {
	const places = { manifest: "package.json" };
	const before = { "package.json": '{"dependencies":{"a":"1"}}' };
	red(judge(webBudget, "dependency-count-shrinks", { "package.json": '{"dependencies":{"a":"1"},"optionalDependencies":{"x":"1"}}' }, before, { places, basePlaces: places }));
});

test("structure does not judge a record, door, catalogue or generated-files place pointed elsewhere, or a row part dropped", () => {
	const files = { "a/x.go": "", "go.mod": "module m\n", "g.json": "[]", "c.md": "", "doors.json": '["cli"]', "r.jsonl": "" };
	const places = { modules: ["*"], records: "d/", manifests: ["go.mod"], generatedFiles: "g.json", doors: "doors.json", parts: ["parts/*"], catalogue: "c.md", registries: ["r.jsonl"] };
	const got = (entry, key, value, rest = {}) => judge(structure, entry, files, files, { places: { ...places, [key]: value }, basePlaces: places, ...rest });
	has(got("arch-decisions-2", "records", ""), named("records", "d/"));
	has(got("arch-decisions-2", "generatedFiles", "a/x.go"), named("generatedFiles", "g.json"));
	has(got("arch-structure-1", "doors", "other.json"), named("doors", "doors.json"));
	has(got("arch-structure-2", "catalogue", "a/x.go"), named("catalogue", "c.md"));
	has(got("arch-structure-2", "words", 6, { options: { rowParts: ["check"] }, baseOptions: {} }), "rowParts names plant no more");
});

test("only a whole indirect comment on a require line hides a module", () => {
	const places = { modules: ["*"], records: "d/", manifests: ["go.mod"] };
	const got = (mod) => judge(structure, "arch-decisions-2", { "go.mod": `module m\n${mod}` }, { "go.mod": "module m\n" }, { places });
	red(got("require x.test/a v1.0.0 // indirect by way of b\n"));
	red(got("require x.test/a v1.0.0 // was // indirect\n"));
	red(got("replace x.test/b => x.test/c v1.0.0 // indirect\n"));
	red(got("require x.test/a v1.0.0 // indirect\n"), 0);
	red(got("require x.test/a v1.0.0 // indirect; kept\n"), 0);
});

// One table of go.mod texts, each with the modules it brings in, held against the three readers. A `replace` row
// brings in nothing for layers on purpose: code imports the old name, so no adapter could be asked to import the
// new one (layers/README.md, Misses).
const A = "x.test/a";
const GO_MOD = [
	["require (\n\tx.test/a v1.0.0\n)", [A]],
	["require(\n\tx.test/a v1.0.0\n)", [A]],
	["require  (\n\tx.test/a v1.0.0\n)", [A]],
	["require\t(\n\tx.test/a v1.0.0\n)", [A]],
	["require ( // direct\n\tx.test/a v1.0.0\n)", [A]],
	["require (\n)\nx.test/a v1.0.0", []],
	["require (\n) // end\nx.test/a v1.0.0", []],
	["require x.test/a v1.0.0", [A]],
	["require x.test/a v1.0.0 // why", [A]],
	["require (\n\tx.test/a v1.0.0 // why\n)", [A]],
	['require "x.test/a" v1.0.0', [A]],
	['require (\n\t"x.test/a" v1.0.0\n)', [A]],
	["require x.test/a v1.0.0 // indirect", []],
	["require (\n\tx.test/a v1.0.0 // indirect\n)", []],
	["require x.test/a v1.0.0 //indirect; kept for b", []],
	["require x.test/a v1.0.0 // indirect by way of b", [A]],
	["require x.test/a v1.0.0 // was // indirect", [A]],
	["require ( // a\u2028b\n\tx.test/a v1.0.0\n)", [A]],
	["require (\n) // a\u2028b\nx.test/a v1.0.0", []],
	["require ( // a\u2029b\n\tx.test/a v1.0.0\n)", [A]],
	["require (\n) // a\u2029b\nx.test/a v1.0.0", []],
	["require ( // a\rb\n\tx.test/a v1.0.0\n)", [A]],
	["require (\n) // a\rb\nx.test/a v1.0.0", []],
	["require x.test/a v1.0.0 // \ufeffindirect", [A]],
	["require x.test/a v1.0.0 // indirect\ufeff", [A]],
	["replace x.test/b => x.test/a v1.0.0", [A], "replace"],
	["replace x.test/b v1.0.0 => x.test/a v1.0.0", [A], "replace"],
	["replace x.test/b => x.test/a v1.0.0 // indirect", [A], "replace"],
	['replace x.test/b => "x.test/a" v1.0.0', [A], "replace"],
	["replace (\n\tx.test/b => x.test/a v1.0.0\n)", [A], "replace"],
	["replace( // forks\n\tx.test/b => x.test/a v1.0.0\n)", [A], "replace"],
	["replace x.test/b => ./b", []],
	["replace x.test/b => ../b", []],
	["replace (\n\tx.test/b => /srv/b\n)", []],
	["exclude x.test/a v1.0.0", []],
	["exclude (\n\tx.test/a v1.0.0\n)", []],
	["retract v1.0.0", []],
	["retract (\n\tv1.0.0\n\t[v1.1.0, v1.2.0]\n)", []],
];

test("the three go.mod readers bring in the same modules", () => {
	const readers = {
		structure: (files) => structureRequired(files, "go.mod"),
		"change-records": (files) => changeRequired({}, "go.mod", files),
		layers: (files) => layersRequired(files, "go.mod"),
	};
	const wrong = [];
	for (const [name, read] of Object.entries(readers)) {
		for (const [text, brought, kind] of GO_MOD) {
			const want = name === "layers" && kind === "replace" ? [] : brought;
			const got = read({ "go.mod": `module m\n${text}\n` });
			if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${name}: ${JSON.stringify(text)} gives ${JSON.stringify(got)}`);
		}
	}
	assert.deepEqual(wrong, []);
});
