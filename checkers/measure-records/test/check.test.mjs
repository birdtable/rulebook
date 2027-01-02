// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";

const check = (input) => checkInput(asRunner(input));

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

const places = { registry: "registry.json", measures: "measures.json", packs: ["packs/web.json"], pilots: "pilots.json" };

test("each entry finds its bad example at its path and passes its good one", () => {
	assert.deepEqual(pairs.map((p) => p.entry), Object.keys(ENTRIES));
	for (const { entry, pair, path } of pairs) {
		const run = (side) => check({ entries: [{ entry, places }], files: read(join(here, "pairs", ...pair.split("/"), side)) });
		assert.deepEqual(run("good"), { findings: [], notJudged: [] });
		const { findings, notJudged } = run("bad");
		assert.deepEqual([notJudged, findings.map((f) => [f.entry, f.path, f.line > 0])], [[], [[entry, path, true]]]);
	}
});

const over = (entry, files, more) => check({ entries: [{ entry, places: { ...places, ...more } }], files });
const said = (out) => [out.findings.map((f) => f.message), out.notJudged.map((n) => n.reason)];
const text = (key, list) => JSON.stringify({ [key]: list });

test("every fault of a cost line and of a hits line is found", () => {
	const registry = text("rules", [{ id: "a.1", tier: "stop", shape: true }]);
	const lines = text("measures", [
		{ kind: "cost", check: "a.1", workload: " ", inputs: 0 },
		{ kind: "hits", check: "a.1", false_positive: 2, false_negative: 0 },
	]);
	const files = { "registry.json": registry, "measures.json": lines };
	assert.deepEqual([said(over("gates-command-9", files)), said(over("gates-plants-14", files))], [
		[["names no workload", "has no input count above zero", "has no seconds", "has no load"].map((f) => `the cost line of a.1 ${f}`), []],
		[["names no planted hit", "names no clean control", "has no false_positive rate from 0 to 1", "has a zero rate and names no known positive the search found"].map((f) => `the hits line of a.1 ${f}`), []],
	]);
});

test("a row with no line, a retired row and a registry with no row to judge", () => {
	const files = { "registry.json": text("rules", [{ id: "a.1", tier: "stop" }, { id: "a.2", tier: "stop", status: "retired" }]), "measures.json": text("measures", []) };
	assert.deepEqual([said(over("gates-command-9", files)), said(over("gates-plants-14", files))], [
		[[], ["measures.json holds no cost line for a.1"]],
		[[], ["registry.json holds no row with `shape: true`"]],
	]);
});

test("a pack with no list, an empty list and a list nobody signed are found", () => {
	const files = { "packs/web.json": '{"pack":"web"}', "packs/bad.json": "{}" };
	const two = { packs: ["packs/web.json", "packs/bad.json"] };
	const none = over("gates-registry-10", { ...files, "pilots.json": text("pilots", []) }, two);
	const empty = over("gates-registry-10", { ...files, "pilots.json": text("pilots", [{ pack: "web", checks: [] }]) });
	const unrun = over("gates-registry-10", { ...files, "pilots.json": text("pilots", [{ pack: "web", project: "p", checks: [{ check: "c" }, {}], signed_by: "A", signed_on: "2026-12-31" }]) });
	assert.deepEqual([said(none), said(empty), said(unrun)], [
		[["the pack web has no pilot list in pilots.json"], ["packs/bad.json names no pack"]],
		[["names no first project", "holds no check", "is signed by nobody", "has no day of signing as YYYY-MM-DD"].map((f) => `the pilot list of web ${f}`), []],
		[["has no result for c", "has no name for check 2"].map((f) => `the pilot list of web ${f}`), []],
	]);
});

test("an empty project and a file that is not there, is not JSON or holds no list are not judged", () => {
	const registry = text("rules", [{ id: "a.1", tier: "stop" }]);
	const why = (files, more) => said(over("gates-command-9", files, more));
	assert.deepEqual(
		[why({}), why({ "registry.json": "{" }), why({ "registry.json": registry, "measures.json": "{}" }), why({ "registry.json": registry }, { measures: undefined })],
		[
			[[], ["registry.json is not there"]],
			[[], ["registry.json is not JSON"]],
			[[], ["measures.json holds no list `measures` of records"]],
			[[], ["the place measures is not filled"]],
		],
	);
	for (const entry of Object.keys(ENTRIES)) {
		const got = over(entry, {});
		assert.deepEqual([got.findings, got.notJudged.length > 0], [[], true], entry);
	}
});
