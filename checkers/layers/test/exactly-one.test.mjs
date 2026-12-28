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
	assert.equal(out.notJudged.filter((n) => !n.reason.endsWith("matches nothing")).length, 1);
});

test("with no report the files are still placed, and the shortfall is not judged", () => {
	const out = one("arch-layers-3", { "src/loose.ts": "" });
	assert.deepEqual([out.findings.length, out.notJudged.filter((n) => !n.reason.endsWith("matches nothing")).length], [1, 1]);
});

test("a skipped option written as one word skips that folder only", () => {
	const placed = { layers: { core: ["src/core/**"] }, skipped: "generated" };
	const out = one("arch-layers-3", { "gen/a.ts": "" }, { imports: { "gen/a.ts": [] }, placed });
	assert.deepEqual(out.findings.map((f) => f.path), ["gen/a.ts"]);
});

test("a layer pattern that matches nothing is named", () => {
	const got = one("arch-layers-3", { "src/core/a.ts": "" }, { placed: { layers: { core: ["src/core/**", "src/gone/**"] } }, imports: { "src/core/a.ts": [] }, layers: ["core"] });
	assert.ok(got.notJudged.some((n) => n.reason === "the layers pattern src/gone/** matches nothing"), JSON.stringify(got));
});
