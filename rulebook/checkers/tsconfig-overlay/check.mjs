// Holds a project's compiler files to the shared base: each one extends it and
// sets no compiler option of its own but the ones that are the project's to say.
//
//   node check.mjs --base <what extends names> tsconfig.json [more files]
//
// The base is the last entry of extends, so that it wins. A file may instead
// extend another of the files given. A file that only lists references needs no
// base. Exit 0 with no finding, 1 with findings, 2 when an input cannot be read.
import { readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const allowed = new Set(["jsx", "lib", "outDir", "paths", "types"]);

// parsed reads a compiler file: JSON with comments and trailing commas.
export function parsed(text) {
  // A string is matched first and kept, so nothing inside one is taken out.
  const string = /"(?:\\.|[^"\\])*"/.source;
  const bare = text
    .replace(new RegExp(`(${string})|//[^\\n]*|/\\*[\\s\\S]*?\\*/`, "g"), (_, kept) => kept ?? " ")
    .replace(new RegExp(`(${string})|,(?=\\s*[}\\]])`, "g"), (_, kept) => kept ?? "");
  const data = JSON.parse(bare);
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("a compiler file is one object");
  }
  return data;
}

const onlyReferences = (config) =>
  Array.isArray(config.references) && Array.isArray(config.files) && config.files.length === 0;

// check answers each finding as one line; none means the rule holds. files is a
// map of each file's path to what it holds.
export function check({ base, files }) {
  const found = [];
  const given = new Set([...files.keys()].map((file) => resolve(file)));
  for (const [file, config] of files) {
    const extended = [config.extends ?? []].flat();
    const last = extended.at(-1);
    const chained =
      typeof last === "string" && last.startsWith(".") && given.has(resolve(dirname(file), last));
    if (last === undefined) {
      if (!onlyReferences(config)) {
        found.push(`${file}: it extends nothing; it extends ${base}`);
      }
    } else if (last !== base && !chained) {
      found.push(`${file}: the last file it extends is ${last}, and it is ${base}`);
    }
    for (const option of Object.keys(config.compilerOptions ?? {})) {
      if (!allowed.has(option)) {
        found.push(`${file}: it sets ${option}; the shared base sets it, not the project`);
      }
    }
  }
  return found;
}

function main(args) {
  let found;
  try {
    const { values, positionals } = parseArgs({
      args,
      options: { base: { type: "string" } },
      allowPositionals: true,
    });
    if (values.base === undefined) {
      throw new Error("--base is missing");
    }
    if (positionals.length === 0) {
      throw new Error("no compiler file is named");
    }
    const files = new Map(positionals.map((file) => [file, parsed(readFileSync(file, "utf8"))]));
    found = check({ base: values.base, files });
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  for (const line of found) {
    console.log(line);
  }
  return found.length === 0 ? 0 : 1;
}

// Node resolves symlinks in import.meta.url and leaves them in argv, so both are
// compared resolved: unequal, the command would exit 0 having checked nothing.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
