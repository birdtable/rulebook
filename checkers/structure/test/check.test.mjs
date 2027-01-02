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
	dataFiles: ["data/**"],
	dataSchemas: "schemas.json",
	doors: "doors.json",
	generatedFiles: "generated.json",
	lists: "lists.json",
	manifests: ["package.json"],
	modules: ["internal/*"],
	owners: "owners.json",
	parameters: "project.json",
	parts: ["parts/*"],
	catalogue: "catalogue.md",
	readerNames: "test/readers.txt",
	records: "docs/decisions/",
	registries: ["rules.jsonl"],
	shared: "shared.json",
	shipped: ["internal/**"],
	stack: "stack.json",
	tables: ["layers.json"],
	template: "template.json",
	foreignNames: "foreign.txt",
	platformWords: "platform.txt",
	fakes: ["internal/port/fake/**"],
	productWords: "product.txt",
	sharedSources: ["shared/**"],
	sharedParts: ["shared/*"],
	listing: "catalogue.md",
	ownerFile: "owner.json",
	binaries: ["cmd/*"],
	closures: "closures.json",
	programNames: "program.txt",
	infraSources: ["infra/**"],
	programNameHome: "infra/app.ts",
	brandNames: "brand.txt",
	brandedSources: ["src/**"],
	brandConfig: "src/brand.ts",
	slots: ["internal/backends"],
	entryPoints: ["cmd/**"],
	raceRuns: ["Makefile"],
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

test("a file at the root stands in no folder", () => {
	const shared = over("arch-shared-10", { "notes.txt": "", "a/x.ts": "", "a/README.md": "x", "catalogue.md": "a" }, undefined, { sharedParts: ["*"] });
	assert.deepEqual(shared, { findings: [], notJudged: [] });
	const built = over("supply-intake-2", { "main.go": "", "a/main.go": "", "closures.json": '{"a":"allow.txt"}', "allow.txt": "x" }, undefined, { binaries: ["*"] });
	assert.deepEqual(built, { findings: [], notJudged: [] });
});

test("a test-only folder and a listed generated file are no new module", () => {
	const files = { "internal/t/a_test.go": "", "internal/g/z.go": "", "generated.json": '["internal/g/z.go"]', "package.json": "{}" };
	assert.deepEqual(over("arch-decisions-2", files, { "package.json": "{}" }), { findings: [], notJudged: [] });
});

const reasons = (got) => got.notJudged.map((n) => n.reason).join("; ");

test("a manifest that is not there, or new, is named", () => {
	const none = { "generated.json": "[]" };
	assert.match(reasons(over("arch-decisions-2", none, {})), /package\.json is not there/);
	assert.match(reasons(over("arch-decisions-2", { ...none, "package.json": "{}" }, {})), /package\.json is not at the merge base/);
});

test("an empty list of manifests is not judged", () => {
	const shared = { "shared.json": '{"own":"@a/","modules":[{"module":"@a/x","owner":"o"}]}' };
	const stack = { "project.json": '{"kind":"k","framework":"f"}', "stack.json": '{"k":[]}' };
	assert.match(reasons(over("arch-shared-1", shared, {}, { manifests: [] })), /manifests/);
	assert.match(reasons(over("arch-structure-4", stack, {}, { manifests: [] })), /manifests/);
	assert.match(reasons(over("arch-decisions-2", { "generated.json": "[]" }, {}, { manifests: [] })), /manifests/);
});

test("a prefix of the project's own that is no text is not judged", () => {
	const files = { "shared.json": '{"own":{},"modules":[{"module":"@a/x","owner":"o"}]}', "package.json": "{}" };
	assert.match(reasons(over("arch-shared-1", files, {})), /own/);
});

test("a tree with no source file has no folders to judge", () => {
	assert.match(reasons(over("arch-structure-1", {}, {})), /the tree/);
});

test("an empty list of registries, row parts or part places is not judged", () => {
	for (const [name, more] of [["registries", { registries: [] }], ["rowParts", {}], ["parts", { parts: [] }]]) {
		const options = name === "rowParts" ? { rowParts: [] } : undefined;
		const got = check({ entries: [{ entry: "arch-structure-2", options, places: { ...places, ...more } }], files: { "rules.jsonl": "", "catalogue.md": "" }, before: {} });
		assert.match(reasons(got), new RegExp(name));
	}
});

test("a template place that holds no list of names is not judged", () => {
	const files = { "template.json": '{"places":{"src":"abc"}}', "src/a/x.ts": "" };
	assert.match(reasons(over("arch-structure-6", files, {})), /src holds no list/);
});

test("a hand list that the base does not hold is named", () => {
	const files = { "lists.json": '[{"file":"c.txt","folder":"c"}]', "c.txt": "a\n" };
	assert.match(reasons(over("arch-structure-9", files, {})), /c\.txt is not at the merge base/);
});

test("an option of another type than its default is not judged", () => {
	const row = '[{"package":"internal/a","why":"one two"}]';
	const got = check({ entries: [{ entry: "arch-structure-10", options: { words: "many" }, places }], files: { "layers.json": row, "generated.json": "[]" } });
	assert.match(reasons(got), /words is not a number/);
});

test("a modules or parts place that matches no folder is named", () => {
	const files = { "src/a.ts": "", "package.json": "{}" };
	const got = check({
		entries: [
			{ entry: "arch-decisions-2", places: { modules: ["gone/*"], manifests: ["package.json"], records: "docs/", generatedFiles: "g.json" } },
			{ entry: "arch-structure-2", places: { parts: ["other/*"], catalogue: "c.md" } },
		],
		files: { ...files, "g.json": "[]" },
		base: { files },
	});
	const reasons = got.notJudged.map((n) => n.reason);
	assert.ok(reasons.includes("the modules place gone/* matches nothing"), reasons.join("; "));
	assert.ok(reasons.includes("the parts place other/* matches nothing"), reasons.join("; "));
});

