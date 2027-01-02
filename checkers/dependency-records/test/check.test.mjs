// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing. Then what
// an entry must not pass in silence.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check, ENTRIES } from "../check.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));

function read(dir) {
	const files = {};
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

const run = (entry, places, files, options, made) => check(asRunner({ entries: [{ entry, places, options, made }], files }));

for (const { entry, pair, path, places, options, made, named } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	const side = (name) => {
		const built = made && { "build-list": { path: made, text: readFileSync(join(dir, `${name}.${made}`), "utf8") } };
		return run(entry, places, read(join(dir, name)), options, built);
	};
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(side("good"), { findings: [], notJudged: [] });
		const { findings, notJudged } = side("bad");
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === path), `found at ${findings.map((f) => f.path)}, not at ${path}`);
		// Where a bad side breaks several refusals, each is asked for by the name it is about.
		if (named) assert.deepEqual(findings.map((f) => f.message.split(" ")[0]).sort(), named);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
}

test("every entry has a pair", () => {
	assert.deepEqual(pairs.map((p) => p.entry).sort(), Object.keys(ENTRIES).sort());
});

const j = JSON.stringify;
const unjudged = (got, words) => assert.ok(got.notJudged.some((n) => n.reason.includes(words)), j(got));
const count = (got, n) => assert.equal(got.findings.length, n, j(got));

test("a skip with no advisory and a waiver that lacks a part are each found", () => {
	const places = { "age-waivers": "w.json" };
	const record = { security: [{ package: "a" }], waivers: [{ packages: ["b"], reason: "r", owner: "o", clear: "soon" }, {}] };
	count(run("supply-age-3", places, { "w.json": j(record) }), 3);
});

test("an exclude list in a form that is not read is not judged", () => {
	const files = { "w.json": j({ security: [], waivers: [] }), "pnpm-workspace.yaml": "other: {minimumReleaseAgeExclude: [a]}\n" };
	unjudged(run("supply-age-3", { "age-waivers": "w.json" }, files), "in a form this entry does not read");
	count(run("supply-age-3", { "age-waivers": "w.json" }, { ...files, "pnpm-workspace.yaml": "minimumReleaseAgeExclude: [a, 'b'] # two\n" }), 2);
});

test("a pilot with no removal path is found, and a version that is not read is said", () => {
	const places = { manifests: ["package.json"], "browser-manifests": [], "pilot-record": "p.json" };
	const files = (version) => ({ "package.json": j({ dependencies: { a: version } }), "p.json": j({ pilots: [{ name: "a" }] }) });
	count(run("supply-health-2", places, files("2.0.0-beta.1")), 1);
	count(run("supply-health-2", places, files("0.3.0")), 0);
	unjudged(run("supply-health-2", places, files("latest")), "not a version this entry reads");
});

test("supply-install-5 takes each form of a range by the majors it admits", () => {
	const lock = (range) => `lockfileVersion: '9.0'\npackages:\n  k@1.0.0:\n    peerDependencies:\n      p: '${range}'\nsnapshots:\n  k@1.0.0(p@6.1.0):\n    dependencies:\n      p: 6.1.0\n`;
	const got = (range) => run("supply-install-5", { "override-record": "o.json" }, { "pnpm-lock.yaml": lock(range), "o.json": j({ overrides: [] }) });
	for (const range of ["^6", "~6.0.0", "6.x", ">=5", "^5 || ^6.0.0", "4 - 6", ">=4.0.0 <7.0.0", "*"]) count(got(range), 0);
	for (const range of ["^5", ">= 4 < 6", "^7 || ^8", "<6.0.0", "5.x"]) count(got(range), 1);
	unjudged(got("workspace:^"), "does not compare");
	// An override whose selector holds a ">" of its own is still one for its peer.
	const over = (key) => {
		const files = { "pnpm-lock.yaml": `${lock("^5")}overrides:\n  '${key}': 6.1.0\n`, "o.json": j({ overrides: [{ package: "k", peer: "p", reason: "r" }] }) };
		return run("supply-install-5", { "override-record": "o.json" }, files);
	};
	for (const key of ["p@>=6", "k>p@>=6", "k@>=1>p"]) count(over(key), 0);
	count(over("other>p"), 1);
});

test("a Go module replaced by a folder is none, and one replaced by a version takes it", () => {
	const places = { manifests: ["go.mod"], "browser-manifests": [], "pilot-record": "p.json" };
	const got = (replace) => {
		const files = { "go.mod": `module example.com/app\n\nrequire example.com/lib v1.0.0\n\n${replace}\n`, "p.json": j({ pilots: [] }) };
		return run("supply-health-2", places, files);
	};
	count(got(""), 0);
	count(got("replace example.com/lib => example.com/fork v1.1.0-beta.1"), 1);
	for (const [name, replace, findings] of [
		["a folder, over a pre-release", "replace example.com/lib => ../lib", 0],
		["a folder for the required version", "replace example.com/lib v1.0.0 => ../lib", 0],
		["a folder for another version", "replace example.com/lib v0.9.0 => ../lib", 0],
	]) assert.equal(got(replace).findings.length, findings, name);
	const pre = (replace) => {
		const files = { "go.mod": `module example.com/app\n\nrequire example.com/lib v0.0.0-00010101000000-000000000000\n\n${replace}\n`, "p.json": j({ pilots: [] }) };
		return run("supply-health-2", places, files).findings.length;
	};
	assert.equal(pre("replace example.com/lib => ../lib"), 0);
	assert.equal(pre("replace example.com/lib v0.9.0 => ../lib"), 1, "a folder for another version takes nothing out");
	assert.equal(pre("replace (\n\texample.com/lib => example.com/fork v1.1.0\n\texample.com/lib v0.0.0-00010101000000-000000000000 => ../lib\n)"), 0, "the line that names the version comes first");
});

test("supply-intake-10 with no list of the build is not judged", () => {
	unjudged(run("supply-intake-10", { "test-only": "t.json" }, { "t.json": j({ test_only: [] }) }), "made no list");
});
