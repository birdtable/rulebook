// Every example pair is run as its row says: the bad side is red, the good side green, and both are judged.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check } from "../check.mjs";

const pairs = fileURLToPath(new URL("pairs", import.meta.url));
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const tree = (dir) =>
	Object.fromEntries(
		readdirSync(dir, { recursive: true })
			.filter((p) => statSync(join(dir, p)).isFile())
			.map((p) => [p, readFileSync(join(dir, p), "utf8")]),
	);

const rules = readdirSync(pairs);

test("there are pairs to run", () => {
	assert.ok(rules.length > 0);
});

for (const rule of rules) {
	const [row] = json(join(pairs, rule, "binding.json"));
	const places = existsSync(join(pairs, rule, "places.json")) ? json(join(pairs, rule, "places.json")) : undefined;
	for (const side of ["bad", "good"]) {
		test(`${rule} ${side}`, () => {
			const files = tree(join(pairs, rule, "pairs", String(row.pair), side));
			const got = check(asRunner({ entries: [{ entry: row.entry, options: row.options, places }], files }));
			assert.deepEqual(got.notJudged, []);
			assert.equal(got.findings.length > 0, side === "bad", JSON.stringify(got.findings));
		});
	}
}
