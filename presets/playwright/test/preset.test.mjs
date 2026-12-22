// Runs planted journeys with the preset, in the pinned browsers. Each page is
// set in the journey itself: nothing is served or fetched.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { added } from "../shrinks.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const root = mkdtempSync(join(tmpdir(), "playwright-preset-"));
symlinkSync(here("../node_modules"), join(root, "node_modules"));

function run(body, args = ["--project=chromium-1440-light"]) {
  const at = mkdtempSync(join(root, "repository-"));
  mkdirSync(join(at, "journeys"));
  writeFileSync(
    join(at, "playwright.config.mjs"),
    `import { journeys } from ${JSON.stringify(here("../shared.mjs"))};\nexport default journeys();\n`,
  );
  writeFileSync(
    join(at, "journeys/a.spec.mjs"),
    `import { expect, expectAccessible, test } from ${JSON.stringify(here("../journey.mjs"))};\n` +
      'const page_ = (body, head = "") => `<!doctype html><html lang="en"><head><title>A page</title><style>body { background: #fff; color: #000 }</style>${head}</head><body><main><h1>A page</h1>${body}</main></body></html>`;\n' +
      body,
  );
  const out = spawnSync(process.execPath, [here("../node_modules/@playwright/test/cli.js"), "test", ...args], {
    cwd: at,
    encoding: "utf8",
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  return { status: out.status, said: out.stdout + out.stderr };
}

const journey = (html, then = "") =>
  `test("a journey", async ({ page }) => {\n  await page.setContent(${html});\n  ${then}\n  await page.waitForTimeout(100);\n});\n`;
const script = (code) => journey(`page_(${JSON.stringify(`<script>${code}</script>`)})`);

test("a clean journey passes in both engines, at both sizes, in both themes", () => {
  const out = run(journey('page_("<p>Text.</p>")', "await expectAccessible(page);"), []);
  assert.equal(out.status, 0, out.said);
  assert.match(out.said, /8 passed/);
});

const plants = {
  "a console error": [script('console.error("planted")'), /console error: planted/],
  "a console warning": [script('console.warn("planted")'), /console warning: planted/],
  "an uncaught error": [script('throw new Error("planted")'), /uncaught: planted/],
  "an unhandled rejection": [script('Promise.reject(new Error("planted"))'), /planted/],
  "a blocked script": [
    journey('page_("<script>1</script>", `<meta http-equiv="Content-Security-Policy" content="script-src \'none\'">`)'),
    /Content Security Policy/,
  ],
  "an image with no text": [
    journey('page_(\'<img src="data:,">\')', "await expectAccessible(page);"),
    /image-alt img/,
  ],
  "a focused test": [journey('page_("")').replace("test(", "test.only("), /test\.only/],
  "a skipped test": [`${journey('page_("")')}test.skip("later", () => {});\n`, /skipped: .*later/],
};

for (const [name, [body, finding]] of Object.entries(plants)) {
  test(name, () => {
    const out = run(body);
    assert.notEqual(out.status, 0, out.said);
    assert.match(out.said, finding);
  });
}

test("a secret-shaped value on the console fails and is not written out again", () => {
  // Put together here, so this file holds no value of the shape.
  const value = `AKIA${"A".repeat(16)}`;
  const out = run(script(`console.log("AKIA" + "A".repeat(16))`));
  assert.notEqual(out.status, 0, out.said);
  assert.match(out.said, /console: a secret-shaped value/);
  assert.equal(out.said.includes(value), false);
});

test("an allowed text and a known finding pass, and neither list grows", () => {
  const body = 'test.use({ allowedConsole: ["planted"] });\n' +
    journey('page_(\'<img src="data:,"><script>console.error("planted")</script>\')', 'await expectAccessible(page, ["image-alt img"]);');
  const out = run(body);
  assert.equal(out.status, 0, out.said);
  assert.deepEqual(added(["a", "b"], ["b"]), []);
  assert.deepEqual(added(["a"], ["a", "c"]), ["c"]);
});
