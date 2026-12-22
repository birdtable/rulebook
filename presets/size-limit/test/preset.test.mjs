// Plants one fault at a time on a small built folder, and runs the pinned
// size-limit and the ratchet on it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../shrinks.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const preset = JSON.parse(readFileSync(here("../.size-limit.json"), "utf8"));

function measured(budget) {
  const at = mkdtempSync(join(tmpdir(), "size-limit-preset-"));
  mkdirSync(join(at, "dist"));
  writeFileSync(join(at, "dist/app.js"), "export const a = 1;\n".repeat(50));
  writeFileSync(join(at, "package.json"), '{"devDependencies": {"size-limit": "14.3.0", "@size-limit/file": "14.3.0"}}');
  writeFileSync(join(at, ".size-limit.json"), JSON.stringify(budget));
  symlinkSync(here("../node_modules"), join(at, "node_modules"));
  const out = spawnSync(process.execPath, [here("../node_modules/size-limit/bin.js")], { cwd: at, encoding: "utf8" });
  return { status: out.status, said: out.stdout + out.stderr };
}

const script = { name: "script", path: "dist/**/*.js", limit: "1 kB" };

test("a build inside its budget passes", () => {
  const out = measured([script]);
  assert.equal(out.status, 0, out.said);
});

test("a file over its budget fails", () => {
  const out = measured([{ ...script, limit: "10 B" }]);
  assert.equal(out.status, 1, out.said);
});

test("a budget that matches no file fails", () => {
  const out = measured([script, { name: "font", path: "dist/**/*.woff2", limit: "1 kB" }]);
  assert.equal(out.status, 1, out.said);
});

test("the preset's budget may shrink", () => {
  assert.deepEqual(check(preset, preset), []);
  assert.deepEqual(check(preset, preset.map((entry) => ({ ...entry, limit: "1 B" }))), []);
});

const plants = {
  "a risen limit": [(b) => (b[0].limit = "171 kB"), /rose/],
  "a unit that rises": [(b) => (b[0].limit = "170 KiB"), /rose/],
  "an entry gone": [(b) => b.shift(), /gone/],
  "a narrower path": [(b) => (b[0].path = "dist/main.js"), /another way/],
  "another measure": [(b) => (b[0].gzip = true), /another way/],
  "a second entry of one name": [(b) => b.push({ ...b[0] }), /twice/],
};

for (const [name, [plant, finding]] of Object.entries(plants)) {
  test(name, () => {
    const after = structuredClone(preset);
    plant(after);
    assert.match(check(preset, after).join("\n"), finding);
  });
}

test("a limit that is no size is not read as one", () => {
  assert.throws(() => check(preset, [{ name: "script", limit: "1 s" }]), /no byte limit/);
});
