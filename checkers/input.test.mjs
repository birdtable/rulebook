// The reader of the runner's input, which every folder of a check(input) checker holds.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blobs, leadsToFile, NotJudged, openInput, scanned } from "./design-values/input.mjs";

const files = { "a.css": "x", "logo.png": null, "big.css": null, "to-a.css": null, "to-a.txt": null, "out": null, "lib": null };
const links = { "to-a.css": "a.css", "to-a.txt": "a.css", out: "../secret" };
const submodules = ["lib"];

test("a path with no text is refused however it is read", () => {
	const got = openInput({ files, base: { files: { "a.css": null } } });
	assert.equal(got.files["a.css"], "x");
	assert.equal(got.files["gone"], undefined);
	assert.ok(Object.keys(got.files).includes("big.css"));
	assert.throws(() => got.files["big.css"], NotJudged);
	assert.throws(() => Object.values(got.files), NotJudged);
	assert.throws(() => got.before["a.css"], NotJudged);
});

test("with no base there is nothing before", () => {
	assert.equal(openInput({ files }).before, undefined);
	assert.equal(openInput({ files }).base, undefined);
});

test("a digest is the runner's and is never made from the text", () => {
	assert.throws(() => openInput({ files }).digest("a.css"), NotJudged);
	assert.equal(openInput({ files, sha256: { "a.css": "d" } }).digest("a.css"), "d");
});

test("a scan passes over a binary file, a submodule and a link to a tracked file of the same ending", () => {
	const got = openInput({ files, links, submodules });
	assert.deepEqual(scanned(got), ["a.css", "big.css", "to-a.txt", "out"]);
	assert.ok(!blobs(got).includes("lib"));
	assert.equal(leadsToFile(got, "to-a.css"), true);
	assert.equal(leadsToFile(got, "out"), false);
});
