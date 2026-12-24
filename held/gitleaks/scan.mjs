// Runs gitleaks the one way the preset means it, and fails closed. gitleaks 8.30.1
// itself ends 0 on a range git cannot resolve, having scanned nothing.
//
//   node scan.mjs --config <file> [--baseline <file>] staged
//   node scan.mjs --config <file> [--baseline <file>] history
//   node scan.mjs --config <file> [--baseline <file>] range <base> <head>
//
// staged is the commit hook's scan. history is every commit and the working tree
// as it is, for the push gate and a land tier. range is the commits a push or a
// pull request brings. gitleaks's default rules never read some files by their
// path, so each scan also hands those it covers to gitleaks on standard input, one
// run a file and revision: a lock file for every rule, any other tracked one for a
// private key alone. A binary one is named instead. Exit 0 with no finding, 1 with findings, 2 when the scan could not run
// whole.
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

function gitBytes(args) {
  const run = spawnSync("git", args, { maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) {
    throw new Error(`git ${args.join(" ")}: ${(run.error?.message ?? String(run.stderr)).trim()}`);
  }
  return run.stdout;
}

const git = (args) => gitBytes(args).toString("utf8").trim();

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
    const range = `${commit(ends[0])}..${commit(ends[1])}`;
    if (git(["rev-list", "--count", range]) === "0") {
      throw new Error("the range holds no commit, so nothing would be scanned");
    }
    return logs(range);
  }
  throw new Error("name one of: staged, history, range <base> <head>");
}

// lockFile says whether the file is a lock file that is read even where git does
// not track it. node_modules and the vendor trees gitleaks names are passed over
// there; every other vendor folder is read.
const lockName = (path) =>
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|deno\.lock|Pipfile\.lock|poetry\.lock|gradle\.lockfile)$/.test(path);
const lockFile = (path) =>
  lockName(path) && !/(^|\/)(node_modules|vendor\/(github\.com|golang\.org\/x|google\.golang\.org|gopkg\.in|istio\.io|k8s\.io|sigs\.k8s\.io|bundle|ruby))\//.test(path);

// The paths gitleaks 8.30.1's default rules never read, from the allowlist of its
// config/gitleaks.toml. A new gitleaks pin reads that list again.
const defaultPaths = [
  /gitleaks\.toml/,
  /\.(?:bmp|gif|jpe?g|png|svg|tiff?)$/i,
  /\.(?:eot|[ot]tf|woff2?)$/i,
  /\.(?:docx?|xlsx?|pdf|bin|socket|vsidx|v2|suo|wsuo|.dll|pdb|exe|gltf)$/i,
  /go\.(?:mod|sum|work(?:\.sum)?)$/,
  /(?:^|\/)vendor\/modules\.txt$/,
  /(?:^|\/)vendor\/(?:github\.com|golang\.org\/x|google\.golang\.org|gopkg\.in|istio\.io|k8s\.io|sigs\.k8s\.io)(?:\/.*)?$/,
  /(?:^|\/)gradlew(?:\.bat)?$/,
  /(?:^|\/)gradle\.lockfile$/,
  /(?:^|\/)mvnw(?:\.cmd)?$/,
  /(?:^|\/)\.mvn\/wrapper\/MavenWrapperDownloader\.java$/,
  /(?:^|\/)node_modules(?:\/.*)?$/,
  /(?:^|\/)(?:deno\.lock|npm-shrinkwrap\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/,
  /(?:^|\/)bower_components(?:\/.*)?$/,
  /(?:^|\/)(?:angular|bootstrap|jquery(?:-?ui)?|plotly|swagger-?ui)[a-zA-Z0-9.-]*(?:\.min)?\.js(?:\.map)?$/,
  /(?:^|\/)javascript\.json$/,
  /(?:^|\/)(?:Pipfile|poetry)\.lock$/,
  /(?:^|\/)(?:v?env|virtualenv)\/lib(?:64)?(?:\/.*)?$/i,
  /(?:^|\/)(?:lib(?:64)?\/python[23](?:\.\d{1,2})+|python\/[23](?:\.\d{1,2})+\/lib(?:64)?)(?:\/.*)?$/i,
  /(?:^|\/)[a-z0-9_.]+-[0-9.]+\.dist-info(?:\/.+)?$/i,
  /(?:^|\/)vendor\/(?:bundle|ruby)(?:\/.*?)?$/,
  /\.gem$/,
  /verification-metadata\.xml/,
  /Database.refactorlog/,
];

const passedOver = (path) => defaultPaths.some((pattern) => pattern.test(path));

// changed reads a NUL-separated raw diff and answers the passed-over files it writes,
// each as the blob it becomes and the commit that made it, when one is printed.
function changed(raw) {
  const tokens = raw.split("\0");
  const found = [];
  let commit;
  for (let i = 0; i < tokens.length; i++) {
    for (const part of tokens[i].split("\n")) {
      if (/^[0-9a-f]{40,64}$/.test(part)) {
        commit = part;
      } else if (part.startsWith(":")) {
        const [, mode, , blob] = part.split(" ");
        const path = tokens[++i];
        if (mode.startsWith("100") && passedOver(path)) {
          found.push({ path, blob, commit });
        }
      }
    }
  }
  return found;
}

// passedContents answers what one mode reads of the passed-over files: a heading
// to print, the path and the bytes. A file's content is read once, under the oldest commit with it.
function* passedContents(mode, ends) {
  const raw = ["--raw", "-z", "--no-abbrev", "--no-renames", "--no-color"];
  let entries;
  if (mode === "staged") {
    entries = changed(git(["diff", "--cached", ...raw]));
  } else {
    const revisions = mode === "history" ? ["--full-history", "--all"] : [`${commit(ends[0])}..${commit(ends[1])}`];
    const log = ["log", "--reverse", "--root", "--no-show-signature", "--diff-merges=first-parent", "--format=%H"];
    entries = changed(git([...log, ...raw, ...revisions]));
  }
  const seen = new Set();
  for (const { path, blob, commit: at } of entries) {
    if (!seen.has(`${blob} ${path}`)) {
      seen.add(`${blob} ${path}`);
      yield [heading(path, at === undefined ? "as staged" : `at ${at}`), path, gitBytes(["cat-file", "blob", blob])];
    }
  }
  if (mode !== "history") {
    return;
  }
  // Every tracked file of the working tree, and every lock file, ignored ones too.
  // git names a repository inside it, a submodule or not, as one entry, so unlike
  // the dir scan this reads no file there. A name is kept as its bytes, read as
  // latin1, since one that is no UTF-8 would name no file.
  const listed = (which) => gitBytes(["ls-files", "-z", which]).toString("latin1").split("\0");
  const text = (name) => Buffer.from(name, "latin1").toString("utf8");
  const tracked = listed("--cached").filter((name) => passedOver(text(name)));
  for (const name of new Set([...tracked, ...listed("--others").filter((other) => lockFile(text(other)))])) {
    const file = Buffer.from(name, "latin1");
    if (lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
      yield [heading(text(name), "in the working tree"), text(name), readFileSync(file)];
    }
  }
}

const heading = (path, where) => `${lockName(path) ? "lock file" : "file"} ${JSON.stringify(path)} ${where}:`;

const isDay = (text) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);

