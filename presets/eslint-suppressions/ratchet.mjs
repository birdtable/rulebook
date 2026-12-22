// ESLint's bulk suppressions record a count per file and rule, and a suppressed
// file may still grow. This holds both against the merge base: no count rises,
// no entry is added, and no file with an entry has more lines than it had.
//
//   node ratchet.mjs "$(git merge-base HEAD origin/main)" [--new <rule>]...
//
// --new names a rule the change switches on: its entries may be added, once,
// while the base holds none of that rule. Run from the repository's root.
// Exit 0 with no finding, 1 with findings, 2 when the base cannot be read.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const file = "eslint-suppressions.json";
const git = (args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const lines = (text) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
const at = (base, path) => (git(["ls-tree", "--name-only", base, "--", path]) === "" ? null : git(["show", `${base}:./${path}`]));
const here = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
};

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { new: { type: "string", multiple: true } } });
  const [base] = positionals;
  if (!base) {
    throw new Error("name the merge base");
  }
  git(["rev-parse", "--verify", `${base}^{commit}`]);
  const before = JSON.parse(at(base, file) ?? "{}");
  const after = JSON.parse(here(file) ?? "{}");
  const known = new Set(Object.values(before).flatMap((rules) => Object.keys(rules)));
  const added = new Set((values.new ?? []).filter((rule) => !known.has(rule)));
  const found = [];
  for (const [path, rules] of Object.entries(after)) {
    for (const [rule, { count }] of Object.entries(rules)) {
      const was = before[path]?.[rule]?.count ?? 0;
      if (count > was && !added.has(rule)) {
        found.push(`${path}: ${rule}: ${count} suppressed, ${was} at the merge base`);
      }
    }
    // A file the base does not have is held by its counts alone.
    const old = at(base, path);
    const now = here(path);
    if (old !== null && now !== null && lines(now) > lines(old)) {
      found.push(`${path}: ${lines(now)} lines, ${lines(old)} at the merge base: a suppressed file does not grow`);
    }
  }
  for (const finding of found) {
    console.log(finding);
  }
  process.exitCode = found.length === 0 ? 0 : 1;
} catch (error) {
  console.error(`ratchet: ${error.message}`);
  process.exitCode = 2;
}
