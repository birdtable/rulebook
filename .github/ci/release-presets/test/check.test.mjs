import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../check.mjs";

const drafts = fileURLToPath(new URL(".", import.meta.url));
const tree = (dir) =>
	Object.fromEntries(
		readdirSync(dir, { recursive: true })
			.filter((p) => statSync(join(dir, p)).isFile())
			.map((p) => [p, readFileSync(join(dir, p), "utf8")]),
	);

for (const entry of ["preset-planted", "preset-bans-named"]) {
	test(`${entry} over no row is not judged`, () => {
		assert.equal(check({ entries: [{ entry }], files: {} }).notJudged.length, 1);
	});
}

for (const [rule, entry] of [
	["gates.plants.3", "preset-planted"],
	["gates.own-rules.1", "preset-bans-named"],
	["gates.plants.12", "own-scripts-gated"],
]) {
	for (const [side, red] of [["bad", true], ["good", false]]) {
		test(`${rule} ${side}`, () => {
			const got = check({ entries: [{ entry }], files: tree(join(drafts, rule, "pairs/1", side)) });
			assert.deepEqual(got.notJudged, []);
			assert.equal(got.findings.length > 0, red, JSON.stringify(got.findings));
		});
	}
}
