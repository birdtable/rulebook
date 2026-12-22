// ESLint's bulk suppressions record a count per file and rule, and a suppressed
// file may still grow. This holds both against the merge base: no count rises,
// no entry is added, and no file with an entry has more lines than it had.
//
//   node ratchet.mjs "$(git merge-base HEAD origin/main)" [--file <path>] [--old <path>]
//     [--new <rule>]...
//
// --file is where the suppressions lie, eslint-suppressions.json unless ESLint
// is given another --suppressions-location; --old is where it lay at the merge
// base, from the repository's top, when that was another place. --new names a rule the change
// switches on: its entries may be added while the base has it off for that file,
// and, while the base has no suppressions file, for a file the change leaves be.
// Run from the folder ESLint runs in.
// Exit 0 with no finding, 1 with findings, 2 when the base cannot be read.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const run = (command, args, cwd) =>
  execFileSync(command, args, { cwd, encoding: "utf8", maxBuffer: 2 ** 28, stdio: ["ignore", "pipe", "pipe"] });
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

// checkout makes the base's own tree once, so that its configuration and all
// that the configuration imports are the base's, and ESLint looks for it upward
// from the file as it does here. Installed packages are linked in.
let made;
function checkout(base) {
  if (made !== undefined) {
    return made;
  }
  const top = git(["rev-parse", "--show-toplevel"]).trim();
  const prefix = git(["rev-parse", "--show-prefix"]).trim();
  const holder = mkdtempSync(join(tmpdir(), "ratchet-base-"));
  const tree = join(holder, "tree");
  made = { holder, tree, folder: join(tree, prefix), eslint: resolve("node_modules/eslint/bin/eslint.js") };
  git(["worktree", "add", "--quiet", "--detach", tree, base]);
  mkdirSync(made.folder, { recursive: true });
  const parts = prefix.split("/").filter(Boolean);
  for (let depth = 0; depth <= parts.length; depth++) {
    const inside = join(...parts.slice(0, depth), "node_modules");
    if (existsSync(join(top, inside)) && !existsSync(join(tree, inside))) {
      symlinkSync(join(top, inside), join(tree, inside));
    }
  }
  return made;
}

// named lists the base's files of the repository that match a name.
const named = (base, match) =>
  git(["ls-tree", "-r", "--name-only", "--full-tree", base]).split("\n").filter((path) => match(basename(path)));

// onAtBase answers whether the base's ESLint configuration holds a rule on for a
// path. With no configuration anywhere at the base it is ESLint's first day here
// and no rule was on; with one that ESLint does not find for the path, exit 2.
function onAtBase(base, path, rule) {
  const { folder, eslint } = checkout(base);
  let printed;
  try {
    printed = run(process.execPath, [eslint, "--print-config", path], folder);
  } catch (error) {
    if (!/find an eslint\.config|Could not find config file/.test(String(error.stderr))) {
      throw error;
    }
    const held = named(base, (name) => /^eslint\.config\.[cm]?[jt]s$/.test(name));
    if (held.length > 0) {
      throw new Error(`ESLint finds no configuration for ${path} at the merge base, which holds ${held.join(", ")}`);
    }
    return false;
  }
  const severity = [JSON.parse(printed || "{}").rules?.[rule] ?? 0].flat()[0];
  return severity !== 0 && severity !== "off";
}

// untouched says that a file is the base's own: what it holds was there before.
const untouched = (base, path) => at(base, path) !== null && git(["diff", "--name-only", base, "--", path]) === "";

try {
  const options = { file: { type: "string" }, old: { type: "string" }, new: { type: "string", multiple: true } };
  const { values, positionals } = parseArgs({ allowPositionals: true, options });
  const file = values.file ?? "eslint-suppressions.json";
  const [base] = positionals;
  if (!base) {
    throw new Error("name the merge base");
  }
  git(["rev-parse", "--verify", `${base}^{commit}`]);
  let held = values.old === undefined ? at(base, file) : git(["show", `${base}:${values.old}`]);
  if (held === null) {
    const names = [basename(file), "eslint-suppressions.json"];
    const elsewhere = named(base, (name) => names.includes(name));
    const top = git(["rev-parse", "--show-toplevel"]).trim();
    const gone = elsewhere.filter((path) => !existsSync(join(top, path)));
    if (gone.length > 0) {
      throw new Error(`no ${file} at the merge base, and ${gone.join(", ")} there is gone: give the old one as --old`);
    }
  }
  const present = here(file);
  const before = JSON.parse(held ?? "{}");
  const after = JSON.parse(present ?? "{}");
  const added = new Set(values.new ?? []);
  const found = [];
  if (held !== null && present === null) {
    found.push(`${file}: gone, and the merge base has it`);
  }
  const admitted = (path, rule) =>
    added.has(rule) && !before[path]?.[rule] && (!onAtBase(base, path, rule) || (held === null && untouched(base, path)));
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
} finally {
  if (made !== undefined) {
    if (existsSync(made.tree)) {
      git(["worktree", "remove", "--force", made.tree]);
    }
    rmSync(made.holder, { recursive: true, force: true });
  }
}
