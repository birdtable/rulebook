// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";

const check = (input) => checkInput(asRunner(input));

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));

function read(dir) {
	const files = {};
	if (!existsSync(dir)) return files;
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// Where each rule's files lie in its pair.
const places = {
	doors: "doors.json",
	generatedFiles: "generated.json",
	lists: "lists.json",
	manifests: ["package.json"],
	modules: ["internal/*"],
	owners: "owners.json",
	parameters: "project.json",
	parts: ["parts/*"],
	catalogue: "catalogue.md",
	records: "docs/decisions/",
	registries: ["rules.jsonl"],
	shared: "shared.json",
	stack: "stack.json",
	tables: ["layers.json"],
	template: "template.json",
};

// A pair with before/ and after/ is a change against its base.
function run(entry, dir) {
	const before = existsSync(join(dir, "before")) ? read(join(dir, "before")) : undefined;
	const files = existsSync(join(dir, "after")) ? { ...read(dir), ...read(join(dir, "after")) } : read(dir);
	const made = files["message.txt"] === undefined ? {} : { message: { path: "message.txt", text: files["message.txt"] } };
	return check({
		entries: [{ entry, places: { ...places, ...(files["go.mod"] ? { manifests: ["go.mod"] } : {}) }, made }],
		files,
		before,
	});
}

for (const { entry, pair, path } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(run(entry, join(dir, "good")), { findings: [], notJudged: [] });
		const { findings, notJudged } = run(entry, join(dir, "bad"));
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === path), `found at ${findings.map((f) => f.path)}, not at ${path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
}

test("an empty project is not judged by any entry", () => {
	for (const entry of Object.keys(ENTRIES)) {
		const got = check({ entries: [{ entry, places }], files: {}, before: {} });
		assert.deepEqual(got.findings, [], entry);
		if (!["arch-decisions-2", "arch-structure-1", "arch-structure-2"].includes(entry)) assert.ok(got.notJudged.length, entry);
	}
});

test("a part without its catalogue row and example is found", () => {
	const got = check({
		entries: [{ entry: "arch-structure-2", places }],
		files: { "rules.jsonl": "", "catalogue.md": "", "parts/a/a.ts": "" },
		before: {},
	});
	assert.equal(got.findings.length, 2);
});

const over = (entry, files, before, more) => check({ entries: [{ entry, places: { ...places, ...more } }], files, before });

test("a repeated line does not stand for a missing file", () => {
	const got = over("arch-structure-9", { "lists.json": '[{"file":"c.txt","folder":"c","generated":true}]', "c.txt": "a\na\n", "c/a": "", "c/b": "" });
	assert.equal(got.findings.length, 1);
});

test("a part is named whole, and its example is a file of that name", () => {
	const got = over("arch-structure-2", { "rules.jsonl": "", "catalogue.md": "| parts/ab |", "parts/a/example-x/a.ts": "" }, {});
	assert.equal(got.findings.length, 2);
});

test("a generated table keeps its prose", () => {
	const row = JSON.stringify([{ package: "internal/a", why: "one two three four five six seven" }]);
	const got = over("arch-structure-10", { "docs.json": row, "generated.json": '["docs.json"]' }, undefined, { tables: ["docs.json"] });
	assert.deepEqual(got, { findings: [], notJudged: [] });
});

test("a test-only folder and a listed generated file are no new module", () => {
	const files = { "internal/t/a_test.go": "", "internal/g/z.go": "", "generated.json": '["internal/g/z.go"]' };
	assert.deepEqual(over("arch-decisions-2", files, {}), { findings: [], notJudged: [] });
});

const embed = (pattern, more, pages = ["web/dist"]) =>
	check({ entries: [{ entry: "daemon-lifecycle-4", places: { "embedded-pages": pages } }], files: { "web/embed.go": `package web\n\n//go:embed ${pattern}\nvar Page embed.FS\n`, ...more } });

test("an all: embed of a page folder that holds a placeholder is red", () => {
	for (const pattern of ["all:dist", 'other "all:dist"', "all:dist/assets"]) {
		const file = pattern.endsWith("assets") ? "web/dist/assets/.gitkeep" : "web/dist/.gitkeep";
		assert.deepEqual(embed(pattern, { [file]: "" }).findings.map((f) => f.path), [file], pattern);
	}
	const above = check({ entries: [{ entry: "daemon-lifecycle-4", places: { "embedded-pages": ["web/dist"] } }], files: { "embed.go": "//go:embed all:web\n", "web/dist/_keep": "" } });
	assert.equal(above.findings.length, 1);
});

test("an embed that takes no placeholder, or is no page, is clean", () => {
	const clean = { findings: [], notJudged: [] };
	assert.deepEqual(embed("dist", { "web/dist/.gitkeep": "" }), clean);
	assert.deepEqual(embed("all:dist", { "web/dist/index.html": "" }), clean);
	assert.deepEqual(embed("dist\n//go:embed all:sql", { "web/sql/.keep": "" }), clean);
});

test("a pattern that matches the placeholder itself is red without all:", () => {
	for (const pattern of ["dist/*", "dist/.gitkeep"]) assert.deepEqual(embed(pattern, { "web/dist/.gitkeep": "" }).findings.map((f) => f.path), ["web/dist/.gitkeep"], pattern);
	assert.deepEqual(embed("dist/*", { "web/dist/assets/.gitkeep": "" }), { findings: [], notJudged: [] });
});

test("a page folder that no go:embed line covers is not judged by its name", () => {
	const got = embed("dist", {}, ["web/dsit"]);
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
	assert.match(got.notJudged[0].reason, /web\/dsit/);
});

test("a wildcard over a page folder, no Go file and no place are not judged", () => {
	for (const got of [embed("all:dist/*", { "web/dist/.gitkeep": "" }), check({ entries: [{ entry: "daemon-lifecycle-4", places: { "embedded-pages": ["web/dist"] } }], files: { "web/dist/.gitkeep": "" } }), check({ entries: [{ entry: "daemon-lifecycle-4", places: {} }], files: { "a.go": "package a\n" } })]) {
		assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
	}
});

const sharedPlaces = { "shared-packages": ["shared/*"], consumers: ["web", "admin"], owners: "owners.json", catalogue: "shared.md" };
const sharedTree = { "shared/date/date.ts": "", "web/a.ts": "", "admin/b.ts": "", "owners.json": '{"shared/**":"a"}', "shared.md": "- shared/date\n" };
const from = (...paths) => Object.fromEntries(["web/a.ts", "admin/b.ts"].map((p) => [p, paths.includes(p) ? ["shared/date/date.ts"] : []]));
const sharing = (imports, { files = sharedTree, places = sharedPlaces } = {}) =>
	check({ entries: [{ entry: "arch-shared-10", places, made: imports ? { boundaries: { path: "b.json", text: JSON.stringify({ files: imports }) } } : {} }], files });

test("a shared package with one consumer, no owner or no line is found", () => {
	assert.deepEqual(sharing(from("web/a.ts", "admin/b.ts")), { findings: [], notJudged: [] });
	assert.deepEqual(sharing(from("web/a.ts")).findings.map((f) => f.message), ["shared/date is shared and has 1 consumer"]);
	const bare = sharing(from("web/a.ts", "admin/b.ts"), { files: { ...sharedTree, "owners.json": "{}", "shared.md": "- shared/dates\n" } });
	assert.equal(bare.findings.length, 2);
});

test("an exempt folder passes the count, and what cannot be counted is not judged", () => {
	const places = { ...sharedPlaces, "shared-exempt": ["shared/date"] };
	assert.deepEqual(sharing(from("web/a.ts"), { places }), { findings: [], notJudged: [] });
	for (const got of [sharing(undefined), sharing({ "web/a.ts": ["shared/date/date.ts"] })]) assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
});
