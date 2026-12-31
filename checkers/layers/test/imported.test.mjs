import assert from "node:assert/strict";
import { test } from "node:test";
import { one, pairsCheck, places } from "./run.mjs";

const paths = (out) => out.findings.map((f) => f.path);

test("a Go core package that runs a process is found, and its test is not", () => {
	const files = { "src/core/a.go": "package core\n", "src/core/a_test.go": "package core\n", "src/adapter/a.go": "package adapter\n" };
	const out = one("arch-ports-1", files, { imports: { "src/core/a.go": ["net/url", "os/exec"], "src/core/a_test.go": ["os"], "src/adapter/a.go": [] } });
	assert.deepEqual(paths(out), ["src/core"]);
	assert.deepEqual(out.notJudged, []);
});

test("without a place the rule needs, it is not checked", () => {
	const files = { "src/core/a.ts": "" };
	const imports = { "src/core/a.ts": ["fs"] };
	for (const entry of ["arch-ports-1", "arch-ports-6", "arch-layers-5", "store-seams-1"]) {
		const out = one(entry, files, { imports, placed: {} });
		assert.deepEqual(out.findings, [], entry);
		assert.equal(out.notJudged.length, 1, entry);
	}
	assert.equal(one("store-seams-1", files, { imports }).notJudged.length, 1);
});

test("a Go import of a module's own package passes, and one of a package inside it is found", () => {
	const placed = { ...places, "module-manifests": ["mod/*/manifest.go"], "module-entries": ["mod/*/api.go"] };
	const files = { "mod/a/manifest.go": "", "mod/a/api.go": "", "mod/a/repo/r.go": "", "mod/b/manifest.go": "", "mod/b/use.go": "" };
	const rest = { "mod/a/manifest.go": [], "mod/a/api.go": [], "mod/a/repo/r.go": [], "mod/b/manifest.go": [] };
	const run = (to) => one("arch-layers-5", files, { placed, imports: { ...rest, "mod/b/use.go": [to] } });
	assert.deepEqual(paths(run("mod/a/api.go")), []);
	assert.deepEqual(paths(run("mod/a/repo/r.go")), ["mod/b"]);
});

test("the tree's own folder is no library, and the package of that name is", () => {
	const placed = { ...places, layers: { entry: ["src/routes/**"] } };
	const files = { "src/routes/list.go": "", "redis/items.go": "" };
	const run = (to) => one("store-seams-1", files, { placed, imports: { "src/routes/list.go": [to] } });
	assert.deepEqual(paths(run("redis/items.go")), []);
	assert.deepEqual(paths(run("redis")), ["src/routes"]);
});

test("a package the project itself declares needs no adapter", () => {
	const files = {
		"package.json": '{"dependencies":{"@acme/shared":"1"}}',
		"shared/package.json": '{"name":"@acme/shared"}',
		"go.mod": "module example.com/app\nrequire example.com/shared v0.0.0\n",
		"shared/go.mod": "module example.com/shared\n",
		"src/core/a.ts": "",
	};
	const placed = { ...places, manifests: ["**/go.mod", "**/package.json", "go.mod", "package.json"] };
	const got = { imports: { "src/core/a.ts": ["@acme/shared"] }, placed };
	assert.deepEqual(paths(one("arch-ports-6", files, got)), []);
	assert.deepEqual(paths(one("arch-ports-15", files, { ...got, before: { "package.json": "{}" } })), []);
});

test("an import belongs to the longest library it lies under", () => {
	const placed = { ...places, "library-adapters": { "cloud.google.com/go": ["src/a/**"], "cloud.google.com/go/storage": ["src/b/**"] } };
	const files = { "go.mod": "module m\n", "src/b/s.go": "" };
	const out = one("arch-ports-6", files, { placed, imports: { "src/b/s.go": ["cloud.google.com/go/storage"] } });
	assert.deepEqual(paths(out), []);
});

test("a Go package that holds an entry file is entered as a whole", () => {
	const placed = { ...places, "module-manifests": ["mod/*/manifest.go"], "module-entries": ["mod/*/api/api.go"] };
	const files = { "mod/a/manifest.go": "", "mod/a/api/api.go": "", "mod/a/api/types.go": "", "mod/b/manifest.go": "", "mod/b/use.go": "" };
	const rest = Object.fromEntries(Object.keys(files).map((p) => [p, []]));
	const out = one("arch-layers-5", files, { placed, imports: { ...rest, "mod/b/use.go": ["mod/a/api/api.go", "mod/a/api/types.go"] } });
	assert.deepEqual(paths(out), []);
});

const unjudgedOver = (entry, files, imports, placed, reason) => {
	const out = one(entry, files, { imports, placed });
	assert.deepEqual(out.findings, []);
	assert.match(out.notJudged.map((n) => n.reason).join("; "), reason);
};

test("an impure option that is no list is not judged", () => {
	unjudgedOver("arch-ports-1", { "src/core/a.ts": "" }, { "src/core/a.ts": ["fs"] }, { ...places, impure: "fs" }, /impure/);
});

test("a library table that is a list is not judged", () => {
	unjudgedOver("arch-ports-1", { "src/core/a.ts": "" }, { "src/core/a.ts": ["pg"] }, { ...places, "library-adapters": ["pg"] }, /library-adapters/);
});

