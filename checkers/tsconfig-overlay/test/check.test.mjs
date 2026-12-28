import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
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
      throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    }
    return typeof held[file] === "string" ? held[file] : JSON.stringify(held[file]);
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

test("$schema passes as a string and as nothing else", () => {
  assert.deepEqual(found({ "tsconfig.json": { $schema: "https://example.org/s.json", extends: base } }), []);
  assert.equal(found({ "tsconfig.json": { $schema: { strict: false }, extends: base } }).length, 1);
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

test("a key given twice is a finding, also when spelled another way", () => {
  for (const second of ["compilerOptions", "compiler\\u004fptions"]) {
    const text = `{"extends": "${base}", "compilerOptions": {"strict": false}, "${second}": {}}`;
    assert.deepEqual(found({ "tsconfig.json": text }), [
      "tsconfig.json: it gives compilerOptions twice, and the compiler reads both",
    ]);
  }
  assert.deepEqual(parsed('{"a": {"k": 1}, "k": [{"k": 2}, {"k": 3}]}').twice, []);
});

test("a line comment ends where the compiler ends a line", () => {
  for (const end of ["\r", "\u2028", "\u2029"]) {
    const text = `{"extends": "${base}" // note${end}, "compilerOptions": {"strict": false}\n}`;
    assert.equal(found({ "tsconfig.json": text }).length, 1, JSON.stringify(end));
  }
});

test("a backslash before a line break does not hide the rest of the file", () => {
  for (const end of ["\n", "\r", "\r\n", "\u2028", "\u2029"]) {
    const text = `{"extends": "${base}", "include": ["src", "/*\\${end}"], "compilerOptions": {"strict": false}, "exclude": ["*/"]}`;
    assert.throws(() => found({ "tsconfig.json": text }), JSON.stringify(end));
  }
});

test("a path with a backslash or a slash at its end is a finding", () => {
  for (const entry of ["./loose/", "./a\\b.json"]) {
    const held = { "loose/.json": {}, "a\\b.json": {}, "tsconfig.json": { extends: [entry, base] } };
    assert.deepEqual(found(held, ["tsconfig.json"]), [
      `tsconfig.json: it extends ${entry}; write a path with forward slashes and no slash at its end`,
    ]);
  }
});

test("the path as written is read before it takes .json", () => {
  const held = {
    loose: { compilerOptions: { strict: false } },
    "loose.json": {},
    "tsconfig.json": { extends: ["./loose", base] },
  };
  assert.deepEqual(found(held, ["tsconfig.json"]), [
    "loose: it sets strict; the shared base sets it, not the project",
  ]);
});

test("only a path is read as a file", () => {
  const held = { ".hidden.json": {}, "tsconfig.json": { extends: [".hidden.json", base] } };
  assert.equal(found(held, ["tsconfig.json"]).length, 1);
});

test("a base that is a path is that one file, not one of the same name elsewhere", () => {
  const files = {
    "tsconfig.json": { extends: "./base.json" },
    "app/tsconfig.json": { extends: "./base.json" },
    "app/base.json": { compilerOptions: { strict: false } },
  };
  const read = (file) => {
    if (files[file] === undefined) {
      throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    }
    return JSON.stringify(files[file]);
  };
  const run = (name) => check({ base: "./base.json", files: [name], read });
  assert.deepEqual(run("tsconfig.json"), []);
  assert.equal(run("app/tsconfig.json").length, 2);
});

test("comments and trailing commas are read, and strings are left whole", () => {
  const text = `{ // one\n /* two */ "extends": "a//b/*c*/,}", "include": ["src",], }`;
  assert.deepEqual(parsed(text), { config: { extends: "a//b/*c*/,}", include: ["src"] }, twice: [] });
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

test("every option that is a project's own passes", () => {
  const compilerOptions = { jsxImportSource: "preact", rootDir: "src", declarationDir: "types", tsBuildInfoFile: "b" };
  assert.deepEqual(found({ "tsconfig.json": { extends: base, compilerOptions } }), []);
});

test("the rule's own good example passes", () => {
  const good = new URL("../../../rulebook/pairs/ts.compiler.5/2/good.json", import.meta.url);
  const text = readFileSync(good, "utf8");
  const read = () => text;
  assert.deepEqual(check({ base: JSON.parse(text).extends, files: ["tsconfig.json"], read }), []);
});

test("compilerOptions that are no object fail", () => {
  for (const compilerOptions of [5, true, null]) {
    assert.deepEqual(found({ "tsconfig.json": { extends: base, compilerOptions } }), ["tsconfig.json: its compilerOptions is not an object"]);
  }
});

test("a named file that cannot be parsed is named", () => {
  assert.throws(() => found({ "tsconfig.app.json": "{" }), /tsconfig\.app\.json: /);
});
