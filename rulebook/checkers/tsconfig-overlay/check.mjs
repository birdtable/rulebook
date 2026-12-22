// Holds a project's compiler files to the shared base: each one reaches it
// through extends and holds no key but the ones that are the project's to say.
//
//   node check.mjs --base <what extends names> tsconfig.json [more files]
//
// The base is the last entry of extends, so that it wins, either in the file or
// down the chain of its last entries. Every other file named by a relative path
// is read and held to the same list; one that cannot be read, or a package that
// is not the base, is a finding. It reads files only and starts nothing. Exit 0
// with no finding, 1 with findings, 2 when a named file cannot be read.
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const allowedKeys = new Set(["compilerOptions", "exclude", "extends", "files", "include", "references"]);
const allowedOptions = new Set(["jsx", "lib", "outDir", "paths", "types"]);

// parsed reads a compiler file: JSON with comments and trailing commas.
export function parsed(text) {
  // A string is matched first and kept, so nothing inside one is taken out.
  const string = /"(?:\\.|[^"\\])*"/.source;
  const bare = text
    .replace(/^\uFEFF/, "")
    .replace(new RegExp(`(${string})|//[^\\n]*|/\\*[\\s\\S]*?\\*/`, "g"), (_, kept) => kept ?? " ")
    .replace(new RegExp(`(${string})|,(?=\\s*[}\\]])`, "g"), (_, kept) => kept ?? "");
  const data = JSON.parse(bare);
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("a compiler file is one object");
  }
  return data;
}

// check answers each finding as one line; none means the rule holds. files is
// the paths the project names, and read answers what a path holds.
export function check({ base, files, read }) {
  const found = [];
  const done = new Map();

  // visit holds one file to the list and answers whether it reaches the base.
  const visit = (file, config) => {
    if (done.has(file)) {
      return done.get(file);
    }
    done.set(file, false);
    for (const key of Object.keys(config)) {
      if (!allowedKeys.has(key)) {
        found.push(`${file}: it holds ${key}; a project's compiler file does not`);
      }
    }
    for (const option of Object.keys(config.compilerOptions ?? {})) {
      if (!allowedOptions.has(option)) {
        found.push(`${file}: it sets ${option}; the shared base sets it, not the project`);
      }
    }
    const extended = [config.extends ?? []].flat();
    const reached = extended.map((entry) => follow(file, entry));
    done.set(file, reached.at(-1) === true);
    return done.get(file);
  };

  const follow = (from, entry) => {
    if (entry === base) {
      return true;
    }
    if (typeof entry !== "string" || !entry.startsWith(".")) {
      found.push(`${from}: it extends ${entry}, which is not ${base} and is not read`);
      return false;
    }
    let file = join(dirname(from), entry);
    if (!file.endsWith(".json")) {
      file += ".json";
    }
    let config;
    try {
      config = read(file);
    } catch {
      found.push(`${from}: it extends ${entry}, which cannot be read`);
      return false;
    }
    return visit(file, config);
  };

  for (const file of files.map((name) => join(name))) {
    if (!visit(file, read(file))) {
      found.push(`${file}: it does not reach ${base}; make it the last file extended`);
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
    const read = (file) => parsed(readFileSync(file, "utf8"));
    found = check({ base: values.base, files: positionals, read });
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
