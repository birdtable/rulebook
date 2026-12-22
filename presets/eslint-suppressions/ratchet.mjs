// ESLint's bulk suppressions record a count per file and rule, and a suppressed
// file may still grow. This holds both against the merge base: no count rises,
// no entry is added, and no file with an entry has more lines than it had.
//
//   node ratchet.mjs "$(git merge-base HEAD origin/main)" [--file <path>] [--old <path>]
//     [--config <path>] [--new <rule>]...
//
// --file is where the suppressions lie, eslint-suppressions.json unless ESLint
// is given another --suppressions-location; --old is where it lay at the merge
// base, from the repository's top, when that was another place. --config is the
// configuration ESLint is given, when it does not find one by itself. --new names a rule the change
// switches on: its entries may be added while the base has it off for that file,
// and, while the base has no suppressions file, for a file the change leaves be.
// Run from the folder ESLint runs in.
// Exit 0 with no finding, 1 with findings, 2 when the base cannot be read.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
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

// standing lists the files git holds and the tree still has, from the top, by
// their exact names: a file system that folds case answers for other names too.
const paths = (args) => git(args).split("\0").filter(Boolean);
const standing = (top) => {
  const deleted = new Set(paths(["-C", top, "ls-files", "-z", "--deleted"]));
  return new Set(paths(["-C", top, "ls-files", "-z"]).filter((path) => !deleted.has(path)));
};

// mirror makes an installed folder anew, entry by entry. A package of the
// repository links to its folder in the base's tree, and its own packages are
// made the same way, so what the configuration imports from it is the base's.
// One the base lacks is left out.
function mirror(from, to, top, tree, links) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const source = join(from, name);
    if (!statSync(source, { throwIfNoEntry: false })?.isDirectory()) {
      continue;
    }
    if (name.startsWith("@")) {
      mirror(source, join(to, name), top, tree, links);
      continue;
    }
    const real = realpathSync(source);
    const inside = relative(top, real);
    const own = !inside.startsWith("..") && !isAbsolute(inside) && !inside.split(sep).includes("node_modules");
    const target = own ? join(tree, inside) : real;
    if (!existsSync(target)) {
      continue;
    }
    // A junction needs no right to make links on Windows; elsewhere the type is not read.
    symlinkSync(target, join(to, name), "junction");
    links.push(join(to, name));
    const [installed, anew] = [join(real, "node_modules"), join(target, "node_modules")];
    if (own && existsSync(installed) && !existsSync(anew)) {
      mirror(installed, anew, top, tree, links);
    }
  }
}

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
  // The real path: git records it, and finds the worktree again by no other.
  const holder = realpathSync(mkdtempSync(join(tmpdir(), "ratchet-base-")));
  const tree = join(holder, "tree");
  made = { holder, tree, folder: join(tree, prefix), eslint: resolve("node_modules/eslint/bin/eslint.js"), links: [] };
  git(["worktree", "add", "--quiet", "--detach", tree, base]);
  mkdirSync(made.folder, { recursive: true });
  const parts = prefix.split("/").filter(Boolean);
  for (let depth = 0; depth <= parts.length; depth++) {
    const inside = join(...parts.slice(0, depth), "node_modules");
    if (existsSync(join(top, inside)) && !existsSync(join(tree, inside))) {
      mirror(join(top, inside), join(tree, inside), realpathSync(top), tree, made.links);
    }
  }
  return made;
}

// named lists the base's files of the repository that match a name.
const named = (base, match) =>
  paths(["ls-tree", "-r", "-z", "--name-only", "--full-tree", base]).filter((path) => match(basename(path)));

// namesESLint says whether a manifest of the base depends on ESLint or runs it.
const namesESLint = (base) =>
  named(base, (name) => name === "package.json").some((path) => {
    let manifest;
    try {
      manifest = JSON.parse(git(["show", `${base}:${path}`]));
    } catch (error) {
      throw new Error(`${path} at the merge base does not parse: ${error.message}`);
    }
    const sections = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
    return (
      sections.some((section) => manifest?.[section]?.eslint !== undefined) ||
      Object.values(manifest?.scripts ?? {}).some((script) => /\beslint\b/.test(script))
    );
  });

// onAtBase answers whether the base's ESLint configuration holds a rule on for a
// path. A base with no configuration anywhere, and no manifest that names ESLint,
// is ESLint's first day here and no rule was on. Where ESLint does not find the
// configuration of a base that has one or may have one, exit 2.
function onAtBase(base, path, rule, config) {
  const { folder, eslint } = checkout(base);
  let printed;
  try {
    const given = config === undefined ? [] : ["--config", config];
    printed = run(process.execPath, [eslint, ...given, "--print-config", path], folder);
  } catch (error) {
    if (config !== undefined || !/find an eslint\.config|Could not find config file/.test(String(error.stderr))) {
      throw error;
    }
    const held = named(base, (name) => /^eslint\.config\.[cm]?[jt]s$/.test(name));
    if (held.length > 0) {
      throw new Error(`ESLint finds no configuration for ${path} at the merge base, which holds ${held.join(", ")}`);
    }
    const old = named(base, (name) => /^\.eslintrc(\.|$)/.test(name));
    if (old.length > 0) {
      throw new Error(`the merge base holds ${old.join(", ")} and this ratchet reads flat configurations only`);
    }
    if (namesESLint(base)) {
      throw new Error(`no configuration for ${path} at the merge base, which names eslint: name it with --config`);
    }
    return false;
  }
  // ESLint prints undefined for a file the configuration does not lint.
  if (printed.trim() === "undefined") {
    return false;
  }
  const severity = [JSON.parse(printed || "{}").rules?.[rule] ?? 0].flat()[0];
  return severity !== 0 && severity !== "off";
}

// untouched says that a file is the base's own: what it holds was there before.
const untouched = (base, path) => at(base, path) !== null && git(["diff", "--name-only", base, "--", path]) === "";

try {
  const text = { type: "string" };
  const options = { file: text, old: text, config: text, new: { ...text, multiple: true } };
  const { values, positionals } = parseArgs({ allowPositionals: true, options });
  const file = values.file ?? "eslint-suppressions.json";
  const [base] = positionals;
  if (!base) {
    throw new Error("name the merge base");
  }
  git(["rev-parse", "--verify", `${base}^{commit}`]);
  if (values.config !== undefined && at(base, values.config) === null) {
    throw new Error(`no ${values.config} at the merge base`);
  }
  let held = values.old === undefined ? at(base, file) : git(["show", `${base}:${values.old}`]);
  if (held === null) {
    const names = [basename(file), "eslint-suppressions.json"];
    const elsewhere = named(base, (name) => names.includes(name));
    const top = git(["rev-parse", "--show-toplevel"]).trim();
    const stands = standing(top);
    const gone = elsewhere.filter((path) => !stands.has(path));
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
    added.has(rule) && !before[path]?.[rule] && ((held === null && untouched(base, path)) || !onAtBase(base, path, rule, values.config));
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
    try {
      // The links go first, by Node, which does not follow one; git never meets them.
      for (const link of made.links) {
        rmSync(link, { force: true, recursive: true });
      }
      if (existsSync(made.tree)) {
        git(["worktree", "remove", "--force", made.tree]);
      }
      rmSync(made.holder, { recursive: true, force: true });
    } catch (error) {
      // Never exit 1, which says there are findings.
      console.error(`ratchet: cleaning up ${made.holder}: ${error.message}`);
      if (process.exitCode !== 0) {
        process.exitCode = 2;
      }
    }
  }
}