// overdue reads the baseline and answers a line for each entry without its
// recorded exit (gates.exemptions.4) or past it. An entry is a finding of a
// gitleaks report with reason, owner and expires added; gitleaks passes over the
// three. No line repeats a value of the entry's match.
export function overdue(baseline, today) {
  if (!Array.isArray(baseline)) {
    throw new Error("the baseline is not a gitleaks JSON report");
  }
  return baseline.flatMap((entry) => {
    // Quoted, so no value of the file starts a line of its own in a CI log.
    const [rule, file, line] = [entry?.RuleID, entry?.File, entry?.StartLine].map((value) => JSON.stringify(value));
    const at = `baseline entry ${rule} ${file}:${line}`;
    const missing = ["reason", "owner", "expires"].filter((key) => typeof entry?.[key] !== "string" || entry[key].trim() === "");
    if (missing.length > 0) {
      return [`${at}: no ${missing.join(", ")}`];
    }
    if (!isDay(entry.expires)) {
      return [`${at}: expires is not a day as YYYY-MM-DD`];
    }
    return entry.expires < today ? [`${at}: expired on ${entry.expires}`] : [];
  });
}

// parsed reads the baseline. Node's parse error quotes the text around the fault,
// which in a report made without --redact is the secret, so it is not passed on.
function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("the baseline is not JSON");
  }
}

// gitleaks runs one scan and answers whether it found anything, printing the
// heading above what it found.
function gitleaks(args, options, heading) {
  const run = spawnSync("gitleaks", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  if (run.status === 3 && heading !== undefined) {
    process.stdout.write(`${heading}\n`);
  }
  process.stdout.write(run.stdout ?? "");
  process.stderr.write(run.stderr ?? "");
  // An error line, or a file it was refused, means part of the input went unread.
  if (run.error !== undefined || (run.status !== 0 && run.status !== 3) || /\b(ERR|FTL)\b|permission denied/i.test(run.stderr)) {
    throw new Error(`gitleaks ${args[0]} could not scan: ${run.error?.message ?? `exit ${run.status}`}`);
  }
  return run.status === 3;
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
    let late = [];
    if (values.baseline !== undefined) {
      const today = new Date().toISOString().slice(0, 10);
      late = overdue(parsed(readFileSync(values.baseline, "utf8")), today);
      for (const line of late) {
        console.error(line);
      }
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
    let found = late.length > 0;
    const [mode, ...ends] = positionals;
    for (const scan of scans(mode, ends)) {
      found = gitleaks([...scan, ...flags], { env: mode === "staged" ? env : process.env }) || found;
    }
    const unread = new Set();
    for (const [above, path, input] of passedContents(mode, ends)) {
      // A zero byte marks a binary file or an archive, which this way cannot read.
      if (input.includes(0)) {
        unread.add(JSON.stringify(path));
      } else {
        // With a config that lacks the rule gitleaks ends on an error, so this ends 2.
        const only = lockFile(path) ? [] : ["--enable-rule", "private-key"];
        found = gitleaks(["stdin", ...flags, ...only], { input }, above) || found;
      }
    }
    if (unread.size > 0) {
      console.error(`not read, binary or archive: ${[...unread].join(", ")}`);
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
