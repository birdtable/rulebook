import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../check.mjs";
import { layerReport } from "../report.mjs";

const rule = (more) => ({ name: "core", severity: "error", from: { path: "^src/core/" }, to: { path: "^src/adapter/" }, ...more });
const cruise = (modules, forbidden = [rule()], options = { tsPreCompilationDeps: true }) => ({
	folder: "",
	projectRules: true,
	text: JSON.stringify({ modules, summary: { optionsUsed: options, ruleSetUsed: { forbidden } } }),
});
const tracked = ["src/core/a.ts", "src/adapter/b.ts"];
const made = { commit: "a".repeat(40), clean: true, versions: { go: "1.27.4", "dependency-cruiser": "18.9.0" } };
const layers = { core: "src/core/**", adapter: "src/adapter/**" };
const dep = (module, resolved, more) => ({ module, resolved, coreModule: false, couldNotResolve: false, ...more });

test("imports are tracked paths and package names", () => {
	const modules = [
		{ source: "src/core/a.ts", dependencies: [dep("../adapter/b", "src/adapter/b.ts"), dep("@x/y/z", "node_modules/@x/y/z.js")] },
		{ source: "src/adapter/b.ts", dependencies: [dep("./gone", "./gone", { couldNotResolve: true })] },
		{ source: "node_modules/@x/y/z.js", dependencies: [] },
	];
	assert.deepEqual(layerReport({ ...made, tracked, root: "/w", layers, cruises: [cruise(modules)] }), {
		...made,
		layers: ["core"],
		files: { "src/core/a.ts": ["@x/y", "src/adapter/b.ts"] },
	});
});

test("a rule that forbids nothing holds no layer", () => {
	for (const more of [{ severity: "warn" }, { to: {} }, { from: {} }, { from: { path: "^src/core/", pathNot: "a" } }]) {
		assert.deepEqual(layerReport({ ...made, tracked, root: "/w", layers, cruises: [cruise([], [rule(more)])] }).layers, []);
	}
});

test("a Go file takes its package's imports, and with no rules read no layer is named", () => {
	const one = (ImportPath, Dir, GoFiles, Imports) => JSON.stringify({ ImportPath, Dir, GoFiles, Imports }, null, "\t");
	const golists = [[one("m/core", "/w/core", ["a.go"], ["fmt", "m/db"]), one("m/db", "/w/db", ["d.go"], [])].join("\n")];
	assert.deepEqual(layerReport({ ...made, tracked: ["core/a.go", "db/d.go"], root: "/w", layers: { core: "core/**" }, golists }), {
		...made,
		files: { "core/a.go": ["db/d.go", "fmt"], "db/d.go": [] },
	});
});

test("a tree that was not clean gives no report", () => {
	assert.throws(() => layerReport({ ...made, clean: false, tracked, root: "/w" }), /clean tree/);
});

test("an import of an untracked file is kept", () => {
	const modules = [{ source: "src/core/a.ts", dependencies: [dep("../gen/client", "src/gen/client.ts")] }];
	assert.deepEqual(layerReport({ ...made, tracked, root: "/w", cruises: [cruise(modules)] }).files, { "src/core/a.ts": ["src/gen/client.ts"] });
});

test("a Go package with no tracked file is named by its folder, and two lists of one add up", () => {
	const one = (ImportPath, Dir, GoFiles, Imports) => JSON.stringify({ ImportPath, Dir, GoFiles, Imports }, null, "\t");
	const golists = [one("m/core", "/w/core", ["a.go"], ["m/gen", "m/db"]) + "\n" + one("m/gen", "/w/gen", ["g.go"], []) + "\n" + one("m/db", "/w/db", ["d.go"], []), one("m/db", "/w/db", [], [])];
	const out = layerReport({ ...made, tracked: ["core/a.go", "db/d.go"], root: "/w", golists });
	assert.deepEqual(out.files["core/a.go"], ["db/d.go", "gen"]);
});

test("a cruise that leaves imports out is refused", () => {
	for (const options of [{}, { tsPreCompilationDeps: true, exclude: { path: "gen" } }, { tsPreCompilationDeps: true, cache: { folder: "c" } }, { tsPreCompilationDeps: true, cache: {} }]) {
		assert.throws(() => layerReport({ ...made, tracked, root: "/w", cruises: [cruise([], [], options)] }), /dependency-cruiser ran/);
	}
});

test("another form is refused", () => {
	assert.throws(() => layerReport({ ...made, tracked, root: "/w", cruises: [{ folder: "", text: "{}" }] }), /not in the form/);
});

test("a cruise without the project's rules is named, and a layer it holds a file of is not judged", () => {
	const unmarked = { ...cruise([]), folder: "web", projectRules: false };
	const report = layerReport({ ...made, tracked, root: "/w", layers, cruises: [cruise([]), unmarked] });
	assert.deepEqual(report.unread, ["web"]);
	const out = check({
		entries: [{ entry: "arch-layers-2", places: { layers: { core: "src/core/**", web: "web/**" } }, made: { boundaries: { path: "b.json", text: JSON.stringify(report) } } }],
		files: { "src/core/a.ts": "", "web/a.ts": "" },
	});
	assert.deepEqual(out.findings, []);
	assert.match(out.notJudged[0].reason, /web\/a\.ts was cruised without/);
});
