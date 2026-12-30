// Holds a project's compiler files to the shared base: each one reaches it
// through extends and holds no key but the ones that are the project's to say.
//
//   node check.mjs --base <what extends names> tsconfig.json [more files]
//
// The base is the last entry of extends, so that it wins, either in the file or
// down the chain of its last entries. Every other file named by a path is read
// and held to the same list; one that cannot be read, a package that is not the
// base, or a key given twice is a finding. A base that is a path is resolved
// from where the command runs. It reads files only and starts nothing. Exit 0
// with no finding, 1 with findings, 2 when a named file cannot be read.
import { readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const allowedKeys = new Set(["$schema", "compilerOptions", "exclude", "extends", "files", "include", "references"]);
const allowedOptions = new Set([
  "declarationDir",
  "jsx",
  "jsxImportSource",
  "lib",
  "outDir",
  "paths",
  "rootDir",
  "tsBuildInfoFile",
  "types",
]);

// What the compiler takes for a file rather than a package.
const isPath = (name) => /^\.\.?\//.test(name) || isAbsolute(name);

// repeated answers each key an object of valid JSON gives twice. JSON.parse
// keeps the last one, and the compiler takes the options of both.
function repeated(json) {
  const open = [];
  const twice = [];
  for (const [token] of json.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}[\]]/g)) {
    if (token === "{" || token === "[") {
      open.push(new Set());
    } else if (token === "}" || token === "]") {
      open.pop();
    } else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1));
      if (open.at(-1).has(key)) {
        twice.push(key);
      }
      open.at(-1).add(key);
    }
  }
  return twice;
}

// parsed reads a compiler file, JSON with comments and trailing commas, and
// answers what it holds and the keys it gives twice.
export function parsed(text) {
  // A string is matched first and kept, so nothing inside one is taken out.
  const string = /"(?:\\[\s\S]|[^"\\])*"/.source;
  const bare = text
    .replace(/^\uFEFF/, "")
    .replace(new RegExp(`(${string})|//[^\\n\\r\\u2028\\u2029]*|/\\*[\\s\\S]*?\\*/|[\\u2028\\u2029]`, "g"), (_, kept) => kept ?? " ")
    .replace(new RegExp(`(${string})|,(?=\\s*[}\\]])`, "g"), (_, kept) => kept ?? "");
  const config = JSON.parse(bare);
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("a compiler file is one object");
  }
  return { config, twice: repeated(bare) };
}

// check answers each finding as one line; none means the rule holds. files is
// the paths the project names, and read answers the text of a path, or throws.
export function check({ base, files, read }) {
  const found = [];
  const done = new Map();

  // visit holds one file to the list and answers whether it reaches the base.
  const visit = (file, { config, twice }) => {
    if (done.has(file)) {
      return done.get(file);
    }
    done.set(file, false);
    for (const key of twice) {
      found.push(`${file}: it gives ${key} twice, and the compiler reads both`);
    }
    for (const key of Object.keys(config)) {
      if (!allowedKeys.has(key)) {
        found.push(`${file}: it holds ${key}; a project's compiler file does not`);
      }
    }
    if (config.$schema !== undefined && typeof config.$schema !== "string") {
      found.push(`${file}: its $schema is not a string`);
    }
    const options = config.compilerOptions === undefined ? {} : config.compilerOptions;
    if (options === null || typeof options !== "object" || Array.isArray(options)) {
      found.push(`${file}: its compilerOptions is not an object`);
    }
    for (const option of Object.keys(options ?? {})) {
      if (!allowedOptions.has(option)) {
        found.push(`${file}: it sets ${option}; the shared base sets it, not the project`);
      }
    }
    const extended = [config.extends ?? []].flat();
    const reached = extended.map((entry) => follow(file, entry));
    done.set(file, reached.at(-1) === true);
    return done.get(file);
  };

  // at reads a file as the compiler finds it: the path as written, and with
  // .json only when no file is there.
  const at = (path) => {
    try {
      return [path, read(path)];
    } catch (error) {
      if (path.endsWith(".json") || (error.code !== "ENOENT" && error.code !== "EISDIR")) {
        throw error;
      }
      return [`${path}.json`, read(`${path}.json`)];
    }
  };

  const follow = (from, entry) => {
    // The compiler reads a backslash as a slash and drops a slash at the end.
    if (typeof entry === "string" && entry !== base && /\\|\/$/.test(entry)) {
      found.push(`${from}: it extends ${entry}; write a path with forward slashes and no slash at its end`);
      return false;
    }
    if (typeof entry !== "string" || !isPath(entry)) {
      if (entry === base) {
        return true;
      }
      found.push(`${from}: it extends ${entry}, which is not ${base} and is not read`);
      return false;
    }
    const path = isAbsolute(entry) ? join(entry) : join(dirname(from), entry);
    if (isPath(base) && resolve(path) === resolve(base)) {
      return true;
    }
    let file;
    let held;
    try {
      const [name, source] = at(path);
      file = name;
      held = parsed(source);
    } catch {
      found.push(`${from}: it extends ${entry}, which cannot be read`);
      return false;
    }
    return visit(file, held);
  };

  const named = (file) => {
    try {
      return parsed(read(file));
    } catch (error) {
      throw new Error(`${file}: ${error.message}`);
    }
  };

  for (const file of files.map((name) => join(name))) {
    if (!visit(file, named(file))) {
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
    const read = (file) => readFileSync(file, "utf8");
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
