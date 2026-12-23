// The preset run by Vitest itself, from the copy the ESLint checker installs: a
// run with no test in it fails and one with a test passes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const modules = fileURLToPath(new URL("../../../checkers-held/eslint-plugin/node_modules", import.meta.url));
const preset = new URL("../shared.mjs", import.meta.url).href;

// run runs vitest once in a new project that holds files and the preset.
function run(files, over = {}) {
  const dir = mkdtempSync(join(tmpdir(), "vitest-preset-"));
  symlinkSync(modules, join(dir, "node_modules"));
  writeFileSync(
    join(dir, "vitest.config.mjs"),
    `import { mergeConfig } from "vitest/config";
import shared from ${JSON.stringify(preset)};
export default mergeConfig(shared, { test: ${JSON.stringify(over)} });
`,
  );
  for (const [file, text] of Object.entries(files)) {
    writeFileSync(join(dir, file), text);
  }
  const vitest = join(modules, "vitest", "vitest.mjs");
  const done = spawnSync(process.execPath, [vitest, "run", "--root", dir], { cwd: dir, encoding: "utf8" });
  rmSync(dir, { recursive: true, force: true });
  return { status: done.status, said: `${done.stdout}${done.stderr}` };
}

const passing = 'import { expect, test } from "vitest";\ntest("adds", () => expect(1 + 1).toBe(2));\n';

test("a run with a test passes", () => {
  const { status, said } = run({ "a.test.mjs": passing });
  assert.equal(status, 0, said);
});

test("a run that finds no test fails", () => {
  const { status, said } = run({});
  assert.equal(status, 1, said);
  assert.match(said, /No test files found/);
});

test("the same run passes once a project loosens the option, so the option is what fails it", () => {
  const { status, said } = run({}, { passWithNoTests: true });
  assert.equal(status, 0, said);
});

test("a test file with no test in it fails", () => {
  const { status, said } = run({ "a.test.mjs": 'import "vitest";\n' });
  assert.equal(status, 1, said);
});

test("a test that uses a global it did not import fails", () => {
  const { status, said } = run({ "a.test.mjs": 'test("adds", () => {});\n' });
  assert.equal(status, 1, said);
  assert.match(said, /test is not defined/);
});

test("the pair of tests.runners.13: the bad half fails on the global it did not import, the good half passes", () => {
  const side = (name) =>
    run({
      "basket.ts": "export const total = (prices: number[]) => prices.reduce((sum, price) => sum + price, 0);\n",
      "basket.test.ts": readFileSync(new URL(`../../../rulebook/pairs/tests.runners.13/1/${name}.ts`, import.meta.url), "utf8"),
    });
  const bad = side("bad");
  assert.equal(bad.status, 1, bad.said);
  assert.match(bad.said, /test is not defined/);
  const good = side("good");
  assert.equal(good.status, 0, good.said);
});

test("coverage is read with v8 and written as json-summary", async () => {
  const { coverage } = (await import(pathToFileURL(fileURLToPath(preset)).href)).default.test;
  assert.equal(coverage.provider, "v8");
  assert.ok(coverage.reporter.includes("json-summary"));
});
