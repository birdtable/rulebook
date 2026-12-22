// ESLint's bulk suppressions record a count per file and rule, and a suppressed
// file may still grow. This holds both against the merge base: no count rises,
// no entry is added, and no file with an entry has more lines than it had.
//
//   node ratchet.mjs "$(git merge-base HEAD origin/main)" [--file <path>] [--new <rule>]...
//
// --file is where the suppressions lie, eslint-suppressions.json unless ESLint
// is given another --suppressions-location. --new names a rule the change
// switches on: its entries may be added while the base has it off for that file.
// Run from the folder ESLint runs in.
// Exit 0 with no finding, 1 with findings, 2 when the base cannot be read.
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const configs = ["eslint.config.js", "eslint.config.mjs", "eslint.config.cjs", "eslint.config.ts"];
const run = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", maxBuffer: 2 ** 28, stdio: ["ignore", "pipe", "pipe"] });
const git = (args) => run("git", args);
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

// onAtBase answers whether the base's ESLint configuration holds a rule on for a
// path. It is written beside the present one for the moment it is read, so that
// what it imports is found.
function onAtBase(base, path, rule) {
  const config = configs.find((name) => at(base, name) !== null);
  if (config === undefined) {
    return false;
  }
  const copy = `.ratchet-base.${config}`;
  writeFileSync(copy, at(base, config), { flag: "wx" });
  try {
    const printed = run(process.execPath, ["node_modules/eslint/bin/eslint.js", "--config", copy, "--print-config", path]);
    const severity = [JSON.parse(printed || "{}").rules?.[rule] ?? 0].flat()[0];
    return severity !== 0 && severity !== "off";
  } finally {
    rmSync(copy);
  }
}

try {
  const options = { file: { type: "string" }, new: { type: "string", multiple: true } };
  const { values, positionals } = parseArgs({ allowPositionals: true, options });
  const file = values.file ?? "eslint-suppressions.json";
  const [base] = positionals;
  if (!base) {
    throw new Error("name the merge base");
  }
  git(["rev-parse", "--verify", `${base}^{commit}`]);
  const held = at(base, file);
  const present = here(file);
  const before = JSON.parse(held ?? "{}");
  const after = JSON.parse(present ?? "{}");
  const added = new Set(values.new ?? []);
  const found = [];
  if (held !== null && present === null) {
    found.push(`${file}: gone, and the merge base has it`);
  }
  // With no file at the base this is the first baseline, and --new alone admits it.
  const admitted = (path, rule) => added.has(rule) && (held === null || (!before[path]?.[rule] && !onAtBase(base, path, rule)));
  for (const [path, rules] of Object.entries(after)) {
    for (const [rule, { count }] of Object.entries(rules)) {
      const was = before[path]?.[rule]?.count ?? 0;
      if (count > was && !admitted(path, rule)) {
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
