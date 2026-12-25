// Every checker's test file has its line in .github/ci/checkers-node.sh: a file no line runs proves nothing.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const script = readFileSync(new URL("../.github/ci/checkers-node.sh", import.meta.url), "utf8");

// A line names a file from the repository's root, or from a checker's folder the script has stepped into.
const run = new Set([...script.matchAll(/^(?:\S+=\S+ )*node --test (?:checkers|\.\.)\/(\S+)$/gm)].map((line) => line[1]));

test("every checker's test file has its line in checkers-node.sh", () => {
	const files = globSync("**/*.test.mjs", { cwd: root, exclude: ["**/node_modules/**", "**/testdata/**"] })
		.map((file) => file.replaceAll("\\", "/"))
		.sort();
	assert.ok(files.includes("listed.test.mjs"), "the search found no test file of this folder");
	assert.deepEqual(files.filter((file) => !run.has(file)), []);
});
