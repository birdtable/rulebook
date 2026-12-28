// Holds the per-file coverage floor: a changed file's line coverage does not
// fall below its committed floor, and a floor only rises. It reads the
// json-summary report of a coverage run and runs no test itself.
//
//   node check.mjs --summary coverage/coverage-summary.json --floors coverage-floor.json
//     --base base-floor.json --changed changed.txt [--root .] [--raise]
//
// The floor file is { "src/a.ts": 80 }, percentages of lines. base-floor.json is
// the floor file as it is on the branch being landed on, and changed.txt holds
// one changed path a line, both from the root. --raise writes each higher figure
// into the floor file. Exit 0 with no finding, 1 with findings, 2 when an input
// cannot be read, or a changed path is quoted.
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { posix, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

// floorsOf reads a floor file: paths to percentages, and nothing else.
function floorsOf(data, name) {
  const whole =
    data !== null &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    Object.values(data).every((pct) => typeof pct === "number" && pct >= 0 && pct <= 100);
  if (!whole) {
    throw new Error(`${name} is not a floor file: an object of paths and percentages`);
  }
  // "./src/a.ts" is the file "src/a.ts".
  return new Map(Object.entries(data).map(([path, pct]) => [posix.normalize(path), pct]));
}

// measured reads a json-summary report into path to line percentage, with the
// paths from the root.
export function measured(summary, root) {
  if (summary === null || typeof summary !== "object" || summary.total === undefined) {
    throw new Error("the summary is not a coverage summary");
  }
  const found = new Map();
  for (const [file, figures] of Object.entries(summary)) {
    if (file === "total") {
      continue;
    }
    const pct = figures?.lines?.pct;
    if (typeof pct !== "number") {
      throw new Error(`the summary holds no line percentage for ${file}`);
    }
    found.set(relative(root, resolve(root, file)).split(sep).join("/"), pct);
  }
  return found;
}

// check answers each finding as one line; none means the rule holds. exists
// says whether a path is still a file of the project.
export function check({ covered, floors, base, changed, exists }) {
  const found = [];
  for (const [file, pct] of base) {
    if (!exists(file)) {
      continue;
    }
    const now = floors.get(file);
    if (now === undefined) {
      found.push(`${file}: its floor of ${pct} was removed, and the file is still there`);
    } else if (now < pct) {
      found.push(`${file}: its floor went from ${pct} down to ${now}, and a floor only rises`);
    }
  }
  for (const file of changed) {
    const floor = floors.get(file);
    if (floor === undefined || !exists(file)) {
      continue;
    }
    const pct = covered.get(file);
    if (pct === undefined) {
      found.push(`${file}: it has a floor of ${floor} and the report does not hold it`);
    } else if (pct < floor) {
      found.push(`${file}: ${pct}% of lines covered, under its floor of ${floor}`);
    }
  }
  return found;
}

// raised answers the floor file with each higher figure written in. It never
// lowers one.
export function raised(floors, covered) {
  const next = new Map(floors);
  for (const [file, pct] of covered) {
    if (pct > (next.get(file) ?? -1)) {
      next.set(file, pct);
    }
  }
  return Object.fromEntries([...next].sort(([a], [b]) => (a < b ? -1 : 1)));
}

function main(args) {
  let found;
  try {
    const { values } = parseArgs({
      args,
      options: {
        summary: { type: "string" },
        floors: { type: "string" },
        base: { type: "string" },
        changed: { type: "string" },
        root: { type: "string" },
        raise: { type: "boolean" },
      },
    });
    const text = (flag) => {
      if (values[flag] === undefined) {
        throw new Error(`--${flag} is missing`);
      }
      return readFileSync(values[flag], "utf8");
    };
    const root = resolve(values.root ?? ".");
    const covered = measured(JSON.parse(text("summary")), root);
    const floors = floorsOf(JSON.parse(text("floors")), "--floors");
    if (values.raise) {
      writeFileSync(values.floors, `${JSON.stringify(raised(floors, covered), null, 2)}\n`);
      return 0;
    }
    const changed = text("changed").split("\n").filter((line) => line !== "");
    // git writes a path it has quoted as no file is named, so it would match no floor.
    const quoted = changed.find((line) => line.startsWith('"'));
    if (quoted !== undefined) {
      throw new Error(`--changed holds a quoted path, ${quoted}: write it with core.quotepath=false`);
    }
    const base = floorsOf(JSON.parse(text("base")), "--base");
    // With no floored file there at all, every floor would be passed over.
    const floored = [...floors.keys(), ...base.keys()];
    if (floored.length > 0 && !floored.some((file) => existsSync(resolve(root, file)))) {
      throw new Error(`no file of a floor is under ${root}: is --root right?`);
    }
    found = check({
      covered,
      floors,
      base,
      changed,
      exists: (file) => existsSync(resolve(root, file)),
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

// Node resolves symlinks in import.meta.url and leaves them in argv, so both are
// compared resolved: unequal, the command would exit 0 having checked nothing.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
