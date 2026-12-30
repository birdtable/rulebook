// Runs the entry over its pair, then over the names and files it must tell apart.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, ENTRIES } from "../check.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));
const judge = (files) => check({ entries: [{ entry: "public-env-names" }], files });
const at = (files) => {
	const { findings, notJudged } = judge(files);
	assert.deepEqual(notJudged, []);
	return findings.map((f) => `${f.path}:${f.line}`);
};

for (const { entry, pair, path } of pairs) {
	const read = (side) => ({ [path]: readFileSync(join(here, "pairs", ...pair.split("/"), side, path), "utf8") });
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(at(read("bad")), [`${path}:2`]);
		assert.deepEqual(at(read("good")), []);
	});
}

test("every entry has a pair", () => {
	assert.deepEqual(Object.keys(ENTRIES), pairs.map((p) => p.entry));
});

test("a secret-shaped name that reaches the bundle is red, with a value or without", () => {
	for (const key of ["VITE_API_SECRET", "NEXT_PUBLIC_DB_PASSWORD", "PUBLIC_AUTH_TOKEN", "REACT_APP_API_KEY", "EXPO_PUBLIC_PRIVATE_KEY", "NUXT_PUBLIC_CLIENT_CREDENTIALS", "GATSBY_AWS_ACCESS_KEY_ID", "VUE_APP_APIKEY"]) {
		assert.deepEqual(at({ "web/.env.production": `# c\nexport ${key}=\n` }), ["web/.env.production:2"], key);
	}
});

test("a public file is judged whatever the prefix; a server's file only by its public names", () => {
	assert.deepEqual(at({ ".env.public": "SESSION_SECRET=x\n", "app.public.env": "DB_PASSWORD: x\n" }), [".env.public:1", "app.public.env:1"]);
	assert.deepEqual(at({ ".env": "SESSION_SECRET=x\nVITE_API_URL=/api\n" }), []);
});

test("names that are public by design, and files that are no environment file, are green", () => {
	assert.deepEqual(at({ ".env": "VITE_STRIPE_PUBLISHABLE_KEY=x\nVITE_VAPID_PUBLIC_KEY=x\nVITE_TOKENIZER=x\n# VITE_API_SECRET=x\n" }), []);
	assert.deepEqual(at({ "env.ts": "VITE_API_SECRET=1\n", "docs/environment.md": "VITE_API_SECRET=1\n" }), []);
});

test("a file with no text beside an environment file costs no finding", () => {
	assert.deepEqual(at({ "logo.png": null, ".env": "VITE_API_SECRET=1\n" }), [".env:1"]);
});

test("no file at all is no pass", () => {
	assert.equal(judge({}).notJudged.length, 1);
});

test("an entry it does not know is not judged", () => {
	assert.deepEqual(check({ entries: [{ entry: "nope" }], files: {} }).notJudged.map((n) => n.entry), ["nope"]);
});
