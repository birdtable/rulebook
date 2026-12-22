// Holds a list of allowed texts or known findings to the one at the merge base:
// nothing is added.
//
//   git show "$base":known.json > "$old"
//   node shrinks.mjs "$old" known.json
//
// Exit 0 with no finding, 1 with findings, 2 when a list cannot be read.
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const added = (before, after) => after.filter((entry) => !before.includes(entry));

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const [before, after] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, "utf8")));
    if (!Array.isArray(before) || !Array.isArray(after)) {
      throw new Error("name the old list and the new one");
    }
    const found = added(before, after);
    for (const entry of found) {
      console.log(`added: ${entry}: the list only shrinks`);
    }
    process.exitCode = found.length === 0 ? 0 : 1;
  } catch (error) {
    console.error(`shrinks: ${error.message}`);
    process.exitCode = 2;
  }
}
