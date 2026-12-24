// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { pairsCheck, places } from "./run.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));

function read(dir) {
	const files = {};
	if (!existsSync(dir)) return files;
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// A pair with before/ and after/ is a change against its base. boundaries.json is what the job made, and
// places.json is what this side says where its files lie, over the folder's own.
function run(entry, dir) {
	const before = existsSync(join(dir, "before")) ? read(join(dir, "before")) : undefined;
	const all = existsSync(join(dir, "after")) ? read(join(dir, "after")) : read(dir);
	const { "boundaries.json": text, "places.json": own, ...files } = all;
	const made = text === undefined ? {} : { boundaries: { path: "boundaries.json", text } };
	return pairsCheck({ entries: [{ entry, places: { ...places, ...JSON.parse(own ?? "{}") }, made }], files, before });
}

for (const { entry, pair, path } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(run(entry, join(dir, "good")), { findings: [], notJudged: [] });
		const bad = run(entry, join(dir, "bad"));
		assert.deepEqual(bad.notJudged, []);
		assert.ok(bad.findings.some((f) => f.path === path && f.entry === entry), JSON.stringify(bad.findings));
	});
}
