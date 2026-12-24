// Runs the pinned Prettier with the preset on one planted file and its twin.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getSupportInfo } from "prettier";

const bin = fileURLToPath(new URL("../node_modules/prettier/bin/prettier.cjs", import.meta.url));
const base = fileURLToPath(new URL("../base.json", import.meta.url));

function checked(source, files = {}) {
  const at = mkdtempSync(join(tmpdir(), "prettier-preset-"));
  for (const [name, text] of Object.entries({ "a.ts": source, ...files })) {
    writeFileSync(join(at, name), text);
  }
  const out = spawnSync(process.execPath, [bin, "--config", base, "--no-editorconfig", "--check", "a.ts"], {
    cwd: at,
    encoding: "utf8",
  });
  return { status: out.status, said: out.stdout + out.stderr, after: readFileSync(join(at, "a.ts"), "utf8") };
}

test("an unformatted file is listed, fails and stays as it was", () => {
  const source = "export const a = {b:1,   c:'d'}\n";
  const out = checked(source);
  assert.equal(out.status, 1, out.said);
  assert.match(out.said, /a\.ts/);
  assert.equal(out.after, source);
});

test("the formatted twin passes", () => {
  const out = checked('export const a = { b: 1, c: "d" };\n');
  assert.equal(out.status, 0, out.said);
});

test("a repository's own settings change nothing", () => {
  const out = checked("export const a = () => {\n  return 1;\n};\n", {
    ".prettierrc": '{"useTabs": true}',
    ".editorconfig": "root = true\n[*]\nindent_style = tab\n",
  });
  assert.equal(out.status, 0, out.said);
});

test("the preset holds no value but the tool's default", async () => {
  const { options } = await getSupportInfo();
  for (const [name, value] of Object.entries(JSON.parse(readFileSync(base, "utf8")))) {
    const found = options.find((option) => option.name === name);
    assert.ok(found, `prettier has no option ${name}`);
    assert.deepEqual(value, found.default, name);
  }
});
