// A release holds only the files it lists by name. This holds that list against what the files a
// project names import, so a file is not left out in silence.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const kit = join(import.meta.dirname, "..");

const shipped = [
  "README.md",
  "index.mjs",
  "journeys.mjs",
  "look.mjs",
  "looks.mjs",
  "matrix.mjs",
  "pair.mjs",
  "record.mjs",
  "report.mjs",
  "rules.mjs",
];

// The files a spec or a Playwright config names.
const entries = ["index.mjs", "journeys.mjs", "pair.mjs", "report.mjs"];

const imports = (file) =>
  [
    ...readFileSync(join(kit, file), "utf8").matchAll(
      /(?:\bfrom\s+|\bimport\s*\(\s*|^import\s+)"([^"]+)"/gm,
    ),
  ].map((match) => match[1]);

test("every file the named ones need ships, and none beside them", () => {
  const needed = new Set(entries);
  for (const file of needed) {
    for (const from of imports(file)) {
      if (from.startsWith("./")) needed.add(from.slice(2));
    }
  }
  assert.deepEqual([...needed, "README.md"].sort(), [...shipped].sort());
  assert.deepEqual(
    readdirSync(kit)
      .filter((name) => name.endsWith(".mjs"))
      .sort(),
    shipped.filter((name) => name.endsWith(".mjs")),
  );
});

test("a shipped file imports Node's own and its own files alone", () => {
  for (const file of shipped.filter((name) => name.endsWith(".mjs"))) {
    for (const from of imports(file)) {
      assert.match(from, /^(node:|\.\/)/, `${file} imports ${from}`);
    }
  }
});
