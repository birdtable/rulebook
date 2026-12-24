// The command line of the licence checker.
//
//   node cli.mjs --all all.json --prod prod.json --exceptions exceptions.json
//     [--allowed allowed.json] [--today YYYY-MM-DD]
//     [--manifest package.json]... [--lock pnpm-lock.yaml] [--patches patches]
//
// all.json is `pnpm licenses list --json`, and prod.json the same with --prod,
// which is what ships. Exit 0 with no finding, 1 with findings, 2 when an
// input cannot be read: an error names the file and the place. The folder it is
// started in is the project's root, and a path inside the project that a link
// leads out of it is refused.
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { judge } from "./check.mjs";

function within(root, path) {
  const way = relative(root, path);
  return way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

// opened answers where a named path really lies. A path inside the project that
// a link leads out of it is refused.
function opened(path) {
  const real = realpathSync.native(path);
  if (within(process.cwd(), resolve(path)) && !within(realpathSync.native(process.cwd()), real)) {
    throw new Error(`${path} leads out of the project`);
  }
  return real;
}

const text = (path) => readFileSync(opened(path), "utf8");

// The parser's own message quotes the file, so it is not passed on.
function json(path) {
  const content = text(path);
  try {
    return JSON.parse(content);
  } catch {
    throw new Error(`${path} is not JSON`);
  }
}

function main(args) {
  let found;
  try {
    const { values } = parseArgs({
      args,
      options: {
        all: { type: "string" },
        prod: { type: "string" },
        exceptions: { type: "string" },
        today: { type: "string" },
        allowed: { type: "string" },
        manifest: { type: "string", multiple: true },
        lock: { type: "string" },
        patches: { type: "string" },
      },
    });
    const read = (flag) => {
      if (values[flag] === undefined) {
        throw new Error(`--${flag} is missing`);
      }
      return json(values[flag]);
    };
    // The patches folder may be absent only when nobody named one.
    let patches = [];
    try {
      patches = readdirSync(opened(values.patches ?? "patches"));
    } catch (error) {
      if (values.patches !== undefined || error.code !== "ENOENT") {
        throw error;
      }
    }
    found = judge({
      manifests: (values.manifest ?? ["package.json"]).map(json),
      lock: text(values.lock ?? "pnpm-lock.yaml"),
      patches,
      all: read("all"),
      prod: read("prod"),
      exceptions: read("exceptions"),
      today: values.today ?? new Date().toISOString().slice(0, 10),
      allowed: values.allowed === undefined ? undefined : read("allowed"),
    });
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  for (const line of found) {
    console.log(line);
  }
  return found.length === 0 ? 0 : 1;
}

// Node resolves symlinks in import.meta.url, unless told not to, and leaves them
// in argv, so both are compared resolved: unequal, the command would exit 0
// having checked nothing.
if (process.argv[1] !== undefined && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  process.exitCode = main(process.argv.slice(2));
}
