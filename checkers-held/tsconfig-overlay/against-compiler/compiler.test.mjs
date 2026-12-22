// Holds the checker's reading of a compiler file to the compiler's own: for each
// odd file it either reads the same value or refuses the file. It needs
// typescript, which the checker itself does not; it takes the copy the ESLint
// checker installs, or the one TYPESCRIPT names, and fails without one.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { check, parsed } from "../check.mjs";

const require = createRequire(new URL("../../eslint-plugin/package.json", import.meta.url));
const ts = require(process.env.TYPESCRIPT ?? "typescript");

const ends = { LF: "\n", CR: "\r", CRLF: "\r\n", "U+2028": "\u2028", "U+2029": "\u2029" };
const loose = '"compilerOptions": {"strict": false}';

// Every spelling a review has found, and its neighbours. A new one is one row.
const texts = {
  "a plain file": `{"extends": "a", ${loose}}`,
  "a byte order mark": `\uFEFF{${loose}}`,
  "trailing commas": '{"include": ["src",], "compilerOptions": {"types": [],},}',
  "a lone comma": '{"include": [,], "compilerOptions": {,}}',
  "a comma before a comment": '{"include": ["a", /* b */], // c\n}',
  "comments inside strings": '{"include": ["a//b", "/*", "*/", ",}"]}',
  "a quote escaped before a comment opener": '{"include": ["a\\"/*", "b"]}',
  "a backslash at a string's end": '{"include": ["a\\\\", "/*b*/"]}',
  "escapes in a key and a value": '{"compiler\\u004fptions": {"strict": false}, "include": ["\\t\\/"]}',
  "a key given twice": `{${loose}, "compilerOptions": {}}`,
  "a key given twice, one escaped": `{${loose}, "compiler\\u004fptions": {}}`,
  "a comment opener in single quotes": `{"include": ['/*'], ${loose}, "exclude": ['*/']}`,
  "a comment nobody closes": `{${loose}} /*`,
  "a string nobody closes": `{"include": ["a], ${loose}}\n`,
  "a line separator in a string": `{"include": ["a\u2028b"], ${loose}}`,
  "a no-break space": `{\u00a0${loose}}`,
};
for (const [name, end] of Object.entries(ends)) {
  texts[`a line comment ended by ${name}`] = `{"extends": "a" // note${end}, ${loose}\n}`;
  texts[`a backslash and ${name} in a string`] = `{"include": ["src", "/*\\${end}"], ${loose}, "exclude": ["*/"]}`;
}

test("a file reads as the compiler reads it, or is refused", () => {
  let same = 0;
  for (const [name, text] of Object.entries(texts)) {
    let held;
    try {
      held = parsed(text);
    } catch {
      continue;
    }
    if (held.twice.length > 0) {
      continue;
    }
    assert.deepEqual(held.config, ts.parseConfigFileTextToJson("tsconfig.json", text).config, name);
    same += 1;
  }
  assert.ok(same >= 10, `only ${same} files were compared`);
});

// Each extends spelling, with the loose file where the compiler looks and a
// clean one where a plain reading of the path would look.
const paths = [
  { entry: "./loose/", loose: "loose.json", clean: "loose/.json" },
  { entry: "./a\\b.json", loose: "a/b.json", clean: "a\\b.json" },
  { entry: "./loose", loose: "loose", clean: "loose.json" },
  { entry: "./bare", loose: "bare.json" },
];

test("a path the compiler reads as a loose file is a finding", () => {
  for (const row of paths) {
    const dir = mkdtempSync(join(tmpdir(), "tsconfig-compiler-"));
    const write = (file, value) => {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), JSON.stringify(value));
    };
    write(row.loose, { compilerOptions: { strict: false } });
    if (row.clean !== undefined) {
      write(row.clean, {});
    }
    write("base.json", {});
    write("main.ts", "");
    const config = { extends: ["./base.json", row.entry], files: ["main.ts"] };
    write("tsconfig.json", config);
    const { options } = ts.parseJsonConfigFileContent(config, ts.sys, dir);
    assert.equal(options.strict, false, `${row.entry}: the compiler does not read the loose file`);
    const read = (file) => readFileSync(file, "utf8");
    const found = check({ base: join(dir, "base.json"), files: [join(dir, "tsconfig.json")], read });
    assert.ok(found.length > 0, row.entry);
  }
});