test("an owners pattern, a template place and a list folder that match nothing are named", () => {
	const got = check({
		entries: [
			{ entry: "arch-layers-12", places: { owners: "o.json" } },
			{ entry: "arch-structure-6", places: { template: "t.json" } },
			{ entry: "arch-structure-9", places: { lists: "l.json" } },
		],
		files: { "o.json": '{"**": "a", "gone/**": "b"}', "t.json": '{"places": {"nowhere": ["x"]}}', "l.json": '[{"file": "list.txt", "folder": "gone", "generated": true}]', "list.txt": "" },
	});
	const reasons = got.notJudged.map((n) => n.reason).join("; ");
	for (const want of ["the owners pattern gone/** matches nothing", "the place nowhere matches nothing", "gone holds no file"]) assert.ok(reasons.includes(want), reasons);
});

test("one manifest of the list is enough, none is named", () => {
	const manifests = ["package.json", "go.mod"];
	const run = (files) => check({ entries: [{ entry: "arch-structure-4", places: { manifests, parameters: "p.json", stack: "s.json" } }], files: { "s.json": '{"web": []}', "p.json": '{"kind": "web", "framework": "react"}', ...files }, base: { files } });
	const one = run({ "package.json": "{}" });
	assert.ok(one.notes?.some((n) => n.message === "go.mod is not there"), JSON.stringify(one));
	assert.ok(!one.notJudged.some((n) => n.reason.includes("go.mod")), JSON.stringify(one));
	const none = run({ "a.txt": "" });
	assert.ok(none.notJudged.some((n) => n.reason.endsWith("no manifest to read")), JSON.stringify(none));
});

test("service-contract-18: whole words only, tests passed over, and nothing to judge is not a pass", () => {
	const run = (files, set = places) => check({ entries: [{ entry: "service-contract-18", places: set }], files });
	const names = { "test/readers.txt": "home-panel\n" };
	assert.deepEqual(run({ ...names, "internal/a.go": "// xhome-panels\n" }), { findings: [], notJudged: [] });
	assert.deepEqual(run({ ...names, "internal/a.go": "a\n", "internal/a_test.go": "// home-panel\n" }).findings, []);
	const hit = run({ ...names, "internal/a.go": "a\n// for Home-Panel_url\n" }).findings;
	assert.deepEqual(hit.map((f) => [f.path, f.line]), [["internal/a.go", 2]]);
	assert.equal(run({ "test/readers.txt": "# none\n", "internal/a.go": "a\n" }).notJudged.length, 1);
	assert.equal(run(names).notJudged.length > 0, true);
	assert.match(run({ ...names, "internal/a.go": null }).notJudged[0].reason, /there without text/);
	assert.equal(run(names, {}).notJudged.length, 1);
});

test("go-concurrency-6: the leak check and the race run are each asked for", () => {
	const app = "package app\n\nfunc Start() {\n\tgo serve()\n}\n";
	const files = { "internal/app/run.go": app, "internal/app/run_test.go": "package app\n\nfunc TestMain() { goleak.VerifyTestMain(m) }\n", Makefile: "test:\n\tgo test\n" };
	const { findings } = check({ entries: [{ entry: "go-concurrency-6", places }], files });
	assert.deepEqual(findings.map((f) => f.path), ["Makefile"]);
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

test("a wildcard in a folder does not cover a page folder it matches no file of", () => {
	const got = embed("*.html", { "web/index.html": "" }, ["web/dsit"]);
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
	assert.match(got.notJudged[0].reason, /web\/dsit/);
	for (const pattern of ["*", "dist/*.html"]) assert.deepEqual(embed(pattern, { "web/dist/index.html": "" }), { findings: [], notJudged: [] }, pattern);
});

test("a wildcard at the root does not cover every page folder", () => {
	const got = check({
		entries: [{ entry: "daemon-lifecycle-4", places: { "embedded-pages": ["web/dist"] } }],
		files: { "embed.go": "//go:embed *.txt\n", "a.txt": "", "web/dist/index.html": "" },
	});
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
});

test("a data file with no schema, an open schema and a logic delimiter are each found", () => {
	const files = {
		"schemas.json": '{"data/a.json":"schema.json"}',
		"schema.json": '{"type":"object","additionalProperties":false,"properties":{"rows":{"type":"array","items":{"type":"object"}}}}',
		"data/a.json": '{"rows":[{"text":"Hello {name}"},{"text":"${x}"}]}',
		"data/b.jsonl": '{"text":"a < b"}\n{"text":"<br/>"}\n',
	};
	const out = check({ entries: [{ entry: "store-schemas-1", places, options: { placeholders: ["{name}", ""] } }], files });
	assert.deepEqual(out.findings.map((f) => f.path), ["schema.json", "data/a.json", "data/b.jsonl", "data/b.jsonl"]);
	assert.deepEqual(out.notJudged, []);
});

test("a data file or a schema that is not JSON is not judged", () => {
	const files = { "schemas.json": '{"data/*":"schema.json"}', "schema.json": "{", "data/a.yaml": "a: 1\n" };
	const out = check({ entries: [{ entry: "store-schemas-1", places }], files });
	assert.deepEqual(out.findings, []);
	assert.deepEqual(out.notJudged.map((n) => n.reason), ["schema.json is not JSON", "data/a.yaml is not JSON"]);
});
