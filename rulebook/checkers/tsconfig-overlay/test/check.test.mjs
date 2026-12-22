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
const found = (files) => check({ base, files: new Map(Object.entries(files)) });

test("a file with the base and its own keys passes", () => {
  const compilerOptions = { jsx: "react-jsx", lib: ["es2022"], outDir: "dist", paths: {}, types: [] };
  assert.deepEqual(found({ "tsconfig.json": { extends: base, include: ["src"], compilerOptions } }), []);
});

test("an option of the base set in a project fails", () => {
  const findings = found({ "tsconfig.json": { extends: base, compilerOptions: { strict: false } } });
  assert.deepEqual(findings, ["tsconfig.json: it sets strict; the shared base sets it, not the project"]);
});

test("a file that extends nothing fails", () => {
  assert.equal(found({ "tsconfig.json": {} }).length, 1);
});

test("the base is the last file extended", () => {
  assert.deepEqual(found({ "tsconfig.json": { extends: ["./other.json", base] } }), []);
  assert.equal(found({ "tsconfig.json": { extends: [base, "./other.json"] } }).length, 1);
});

test("a file may extend another of the files given, and no other", () => {
  const root = { extends: base };
  assert.deepEqual(found({ "tsconfig.json": root, "tsconfig.test.json": { extends: "./tsconfig.json" } }), []);
  assert.equal(found({ "tsconfig.test.json": { extends: "./tsconfig.json" } }).length, 1);
});

test("a file of references needs no base", () => {
  assert.deepEqual(found({ "tsconfig.json": { files: [], references: [{ path: "./app" }] } }), []);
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
