import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../check.mjs";

const run = (files, parsers = ["internal/p"]) => check({ entries: [{ entry: "tests-generated-1", places: { parsers } }], files });

const target = "package p\n\nfunc FuzzRead(f *testing.F) {\n\tf.Add(\"a\")\n}\n";
const good = { "internal/p/p.go": "package p\n", "internal/p/p_test.go": target, "internal/p/testdata/fuzz/FuzzRead/seed": "go test fuzz v1\n" };

test("a target with a seed checked in passes", () => {
	assert.deepEqual(run(good), { findings: [], notJudged: [] });
});

test("seeds given only by f.Add are found at the target", () => {
	const got = run({ "internal/p/p.go": "", "internal/p/p_test.go": target, "internal/p/testdata/fuzz/FuzzOther/seed": "" });
	assert.equal(got.findings.length, 1);
	assert.equal(got.findings[0].line, 3);
	assert.match(got.findings[0].message, /f\.Add does not count/);
});

test("a commented target, one outside a test file, or one in a folder below is none", () => {
	for (const files of [
		{ "internal/p/p.go": "", "internal/p/p_test.go": `// ${target.split("\n")[2]}\n` },
		{ "internal/p/p.go": target },
		{ "internal/p/p.go": "", "internal/p/sub/p_test.go": target },
		{ "internal/p/p.go": "", "internal/p/p_test.go": "func Fuzzy(f *testing.F) {}\n" },
	]) {
		const got = run({ ...files, "internal/p/testdata/fuzz/FuzzRead/seed": "" });
		assert.match(got.findings[0].message, /no fuzz target/);
	}
});

test("the module's root can be listed", () => {
	const files = { "p.go": "", "p_test.go": target, "testdata/fuzz/FuzzRead/seed": "" };
	assert.deepEqual(run(files, ["."]), { findings: [], notJudged: [] });
});

test("no list, and a listed package that is not there, are not judged", () => {
	for (const got of [run(good, []), run({}), check({ entries: [{ entry: "tests-generated-1" }], files: good })]) {
		assert.equal(got.findings.length, 0);
		assert.equal(got.notJudged.length, 1);
	}
});