test("an empty list of storage clients is not judged", () => {
	const placed = { ...places, layers: { entry: ["src/routes/**"] }, "storage-clients": [] };
	unjudgedOver("store-seams-1", { "src/routes/a.ts": "" }, { "src/routes/a.ts": ["pg"] }, placed, /storage-clients/);
});

test("one adapter a library, with no source file, is not judged", () => {
	unjudgedOver("arch-ports-6", { "package.json": "{}" }, {}, places, /no source file/);
});

// Six modules, the count the graph binds from.
const graphed = (graph, { edges = {}, before, records } = {}) => {
	const manifests = Object.fromEntries([..."abcdef"].map((m) => [`src/modules/${m}/manifest.ts`, ""]));
	const listed = Object.fromEntries(Object.keys(manifests).map((path) => [path, []]));
	const files = { ...manifests, "graph.json": JSON.stringify(graph), ...(records ? { "changes.json": JSON.stringify({ changes: records }) } : {}) };
	const base = before && { ...manifests, "graph.json": JSON.stringify(before), "changes.json": '{"changes":[]}' };
	return one("arch-layers-8", files, { imports: { ...listed, ...edges }, before: base });
};
const messages = (out) => out.findings.map((f) => f.message);

test("a cycle of the graph and a foundation edge to a business module are found", () => {
	const graph = { foundation: ["a"], edges: [["a", "b"], ["b", "a"]] };
	const out = graphed(graph, { before: graph });
	assert.deepEqual(messages(out), ["the graph has a cycle: a -> b -> a", "a is foundation and has an edge to b, which is business"]);
	assert.deepEqual(out.notJudged, []);
});

test("a new edge of the graph needs a record the change adds", () => {
	const graph = { foundation: [], edges: [["a", "b"]] };
	const before = { foundation: [], edges: [] };
	assert.deepEqual(messages(graphed(graph, { before })), ["the edge a -> b is new and no gate-change record adds it"]);
	assert.deepEqual(messages(graphed(graph, { before, records: [{ adds: "a -> b" }] })), []);
});

test("a graph with no list of edges, no foundation or no merge base is not judged", () => {
	const reasons = (out) => out.notJudged.map((n) => n.reason);
	assert.deepEqual(reasons(graphed({ modules: [] })), ["graph.json holds no list `edges` of [from, to] pairs"]);
	assert.deepEqual(reasons(graphed({ edges: [] })), [
		"graph.json holds no list `foundation` of module names",
		"there is no merge base, so a new edge is not told",
	]);
});

test("under six modules the graph does not bind", () => {
	const out = one("arch-layers-8", { "src/modules/a/manifest.ts": "" }, { imports: {} });
	assert.deepEqual([out.findings, out.notJudged], [[], []]);
	assert.equal(out.notes.length, 1);
});

const manifestsOf = (...paths) => Object.fromEntries(paths.map((path) => [path, ""]));
const six = manifestsOf(..."abcdef".split("").map((m) => `src/modules/${m}/manifest.ts`));
const sixListed = Object.fromEntries(Object.keys(six).map((path) => [path, []]));
const graphText = (edges) => JSON.stringify({ foundation: [], edges });
const why = (out) => out.notJudged.map((n) => n.reason);

test("two modules of one name, an edge of no module and a bad count are not judged", () => {
	const twice = manifestsOf("src/modules/a/manifest.ts", "src/other/a/manifest.ts");
	const placed = { ...places, "module-manifests": ["src/*/a/manifest.ts"] };
	assert.deepEqual(why(one("arch-layers-8", twice, { imports: {}, placed })), ["two modules are named a"]);

	const files = { ...six, "graph.json": graphText([["a", "z"]]) };
	const unknown = one("arch-layers-8", files, { imports: sixListed, before: files });
	assert.deepEqual(why(unknown), ["graph.json has an edge of z, which no module is named"]);

	const input = { entries: [{ entry: "arch-layers-8", places, options: { "graph-binds-from": "six" } }], files: six };
	assert.deepEqual(why(pairsCheck(input)), ["the graph-binds-from option is no whole number"]);
});

test("a graph or records file that may have moved is not judged, and a base with no edges is a note", () => {
	const files = { ...six, "graph.json": graphText([["a", "b"]]), "changes.json": '{"changes":[]}' };
	const run = (before) => one("arch-layers-8", files, { imports: sixListed, before: { ...six, ...before } });
	assert.deepEqual(why(run({ "old.json": "{}" })), ["graph.json is not at the merge base"]);
	assert.deepEqual(why(run({ "graph.json": graphText([]), "old.json": "{}" })), ["changes.json is not at the merge base"]);
	assert.deepEqual(why(run({ "graph.json": '{"edges":1}' })), ["graph.json at the merge base holds no list `edges` of [from, to] pairs"]);

	const first = run({ "graph.json": '{"modules":[]}' });
	assert.deepEqual([first.findings, first.notJudged], [[], []]);
	assert.deepEqual(first.notes.map((n) => n.message), ["graph.json declares no edges at the merge base: nothing to compare with"]);
});
