import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, ENTRIES } from "../check.mjs";

const OPTIONS = { configs: ["*.config.*"], outputs: ["dist", "coverage"], plants: "plants.json" };

function tree(folder, at = "") {
	const out = {};
	if (!existsSync(folder)) return out;
	for (const name of readdirSync(folder)) {
		const path = `${folder}/${name}`;
		if (statSync(path).isDirectory()) Object.assign(out, tree(path, `${at}${name}/`));
		else out[at + name] = readFileSync(path, "utf8");
	}
	return out;
}

// A pair's made/<name>.json is what the runner hands over under that name, with its path.
const named = (tree) => Object.fromEntries(Object.entries(tree).map(([path, text]) => [path.replace(/\.json$/, ""), { path, text }]));

const run = (entry, files, made) => check({ entries: [{ entry, options: OPTIONS, made }], files });

for (const entry of Object.keys(ENTRIES)) {
	for (const [side, want] of [["good", 0], ["bad", 1]]) {
		test(`${entry} ${side}`, () => {
			const folder = fileURLToPath(new URL(`pairs/${entry}/${side}`, import.meta.url));
			const got = run(entry, tree(`${folder}/files`), named(tree(`${folder}/made`)));
			assert.deepEqual(got.notJudged, []);
			assert.equal(got.findings.length, want);
		});
	}
	test(`${entry} with nothing made`, () => {
		const got = run(entry, { "vite.config.ts": "" }, undefined);
		assert.deepEqual(got.findings, []);
		assert.deepEqual(got.notJudged.map((n) => n.entry), [entry]);
	});
}

const rows = (...paths) => JSON.stringify(paths.map((filePath) => ({ filePath, messages: [] })));

test("a root config the report does not hold is not linted, though one of its name lies deeper", () => {
	const files = { "vite.config.ts": "", "pkg/vite.config.ts": "" };
	const got = run("ts-lint-config-7-ignored", files, named({ "report.json": rows("/w/shop/pkg/vite.config.ts") }));
	assert.deepEqual(got.findings.map((f) => f.path), ["vite.config.ts"]);
});

test("a report of other files is not judged", () => {
	const got = run("ts-lint-config-8", { "src/a.ts": "" }, named({ "report.json": rows("/w/else/b.ts") }));
	assert.equal(got.notJudged.length, 1);
});

test("a built file named like a tracked one does not move the project's root", () => {
	const files = { "index.js": "", "vite.config.ts": "" };
	const made = named({ "report.json": rows("/p/build/index.js", "/p/vite.config.ts", "/p/index.js") });
	assert.deepEqual(run("ts-lint-config-7-ignored", files, made).findings, []);
	const got = check({ entries: [{ entry: "ts-lint-config-8", options: { ...OPTIONS, outputs: ["build"] }, made }], files });
	assert.deepEqual(got.findings.map((f) => f.path), ["build/index.js"]);
});

test("an empty list of test rules is not judged", () => {
	const made = named({ "printed.json": '{"rules":{"max-lines-per-function":[2]}}' });
	const got = check({ entries: [{ entry: "ts-lint-config-5-rules", options: { testRules: [] }, made }], files: {} });
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
});

test("a report row with no list of messages is not judged", () => {
	const made = named({ "report.json": JSON.stringify([{ filePath: "/p/vite.config.ts" }]) });
	const got = run("ts-lint-config-7-parse", { "vite.config.ts": "" }, made);
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
});

test("a root config the linter did not lint is not judged as parsing", () => {
	const got = run("ts-lint-config-7-parse", { "vite.config.ts": "", "a.ts": "" }, named({ "report.json": rows("/p/a.ts") }));
	assert.equal(got.notJudged.length, 1);
	assert.match(got.notJudged[0].reason, /vite\.config\.ts/);
});

test("a root config renamed among several is named", () => {
	const got = check({
		entries: [{ entry: "ts-lint-config-7-ignored", places: { configs: ["*.config.js"] }, made: { report: { path: "r.json", text: '[{"filePath":"/w/a.config.js","messages":[]}]' } } }],
		files: { "a.config.js": "" },
		base: { files: { "a.config.js": "", "b.config.js": "" } },
	});
	assert.match(got.notJudged[0]?.reason ?? "", /b\.config\.js/);
});
