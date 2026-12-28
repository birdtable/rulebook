// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing, and with no
// merge base the bad side does not pass.
import { required } from "../shared.mjs";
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

for (const { entry, pair, path, places, options } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	const run = (side, withBase = true) => {
		const files = read(join(dir, side, "after"));
		const before = withBase ? read(join(dir, side, "before")) : undefined;
		return check(asRunner({ entries: [{ entry, places, options }], files, before }));
	};
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(run("good"), { findings: [], notJudged: [] });
		const { findings, notJudged } = run("bad");
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === path), `found at ${findings.map((f) => f.path)}, not at ${path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
	test(`${entry} with no merge base is not judged`, () => {
		assert.deepEqual(run("good", false).notJudged.map((n) => n.entry), [entry]);
	});
}

const one = (entry, places, before, files) => check(asRunner({ entries: [{ entry, places }], files, before }));

test("an edit of the record of no document is not a document", () => {
	const places = { "behaviour-records": ["commands.json"], documents: ["docs/**"], "no-docs": "docs/no-docs.json" };
	const record = (rows) => JSON.stringify({ none: rows });
	const got = one("docs-samples-3", places, { "commands.json": "1", "docs/no-docs.json": record([]) }, { "commands.json": "2", "docs/no-docs.json": record([{ path: "other", why: "" }]) });
	assert.equal(got.findings.length, 1);
});

test("a place that takes nothing is not judged", () => {
	const got = one("web-delivery-5", { surfaces: ["pages/**"], "surface-signatures": "s.json" }, { "a.ts": "" }, { "a.ts": "" });
	assert.equal(got.notJudged.length, 1);
});

test("a counter with no hyphen is refused", () => {
	// The made-up ids are put together from two parts, so that no line holds a whole one.
	for (const id of ["D" + "2", "ADR_" + "3", "12"]) {
		const got = one("arch-decisions-5", { "id-files": ["d.md"] }, { "d.md": "" }, { "d.md": `## ${id}\n` });
		assert.equal(got.findings.length, 1, id);
	}
	const sections = one("arch-decisions-5", { "id-files": ["d.md"] }, { "d.md": "## a-slug\n" }, { "d.md": "## a-slug\n### 1.1\n### 1.2\n### D" + "2.1\n" });
	assert.deepEqual(sections.findings, []);
});

test("every entry has a pair", () => {
	assert.deepEqual(pairs.map((p) => p.entry).sort(), Object.keys(ENTRIES).sort());
});

test("a require block with a comment, a replacing module and an alias are all read", () => {
	const x = { json: (path, files) => JSON.parse(files[path]) };
	const mod = "require ( // direct\n\ta.test/one v1.0.0\n)\nreplace a.test/one => b.test/two v1.0.0\nreplace a.test/three => ./three\n";
	assert.deepEqual(required(x, "go.mod", { "go.mod": mod }), ["a.test/one", "b.test/two"]);
	assert.deepEqual(required(x, "package.json", { "package.json": '{"dependencies":{"x":"npm:@o/other@1.0.0"}}' }), ["@o/other"]);
});
