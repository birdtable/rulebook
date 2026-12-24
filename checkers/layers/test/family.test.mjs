import assert from "node:assert/strict";
import { test } from "node:test";
import { one } from "./run.mjs";

const files = { "src/core/a.ts": null, "src/core/money/b.ts": null };
const found = (layers) => one("arch-layers-14", files, { placed: { layers } }).findings.length;

test("a folder and everything below it passes, in both spellings", () => {
	assert.equal(found({ core: ["src/core/**"], adapter: ["internal/adapter/..."] }), 0);
});

test("any other wildcard is a finding", () => {
	assert.equal(found({ core: ["src/*/core/**"] }), 1);
	assert.equal(found({ core: ["src/core/*.ts"] }), 1);
});

test("a package a pattern of any row covers is a finding, listed once", () => {
	assert.equal(found({ core: ["src/core/**"], adapter: ["src/core/money"] }), 1);
	assert.equal(found({ core: ["src/core/**", "src/core/**"] }), 1);
});

test("two rows whose patterns overlap are left to the check of one layer", () => {
	assert.equal(found({ core: ["src/core/**"], adapter: ["src/core/money/**"] }), 0);
});
