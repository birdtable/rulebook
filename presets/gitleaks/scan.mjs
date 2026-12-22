// Runs gitleaks the one way the preset means it, and fails closed. gitleaks 8.30.1
// itself ends 0 on a range git cannot resolve, having scanned nothing.
//
//   node scan.mjs --config <file> [--baseline <file>] staged
//   node scan.mjs --config <file> [--baseline <file>] history
//   node scan.mjs --config <file> [--baseline <file>] range <base> <head>
//
// staged is the commit hook's scan. history is every commit and the working tree
// as it is, for the push gate and a land tier. range is the commits a push or a
// pull request brings. Exit 0 with no finding, 1 with findings, 2 when the scan
// could not run whole.
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

function git(args) {
  const run = spawnSync("git", args, { encoding: "utf8" });
  if (run.status !== 0) {
    throw new Error(`git ${args.join(" ")}: ${(run.stderr || String(run.error)).trim()}`);
  }
  return run.stdout.trim();
}

const commit = (name) => git(["rev-parse", "--verify", "--end-of-options", `${name}^{commit}`]);

// logs answers the history scans of revisions. git log prints no diff for a merge
// unless told to, and prints none for a file the attributes call binary. remerge
// shows what a merge itself changed, but only of two parents, so the merges of
// more are read a second time against their first parent. Options given to
// gitleaks replace its own.
function logs(revisions) {
  const [, major, minor] = git(["version"]).match(/(\d+)\.(\d+)/);
  if (Number(major) < 2 || (Number(major) === 2 && Number(minor) < 36)) {
    throw new Error(`git ${major}.${minor} cannot show what a merge changed: this scan needs git 2.36 or newer`);
  }
  return ["--diff-merges=remerge", "--diff-merges=first-parent --min-parents=3"].map((merges) => [
    "git",
    `--log-opts=--text --no-textconv ${merges} ${revisions}`,
  ]);
}

// scans answers the gitleaks commands one mode runs.
function scans(mode, ends) {
  if (mode === "staged" && ends.length === 0) {
    return [["git", "--pre-commit", "--staged"]];
  }
  if (mode === "history" && ends.length === 0) {
    if (git(["rev-parse", "--is-shallow-repository"]) !== "false") {
      throw new Error("this clone is shallow, so its history cannot be scanned whole");
    }
    return [...logs("--full-history --all"), ["dir", "."]];
  }
  if (mode === "range" && ends.length === 2) {
    return logs(`${commit(ends[0])}..${commit(ends[1])}`);
  }
  throw new Error("name one of: staged, history, range <base> <head>");
}

function main(args) {
  try {
    const { values, positionals } = parseArgs({
      args,
      options: { config: { type: "string" }, baseline: { type: "string" } },
      allowPositionals: true,
    });
    if (values.config === undefined) {
      throw new Error("--config is missing");
    }
    const flags = ["--config", resolve(values.config)];
    if (values.baseline !== undefined) {
      flags.push("--baseline-path", resolve(values.baseline));
    }
    flags.push("--redact", "--ignore-gitleaks-allow", "--no-banner", "--no-color", "--verbose", "--exit-code", "3");
    process.chdir(git(["rev-parse", "--show-toplevel"]));
    // gitleaks reads this file wherever it is pointed, and it silences findings.
    if (existsSync(join(".", ".gitleaksignore"))) {
      throw new Error(".gitleaksignore is not read here: an exception goes in the baseline file or the config");
    }
    // No attribute hides a staged file: they are read from the empty tree (git 2.41 or newer).
    const empty = spawnSync("git", ["hash-object", "-t", "tree", "--stdin"], { input: "", encoding: "utf8" });
    const env = { ...process.env, GIT_ATTR_SOURCE: empty.stdout.trim() };
    let found = false;
    for (const scan of scans(positionals[0], positionals.slice(1))) {
      const run = spawnSync("gitleaks", [...scan, ...flags], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        env: positionals[0] === "staged" ? env : process.env,
      });
      process.stdout.write(run.stdout ?? "");
      process.stderr.write(run.stderr ?? "");
      // An error line, or a file it was refused, means part of the input went unread.
      if (run.error !== undefined || (run.status !== 0 && run.status !== 3) || /\b(ERR|FTL)\b|permission denied/i.test(run.stderr)) {
        throw new Error(`gitleaks ${scan[0]} could not scan: ${run.error?.message ?? `exit ${run.status}`}`);
      }
      found ||= run.status === 3;
    }
    return found ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    return 2;
  }
}

// Node resolves symlinks in import.meta.url and leaves them in argv, so both are
// compared resolved: unequal, the command would exit 0 having scanned nothing.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
