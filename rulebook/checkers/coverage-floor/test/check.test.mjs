import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, raised } from "../check.mjs";

const command = fileURLToPath(new URL("../check.mjs", import.meta.url));
const floors = (entries) => new Map(Object.entries(entries));
const held = {
  covered: floors({ "src/price.ts": 80 }),
  floors: floors({ "src/price.ts": 80 }),
  base: floors({ "src/price.ts": 80 }),
  changed: ["src/price.ts"],
  exists: () => true,
};

test("a file at its floor passes", () => {
  assert.deepEqual(check(held), []);
});

test("a changed file below its floor fails", () => {
  const found = check({ ...held, covered: floors({ "src/price.ts": 79.9 }) });
  assert.deepEqual(found, ["src/price.ts: 79.9% of lines covered, under its floor of 80"]);
});

test("an unchanged file below its floor is left alone", () => {
  assert.deepEqual(check({ ...held, covered: floors({ "src/price.ts": 1 }), changed: [] }), []);
});

test("a changed file the report does not hold fails", () => {
  assert.equal(check({ ...held, covered: floors({}) }).length, 1);
});

test("a lowered floor fails", () => {
  const found = check({ ...held, floors: floors({ "src/price.ts": 70 }) });
  assert.deepEqual(found, ["src/price.ts: its floor went from 80 down to 70, and a floor only rises"]);
});

test("a removed floor fails while the file is there, and passes once it is gone", () => {
  const removed = { ...held, floors: floors({}) };
  assert.equal(check(removed).length, 1);
  assert.deepEqual(check({ ...removed, exists: () => false }), []);
});

test("raising writes higher figures and lowers none", () => {
  const next = raised(floors({ "src/a.ts": 50, "src/b.ts": 90 }), floors({ "src/a.ts": 60, "src/b.ts": 10, "src/c.ts": 0 }));
  assert.deepEqual(next, { "src/a.ts": 60, "src/b.ts": 90, "src/c.ts": 0 });
});

test("the rule's example pair: the lowered floor file is red, the kept one green", () => {
  const pair = (side) =>
    floors(JSON.parse(readFileSync(new URL(`../../../../pairs-src/tests.measures.13/1/${side}.json`, import.meta.url), "utf8")));
  assert.equal(check({ ...held, floors: pair("bad") }).length, 1);
  assert.deepEqual(check({ ...held, floors: pair("good") }), []);
});

// project writes a planted project and answers the command's exit and output.
function project(pct, through = command) {
  const root = mkdtempSync(join(tmpdir(), "floor-"));
  mkdirSync(join(root, "src"));
  const write = (name, text) => writeFileSync(join(root, name), text);
  write("src/price.ts", "export const price = 1;\n");
  write("summary.json", JSON.stringify({ total: {}, [join(root, "src/price.ts")]: { lines: { pct } } }));
  write("floor.json", JSON.stringify({ "src/price.ts": 80 }));
  write("changed.txt", "src/price.ts\n");
  const args = ["--summary", "summary.json", "--floors", "floor.json", "--base", "floor.json", "--changed", "changed.txt"];
  return { root, ...spawnSync(process.execPath, [through, ...args], { cwd: root, encoding: "utf8" }) };
}

test("the command exits 1 on a planted file below its floor, and 0 at it", () => {
  assert.equal(project(40).status, 1);
  assert.equal(project(80).status, 0);
});

test("the command checks when started through a symlinked folder", () => {
  const link = join(mkdtempSync(join(tmpdir(), "floor-link-")), "checker");
  symlinkSync(fileURLToPath(new URL("..", import.meta.url)), link);
  assert.equal(project(40, join(link, "check.mjs")).status, 1);
});

test("the command exits 2 when an input cannot be read", () => {
  const { root } = project(80);
  const got = spawnSync(process.execPath, [command, "--summary", "none.json"], { cwd: root, encoding: "utf8" });
  assert.equal(got.status, 2);
});
