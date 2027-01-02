import assert from "node:assert/strict";
import { test } from "node:test";
import { pairsCheck, places } from "./run.mjs";

const files = { "package.json": '{"dependencies":{"mailer":"1"}}', "src/adapter/mail.ts": "" };

// What the entry says of the row of mailer, which was `old` at the merge base and is `now`.
function said(entry, old, now) {
	const table = (patterns) => ({ ...places, "library-adapters": { mailer: patterns } });
	const out = pairsCheck({
		entries: [{ entry, places: table(now), basePlaces: old === null ? null : table(old), made: { boundaries: { path: "b.json", text: JSON.stringify({ layers: ["core", "adapter"], files: { "src/adapter/mail.ts": ["mailer"] } }) } } }],
		files,
		before: files,
	});
	return out.notJudged.map((n) => n.reason).filter((r) => r.includes("at the merge base"));
}

for (const entry of ["arch-ports-6", "arch-ports-15"]) {
	test(`${entry}: a row that takes in more than at the merge base is said`, () => {
		assert.match(said(entry, ["src/adapter/**"], ["src/**"]).join(), /takes in src\/\*\*,/);
		assert.match(said(entry, ["src/adapter/**"], ["src/adapter/**", "src/core/**"]).join(), /takes in src\/core\/\*\*,/);
		assert.match(said(entry, ["src/adapter/**"], ["src/adapter2/**"]).join(), /adapter2/);
		assert.equal(said(entry, null, ["src/adapter/**"]).length > 0, true);
	});

	test(`${entry}: the same row, or one that takes in less, is not`, () => {
		assert.deepEqual(said(entry, ["src/adapter/**"], ["src/adapter/**"]), []);
		assert.deepEqual(said(entry, ["src/adapter/**"], ["src/adapter/mail/**"]), []);
		assert.deepEqual(said(entry, ["src/**"], ["src/adapter/**"]), []);
	});
}
