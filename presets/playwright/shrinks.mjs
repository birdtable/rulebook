// Holds the allowed console texts and the known accessibility findings to the
// ones at the merge base: nothing is added.
//
//   node shrinks.mjs "$(git merge-base HEAD origin/main)"
//
// Run in the folder of the Playwright configuration, where both lists lie. A
// base that has no list yet holds nothing. Exit 0 with no finding, 1 with
// findings, 2 when the base or a list cannot be read.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const files = { console: "allowed-console.json", accessibility: "known-accessibility.json" };

export const added = (before, after) => after.filter((entry) => !before.includes(entry));

// entries refuses an empty text, which every console message holds.
export function entries(text, file) {
  const list = JSON.parse(text);
  if (!Array.isArray(list) || !list.every((entry) => typeof entry === "string" && entry.trim() !== "")) {
    throw new Error(`${file} is a list of texts, none empty`);
  }
  return list;
}

const git = (args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 2 ** 28, stdio: ["ignore", "pipe", "pipe"] });

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const [base] = process.argv.slice(2);
    if (!base) {
      throw new Error("name the merge base");
    }
    git(["rev-parse", "--verify", `${base}^{commit}`]);
    let status = 0;
    for (const file of Object.values(files)) {
      const after = entries(readFileSync(file, "utf8"), file);
      if (git(["ls-tree", "--name-only", base, "--", file]) === "") {
        continue;
      }
      for (const entry of added(entries(git(["show", `${base}:./${file}`]), file), after)) {
        console.log(`${file}: added: ${entry}: the list only shrinks`);
        status = 1;
      }
    }
    process.exitCode = status;
  } catch (error) {
    console.error(`shrinks: ${error.message}`);
    process.exitCode = 2;
  }
}
