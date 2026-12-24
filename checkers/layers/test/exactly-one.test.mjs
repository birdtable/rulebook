import assert from "node:assert/strict";
import { test } from "node:test";
import { one } from "./run.mjs";

test("a source file without text is still placed", () => {
	const out = one("arch-layers-3", { "src/loose.ts": null }, { imports: { "src/loose.ts": [] } });
	assert.deepEqual(out.findings.map((f) => f.path), ["src/loose.ts"]);
});

test("a report short of a file is not judged, and the file's layer still is", () => {
	const out = one("arch-layers-3", { "src/loose.ts": "" }, { imports: {} });
	assert.equal(out.findings.length, 1);
	assert.equal(out.notJudged.length, 1);
});

test("with no report the files are still placed, and the shortfall is not judged", () => {
	const out = one("arch-layers-3", { "src/loose.ts": "" });
	assert.deepEqual([out.findings.length, out.notJudged.length], [1, 1]);
});
