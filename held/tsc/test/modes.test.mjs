// Each module mode's file compiled by the TypeScript the ESLint checker installs: a small project that extends it
// compiles clean, and a planted fault that only the strict base refuses fails it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The strict core is a made file: it is read from the folder TSC_PRESET_DIR names, one gragas built for a project,
// and where that is unset from a built release, the folder RELEASE_DIR names.
const release = process.env.RELEASE_DIR;
const made = process.env.TSC_PRESET_DIR ?? (release && join(release, "presets", "tsc"));
assert.ok(made, "neither TSC_PRESET_DIR nor RELEASE_DIR is set, so there is no tsconfig.json to extend");
const tsc = fileURLToPath(new URL("../../../checkers/eslint-plugin/node_modules/typescript/bin/tsc", import.meta.url));

const clean = {
  "src/first.ts": `export function first(values: readonly number[]): number {
  return values[0] ?? 0;
}
`,
  "src/index.ts": `import { first } from "./first.js";

export const head: number = first([1, 2]);
`,
};

// The planted fault: noUncheckedIndexedAccess, from tsconfig.json, makes the element possibly undefined.
const fault = {
  "src/fault.ts": `export function unchecked(values: readonly number[]): number {
  return values[0];
}
`,
};

// compile runs tsc once in a new project that holds files and extends the mode's file beside the base.
function compile(mode, files) {
  const dir = mkdtempSync(join(tmpdir(), "tsc-preset-"));
  copyFileSync(join(made, "tsconfig.json"), join(dir, "tsconfig.json"));
  const own = `tsconfig.${mode}.json`;
  copyFileSync(fileURLToPath(new URL(`../${own}`, import.meta.url)), join(dir, own));
  // The project is a folder below the two files, so that its own tsconfig.json does not take the base's place.
  const project = join(dir, "project");
  mkdirSync(project);
  writeFileSync(join(project, "package.json"), `{"private":true,"type":"module"}\n`);
  writeFileSync(join(project, "tsconfig.json"), `{"extends":"../tsconfig.${mode}.json","include":["\${configDir}/src"]}\n`);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(project, file)), { recursive: true });
    writeFileSync(join(project, file), text);
  }
  const done = spawnSync(process.execPath, [tsc, "-p", project, "--pretty", "false"], { cwd: project, encoding: "utf8" });
  // composite takes rootDir as the project's folder, so src/ is kept under dist/.
  const emitted = existsSync(join(project, "dist", "src", "index.d.ts"));
  rmSync(dir, { recursive: true, force: true });
  return { status: done.status, out: done.stdout + done.stderr, emitted };
}

// Only the library mode writes output: declarations under dist.
for (const [mode, emits] of [["app", false], ["library", true]]) {
  test(`tsconfig.${mode}.json compiles a clean project`, () => {
    const got = compile(mode, clean);
    assert.equal(got.status, 0, got.out);
    assert.equal(got.emitted, emits, "dist/src/index.d.ts");
  });

  test(`tsconfig.${mode}.json refuses a planted fault`, () => {
    const got = compile(mode, { ...clean, ...fault });
    assert.notEqual(got.status, 0, got.out);
    assert.match(got.out, /src\/fault\.ts\(2,3\): error TS2322/);
  });
}
