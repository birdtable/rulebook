// Holds a byte budget to the one at the merge base: no limit rises, no entry
// goes, and how an entry is measured does not change.
//
//   node shrinks.mjs "$(git merge-base HEAD origin/main)" [<old path>]
//
// Run in the folder of .size-limit.json. A base that has no budget yet holds
// nothing; one that has it in another folder is exit 2 until that path is
// given, from the repository's top. Exit 0 with no finding, 1 with findings, 2 when the base or a
// budget cannot be read.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const file = ".size-limit.json";

const git = (args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 2 ** 28, stdio: ["ignore", "pipe", "pipe"] });

// standing lists the files git holds and the tree still has, from the top, by
// their exact names: a file system that folds case answers for other names too.
const paths = (args) => git(args).split("\0").filter(Boolean);
const standing = (top) => {
  const deleted = new Set(paths(["-C", top, "ls-files", "-z", "--deleted"]));
  return new Set(paths(["-C", top, "ls-files", "-z"]).filter((path) => !deleted.has(path)));
};

const units = { b: 1, kb: 1e3, mb: 1e6, kib: 1024, mib: 1024 ** 2 };

function bytes(entry) {
  const found = /^\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*$/i.exec(entry.limit ?? "");
  const unit = units[found?.[2].toLowerCase()];
  if (unit === undefined) {
    throw new Error(`${entry.name} has no byte limit: ${entry.limit}`);
  }
  return Number(found[1]) * unit;
}

// check answers each finding as one line; none means the budget only shrank.
export function check(before, after) {
  const findings = [];
  const now = new Map();
  for (const entry of after) {
    bytes(entry);
    if (now.has(entry.name)) {
      findings.push(`${entry.name} is given twice`);
    }
    now.set(entry.name, entry);
  }
  for (const { limit, ...measured } of before) {
    const { limit: raised, ...still } = now.get(measured.name) ?? {};
    if (raised === undefined) {
      findings.push(`${measured.name} is gone from the budget`);
    } else if (!isDeepStrictEqual(still, measured)) {
      findings.push(`${measured.name} is measured another way than at the merge base`);
    } else if (bytes({ limit: raised }) > bytes({ name: measured.name, limit })) {
      findings.push(`${measured.name} rose from ${limit} to ${raised}: a budget only shrinks`);
    }
  }
  return findings;
}

const list = (text) => {
  const budget = JSON.parse(text);
  if (!Array.isArray(budget)) {
    throw new Error(`${file} is not a list`);
  }
  return budget;
};

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const [base, old] = process.argv.slice(2);
    if (!base) {
      throw new Error("name the merge base");
    }
    git(["rev-parse", "--verify", `${base}^{commit}`]);
    const held = git(["ls-tree", "--name-only", base, "--", file]) !== "";
    let before = [];
    if (old !== undefined) {
      before = list(git(["show", `${base}:${old}`]));
    } else if (held) {
      before = list(git(["show", `${base}:./${file}`]));
    } else {
      const all = paths(["ls-tree", "-r", "-z", "--name-only", "--full-tree", base]);
      const stands = standing(git(["rev-parse", "--show-toplevel"]).trim());
      // A sibling that still stands is another package's own.
      const gone = all.filter((path) => path.split("/").at(-1) === file && !stands.has(path));
      if (gone.length > 0) {
        throw new Error(`no ${file} here at the merge base, and ${gone.join(", ")} there is gone: give the old path`);
      }
    }
    const findings = check(before, list(readFileSync(file, "utf8")));
    if ("size-limit" in JSON.parse(readFileSync("package.json", "utf8"))) {
      findings.push(`package.json holds a size-limit key: the budget lies in ${file} alone`);
    }
    for (const line of findings) {
      console.log(line);
    }
    process.exitCode = findings.length === 0 ? 0 : 1;
  } catch (error) {
    console.error(`shrinks: ${error.message}`);
    process.exitCode = 2;
  }
}
