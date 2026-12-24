import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { before, test } from "node:test";

import { build } from "astro";
import { ESLint } from "eslint";

import config from "../eslint.config.js";

const tests = fileURLToPath(new URL("./", import.meta.url));
const site = fileURLToPath(new URL("./site/", import.meta.url));
const dist = new URL("./site/dist/", import.meta.url);
const page = (path) => readFile(new URL(path, dist), "utf8");
const lint = (cwd, files) =>
  new ESLint({ cwd, overrideConfigFile: true, overrideConfig: config }).lintFiles(files);

before(async () => {
  await build({ root: site, logLevel: "error" });
});

test("each page is a folder with its index.html", async () => {
  assert.match(await page("index.html"), /<h1>Home<\/h1>/);
  assert.match(await page("about/index.html"), /<h1>About<\/h1>/);
});

test("styles and small assets are files under assets/, never inline", async () => {
  const html = await page("index.html");
  const files = await readdir(new URL("assets/", dist));
  assert.ok(files.some((f) => f.endsWith(".css")), `no stylesheet in ${files}`);
  assert.ok(files.some((f) => f.endsWith(".svg")), `no image in ${files}`);
  assert.match(html, /<link rel="stylesheet" href="\/assets\/[^"]+\.css"/);
  assert.match(html, /<img src="\/assets\/[^"]+\.svg"/);
  assert.doesNotMatch(html, /<style|<script|data:image/);
});

test("the script policy is generated and allows no inline script", async () => {
  const policy = /http-equiv="content-security-policy" content="([^"]*)"/i.exec(await page("index.html"));
  assert.ok(policy, "no policy meta element");
  const scripts = policy[1].split(";").find((d) => d.trim().startsWith("script-src"));
  assert.ok(scripts, `no script-src in ${policy[1]}`);
  assert.doesNotMatch(scripts, /unsafe-inline/);
});

for (const [fault, message] of [
  ["inline.astro", /is:inline/],
  ["island.astro", /client island/],
]) {
  test(`the template lint fails on the planted ${fault}`, async () => {
    const [result] = await lint(tests, [`faults/${fault}`]);
    assert.equal(result.messages.length, 1, JSON.stringify(result.messages));
    assert.match(result.messages[0].message, message);
  });
}

test("the template lint passes on the site's own pages", async () => {
  const results = await lint(site, ["src/**/*.astro"]);
  assert.equal(results.length, 2);
  assert.deepEqual(results.flatMap((r) => r.messages), []);
});
