import assert from "node:assert/strict";
import { test } from "node:test";
import { one } from "./run.mjs";

const files = { "src/core/a.ts": null, "src/adapter/b.ts": null };

test("a layer the report does not name is a finding on its file", () => {
	const out = one("arch-layers-2", files, { imports: {}, layers: ["core"] });
	assert.deepEqual(out.findings.map((f) => f.path), ["src/adapter/b.ts"]);
});

test("with no report it is not judged", () => {
	assert.equal(one("arch-layers-2", files).notJudged.length, 1);
});
