import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, parsed } from "../check.mjs";

const command = fileURLToPath(new URL("../check.mjs", import.meta.url));
const base = "@example/tsc/tsconfig.json";
// found checks the named files of a project held in memory; by default all.
const found = (held, names = Object.keys(held)) => {
  const read = (file) => {
    if (held[file] === undefined) {
      throw new Error("no such file");
    }
    return held[file];
  };
  return check({ base, files: names, read });
};
const short = `it does not reach ${base}; make it the last file extended`;

test("a file with the base and its own keys passes", () => {
  const compilerOptions = { jsx: "react-jsx", lib: ["es2022"], outDir: "dist", paths: {}, types: [] };
  const config = { extends: base, include: ["src"], exclude: [], files: [], references: [], compilerOptions };
  assert.deepEqual(found({ "tsconfig.json": config }), []);
});

test("an option of the base, or one nobody has listed, fails by name", () => {
  for (const option of ["strict", "someNewOption"]) {
    const findings = found({ "tsconfig.json": { extends: base, compilerOptions: { [option]: false } } });
    assert.deepEqual(findings, [`tsconfig.json: it sets ${option}; the shared base sets it, not the project`]);
  }
});

test("another top-level key fails by name", () => {
  const findings = found({ "tsconfig.json": { extends: base, watchOptions: {} } });
  assert.deepEqual(findings, ["tsconfig.json: it holds watchOptions; a project's compiler file does not"]);
});

test("a file that extends nothing fails", () => {
  assert.deepEqual(found({ "tsconfig.json": {} }), [`tsconfig.json: ${short}`]);
});

test("the base is reached through a file that is read", () => {
  const held = { "tsconfig.json": { extends: base }, "tsconfig.test.json": { extends: "./tsconfig" } };
  assert.deepEqual(found(held, ["tsconfig.test.json"]), []);
});

test("a file in the chain is held to the same list", () => {
  const held = {
    "loose.json": { compilerOptions: { strict: false } },
    "tsconfig.json": { extends: ["./loose.json", base] },
  };
  assert.deepEqual(found(held, ["tsconfig.json"]), [
    "loose.json: it sets strict; the shared base sets it, not the project",
  ]);
});

test("the base is the last file extended", () => {
  const held = { "other.json": {}, "tsconfig.json": { extends: [base, "./other.json"] } };
  assert.deepEqual(found(held, ["tsconfig.json"]), [`tsconfig.json: ${short}`]);
});

test("a file that cannot be read, or another package, is a finding", () => {
  assert.equal(found({ "tsconfig.json": { extends: "./gone.json" } })[0], "tsconfig.json: it extends ./gone.json, which cannot be read");
  assert.equal(found({ "tsconfig.json": { extends: ["some-package", base] } }).length, 1);
});

test("a chain that turns back on itself ends as a finding", () => {
  const held = { "a.json": { extends: "./b.json" }, "b.json": { extends: "./a.json" } };
  assert.ok(found(held, ["a.json"]).includes(`a.json: ${short}`));
});

test("comments and trailing commas are read, and strings are left whole", () => {
  const text = `{ // one\n /* two */ "extends": "a//b/*c*/,}", "include": ["src",], }`;
  assert.deepEqual(parsed(text), { extends: "a//b/*c*/,}", include: ["src"] });
});

test("the command answers 0, 1 and 2, also through a symlink", () => {
  const dir = mkdtempSync(join(tmpdir(), "tsconfig-overlay-"));
  const linked = join(dir, "check.mjs");
  symlinkSync(command, linked);
  const run = (text) => {
    const file = join(dir, "tsconfig.json");
    writeFileSync(file, text);
    return spawnSync(process.execPath, [linked, "--base", base, file]).status;
  };
  assert.equal(run(JSON.stringify({ extends: base })), 0);
  assert.equal(run("{}"), 1);
  assert.equal(run("["), 2);
});
