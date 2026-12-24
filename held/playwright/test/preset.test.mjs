// Runs planted journeys with the preset, in the pinned browsers. Each page is
// set in the journey itself: nothing is served or fetched.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { added, entries } from "../shrinks.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const root = mkdtempSync(join(tmpdir(), "playwright-preset-"));
symlinkSync(here("../node_modules"), join(root, "node_modules"));

function run(body, args = ["--project=chromium-1440-light"], lists = {}) {
  const at = mkdtempSync(join(root, "repository-"));
  mkdirSync(join(at, "journeys"));
  for (const [file, list] of [["allowed-console.json", lists.console], ["known-accessibility.json", lists.known]]) {
    writeFileSync(join(at, file), JSON.stringify(list ?? []));
  }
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
  "a test expected to fail": [`test.fail("broken", () => expect(1).toBe(2));\n`, /expected to fail: .*broken/],
  "retries set in a file": [`test.describe.configure({ retries: 2 });\n${journey('page_("")')}`, /may be retried: /],
  "a journey without the guard": [
    `import { test as plain } from "@playwright/test";\nplain("unguarded", () => {});\n`,
    /no console guard: .*unguarded/,
  ],
  "a list given in the journey": [
    `test.use({ allowedConsole: ["planted"] });\n${script('console.error("planted")')}`,
    /console error: planted/,
  ],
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
  const body = journey('page_(\'<img src="data:,"><script>console.error("planted")</script>\')', "await expectAccessible(page);");
  const out = run(body, undefined, { console: ["planted"], known: ["image-alt img"] });
  assert.equal(out.status, 0, out.said);
  assert.deepEqual(added(["a", "b"], ["b"]), []);
  assert.deepEqual(added(["a"], ["a", "c"]), ["c"]);
  assert.throws(() => entries('[""]', "a list"), /none empty/);
});

test("a list that moved folders is still held", () => {
  const at = mkdtempSync(join(root, "moved-"));
  const git = (...args) => {
    const identity = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
    const out = spawnSync("git", [...identity, ...args], { cwd: at, encoding: "utf8" });
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.trim();
  };
  const put = (folder, list) => {
    mkdirSync(join(at, folder), { recursive: true });
    for (const file of ["allowed-console.json", "known-accessibility.json"]) {
      writeFileSync(join(at, folder, file), JSON.stringify(list));
    }
  };
  git("init", "-q");
  put("web", ["old"]);
  git("add", "web");
  git("commit", "-q", "-m", "base");
  const base = git("rev-parse", "HEAD");
  put("sibling", ["new"]);
  const beside = spawnSync(process.execPath, [here("../shrinks.mjs"), base], { cwd: join(at, "sibling"), encoding: "utf8" });
  assert.equal(beside.status, 0, beside.stderr);
  renameSync(join(at, "web"), join(at, "gone"));
  put("app", ["old", "new"]);
  const ratchet = (...args) =>
    spawnSync(process.execPath, [here("../shrinks.mjs"), base, ...args], { cwd: join(at, "app"), encoding: "utf8" });
  assert.equal(ratchet().status, 2, ratchet().stdout);
  const out = ratchet("web/allowed-console.json", "web/known-accessibility.json");
  assert.equal(out.status, 1, out.stderr);
  assert.match(out.stdout, /added: new/);
});
