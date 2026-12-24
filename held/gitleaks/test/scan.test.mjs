// The preset run by gitleaks itself: a planted key fails and a clean tree passes.
// Every key is built at run time, so this file holds none.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { overdue } from "../scan.mjs";

const scan = fileURLToPath(new URL("../scan.mjs", import.meta.url));
const preset = fileURLToPath(new URL("../preset.toml", import.meta.url));
const letters = (n) => randomBytes(96).toString("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, n);
const key = () => `token = "${["gh", "p_"].join("")}${letters(36)}"`;
const npm = (name, value) => `//registry.example.org/:${name}=${value}\n`;

function project() {
  const dir = mkdtempSync(join(tmpdir(), "gitleaks-preset-"));
  const git = (...args) => {
    const set = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.hooksPath=/dev/null"];
    return execFileSync("git", ["-C", dir, ...set, ...args], { encoding: "utf8" }).trim();
  };
  const write = (file, text) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), `${text}\n`);
  };
  const commit = (file, text) => {
    write(file, text);
    git("add", file);
    git("commit", "-qm", file);
    return git("rev-parse", "HEAD");
  };
  const run = (mode, config = preset) =>
    spawnSync(process.execPath, [scan, "--config", config, ...mode], { cwd: dir, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  const first = commit("README.md", "clean");
  return { dir, git, write, commit, run, first };
}

test("a clean project passes each scan", () => {
  const { commit, run, first } = project();
  commit("more.txt", "clean");
  for (const mode of [["staged"], ["history"], ["range", first, "HEAD"]]) {
    assert.equal(run(mode).status, 0, mode[0]);
  }
});

test("a staged key fails the commit scan, without its value", () => {
  const { git, write, run } = project();
  const line = key();
  write("config.ts", line);
  git("add", "config.ts");
  const found = run(["staged"]);
  assert.equal(found.status, 1);
  assert.match(found.stdout, /github-pat/);
  assert.match(found.stdout, /config\.ts/);
  assert.ok(!found.stdout.includes(line.split('"')[1]) && !found.stderr.includes(line.split('"')[1]));
});

test("a key removed again still fails the history and its range", () => {
  const { commit, run, first } = project();
  const added = commit("config.ts", key());
  commit("config.ts", "clean");
  assert.equal(run(["history"]).status, 1);
  assert.equal(run(["range", first, "HEAD"]).status, 1);
  assert.equal(run(["range", added, "HEAD"]).status, 0);
});

test("a key written only in a merge fails both scans after it is removed", () => {
  // Two branches, and the octopus merges of three and four.
  for (const count of [1, 2, 3]) {
    const { git, write, commit, run, first } = project();
    const branches = Array.from({ length: count }, (_, i) => `b${i}`);
    for (const branch of branches) {
      git("switch", "-qc", branch, "main");
      commit(branch, branch);
    }
    git("switch", "-q", "main");
    commit("main.txt", "main");
    git("merge", "--no-ff", "--no-commit", ...branches);
    write("config.ts", key());
    git("add", "config.ts");
    git("commit", "-qm", "merge");
    git("rm", "-q", "config.ts");
    git("commit", "-qm", "gone");
    assert.equal(run(["history"]).status, 1, `${count + 1} parents, history`);
    assert.equal(run(["range", first, "HEAD"]).status, 1, `${count + 1} parents, range`);
  }
});

test("a file the attributes call binary is scanned all the same", () => {
  for (const attribute of ["-diff", "binary"]) {
    const { git, write, commit, run, first } = project();
    commit(".gitattributes", `*.lock ${attribute}`);
    write("a.lock", key());
    git("add", "a.lock");
    assert.equal(run(["staged"]).status, 1, `${attribute}, staged`);
    git("commit", "-qm", "lock");
    commit("a.lock", "clean");
    assert.equal(run(["history"]).status, 1, `${attribute}, history`);
    assert.equal(run(["range", first, "HEAD"]).status, 1, `${attribute}, range`);
  }
});

test("main merged into a branch leaves an accepted finding accepted", () => {
  const { dir, git, commit, run } = project();
  git("switch", "-qc", "topic");
  const topic = commit("topic.txt", "topic");
  git("switch", "-q", "main");
  commit("config.ts", key());
  commit("config.ts", "clean");
  const baseline = join(mkdtempSync(join(tmpdir(), "gitleaks-baseline-")), "baseline.json");
  spawnSync("gitleaks", ["git", "--redact", "-c", preset, "-f", "json", "-r", baseline], { cwd: dir });
  const exit = { reason: "a key made for this test", owner: "t", expires: "9999-12-31" };
  writeFileSync(baseline, JSON.stringify(JSON.parse(readFileSync(baseline, "utf8")).map((found) => ({ ...found, ...exit }))));
  const accepted = (mode) => run(["--baseline", baseline, ...mode]).status;
  assert.equal(accepted(["history"]), 0, "before the merge");
  git("switch", "-q", "topic");
  git("merge", "-q", "--no-ff", "-m", "main", "main");
  assert.equal(accepted(["history"]), 0, "history");
  assert.equal(accepted(["range", topic, "HEAD"]), 0, "range");
});

test("a baseline entry passes with its exit and is red without it or past it", () => {
  const entry = { RuleID: "generic-api-key", File: "config.ts", StartLine: 1 };
  const exit = { reason: "ticket 1", owner: "team", expires: "2030-06-30" };
  assert.deepEqual(overdue([{ ...entry, ...exit }], "2030-06-30"), []);
  assert.match(overdue([{ ...entry, ...exit }], "2030-07-01")[0], /config\.ts":1: expired on 2030-06-30$/);
  assert.match(overdue([entry], "2030-01-01")[0], /no reason, owner, expires$/);
  assert.match(overdue([{ ...entry, ...exit, expires: "2030-02-31" }], "2030-01-01")[0], /not a day/);
  assert.throws(() => overdue({}, "2030-01-01"));
});

test("the pair of gates.exemptions.4: the bad baseline is red and the good one passes", () => {
  const pair = (side) => new URL(`../../../rulebook/pairs/gates.exemptions.4/1/${side}.json`, import.meta.url);
  const late = (side) => overdue(JSON.parse(readFileSync(pair(side), "utf8")), "2026-12-23");
  assert.match(late("bad")[0], /expired on 2025-01-31$/);
  assert.deepEqual(late("good"), []);
});

test("an expired baseline entry turns a clean project's scan red", () => {
  const { run } = project();
  const baseline = join(mkdtempSync(join(tmpdir(), "gitleaks-baseline-")), "baseline.json");
  const exit = { reason: "ticket 1", owner: "team", expires: "2000-01-01" };
  writeFileSync(baseline, JSON.stringify([{ RuleID: "generic-api-key", File: "config.ts", StartLine: 1, ...exit }]));
  const result = run(["--baseline", baseline, "staged"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /expired on 2000-01-01/);
});

test("a baseline that is not JSON ends 2 and repeats none of it", () => {
  const { run } = project();
  const baseline = join(mkdtempSync(join(tmpdir(), "gitleaks-baseline-")), "baseline.json");
  const planted = letters(36);
  writeFileSync(baseline, `[{"Secret": ${planted}}]`);
  const result = run(["--baseline", baseline, "staged"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /the baseline is not JSON/);
  assert.ok(!`${result.stdout}${result.stderr}`.includes(planted.slice(0, 6)));
});

test("a value of an entry starts no line of its own", () => {
  const [line] = overdue([{ RuleID: "a\n::error::b", File: "c", StartLine: "1\nd" }], "2030-01-01");
  assert.ok(!line.includes("\n"), line);
});

test("a git too old for the merge diff ends 2 and says which it needs", () => {
  const { dir, commit, first } = project();
  commit("more.txt", "clean");
  const shim = mkdtempSync(join(tmpdir(), "old-git-"));
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  writeFileSync(join(shim, "git"), `#!/bin/sh\n[ "$1" = version ] && echo "git version 2.35.0" && exit 0\nexec ${real} "$@"\n`);
  chmodSync(join(shim, "git"), 0o755);
  const env = { ...process.env, PATH: `${shim}:${process.env.PATH}` };
  for (const mode of [["history"], ["range", first, "HEAD"]]) {
    const done = spawnSync(process.execPath, [scan, "--config", preset, ...mode], { cwd: dir, env, encoding: "utf8" });
    assert.equal(done.status, 2, mode[0]);
    assert.match(done.stderr, /2\.36/);
  }
});

test("a file of the working tree that cannot be read ends 2", { skip: process.getuid?.() === 0 }, () => {
  const { dir, write, run } = project();
  write("closed.txt", "clean");
  chmodSync(join(dir, "closed.txt"), 0);
  assert.equal(run(["history"]).status, 2);
});

test("an untracked key fails the history scan, which reads the working tree", () => {
  const { write, run } = project();
  write("local.env", key());
  assert.equal(run(["history"]).status, 1);
});

// A lock file that holds a token in a resolved address, one of the paths
// gitleaks's default rules never read.
const lock = () => `{ "resolved": "https://registry.example.org/a.tgz?t=${["gh", "p_"].join("")}${letters(36)}" }`;

test("a token in a lock file fails each scan, which names the file", () => {
  const staged = project();
  staged.write("app/package-lock.json", lock());
  staged.git("add", "app/package-lock.json");
  const found = staged.run(["staged"]);
  assert.equal(found.status, 1);
  assert.match(found.stdout, /lock file "app\/package-lock\.json" as staged:/);
  assert.match(found.stdout, /github-pat/);

  const { commit, run, first } = project();
  const added = commit("pnpm-lock.yaml", lock());
  commit("pnpm-lock.yaml", "clean");
  for (const mode of [["history"], ["range", first, "HEAD"]]) {
    const done = run(mode);
    assert.equal(done.status, 1, mode[0]);
    assert.ok(done.stdout.includes(`lock file "pnpm-lock.yaml" at ${added}:`), mode[0]);
  }
  assert.equal(run(["range", added, "HEAD"]).status, 0);

  const untracked = project();
  untracked.write(".gitignore", "yarn.lock");
  untracked.write("yarn.lock", lock());
  const left = untracked.run(["history"]);
  assert.equal(left.status, 1);
  assert.match(left.stdout, /lock file "yarn\.lock" in the working tree:/);
});

test("a lock file under a vendor folder gitleaks does not name is read", () => {
  const { commit, run } = project();
  commit("web/vendor/bundle/yarn.lock", lock());
  assert.equal(run(["history"]).status, 0);
  commit("web/vendor/acme/yarn.lock", lock());
  const found = run(["history"]);
  assert.equal(found.status, 1);
  assert.match(found.stdout, /lock file "web\/vendor\/acme\/yarn\.lock"/);
});

test("a project accepts a finding in a lock file by a config regex", () => {
  const { commit, write, run } = project();
  const text = lock();
  commit("package-lock.json", text);
  const token = text.slice(text.indexOf("?t=") + 3, text.lastIndexOf('"'));
  write("own.toml", `[extend]\npath = ${JSON.stringify(preset)}\n\n[[allowlists]]\nregexes = ['''^${token}$''']`);
  assert.equal(run(["history"]).status, 1);
  assert.equal(run(["history"], "own.toml").status, 0);
});

test("real lock files pass whole", () => {
  const { commit, run } = project();
  for (const [name, from] of [
    ["a", "../../astro/package-lock.json"],
    ["b", "../../../checkers/eslint-plugin/package-lock.json"],
    ["c", "../../../.github/ci/pairs-tools/package-lock.json"],
    ["d", "../../../.github/ci/prove-tools/package-lock.json"],
  ]) {
    commit(`${name}/package-lock.json`, readFileSync(new URL(from, import.meta.url), "utf8"));
  }
  commit("pnpm-lock.yaml", readFileSync(new URL("testdata/pnpm-lock.yaml", import.meta.url), "utf8"));
  const found = run(["history"]);
  assert.equal(found.status, 0, found.stdout);
});

test("a range that cannot be resolved fails closed", () => {
  const { run, first } = project();
  for (const [base, head] of [["0".repeat(40), "HEAD"], ["no-such-branch", "HEAD"], [first, "gone"], ["--all", "HEAD"]]) {
    assert.equal(run(["range", base, head]).status, 2, base);
  }
  assert.equal(run(["range", first]).status, 2);
});

test("a range that holds no commit fails closed", () => {
  const { run, first } = project();
  assert.equal(run(["range", first, first]).status, 2);
  // The ends the wrong way round hold no commit either.
  assert.equal(run(["range", "HEAD", first]).status, 2);
});

test("a shallow clone cannot pass the history scan", () => {
  const { dir, commit, git } = project();
  commit("a.txt", "clean");
  const clone = join(mkdtempSync(join(tmpdir(), "gitleaks-shallow-")), "clone");
  git("clone", "-q", "--depth", "1", `file://${dir}`, clone);
  const found = spawnSync(process.execPath, [scan, "--config", preset, "history"], { cwd: clone });
  assert.equal(found.status, 2);
});

test("an allow comment and an ignore file silence nothing", () => {
  const { commit, write, run } = project();
  const sha = commit("config.ts", `${key()} // gitleaks:allow`);
  assert.equal(run(["history"]).status, 1);
  write(".gitleaksignore", `${sha}:config.ts:github-pat:1`);
  assert.equal(run(["history"]).status, 2);
});

test("a literal package-manager token fails and a variable's name passes", () => {
  for (const [file, text] of [
    [".npmrc", npm("_authToken", randomUUID())],
    ["app/.npmrc", npm("_authToken", "written-in-the-file")],
    [".yarnrc.yml", `npmAuthToken: "${letters(32)}"`],
    [".yarnrc", `"//registry.example.org/:_authToken" "${letters(32)}"`],
  ]) {
    const { commit, run } = project();
    commit(file, text);
    const found = run(["history"]);
    assert.equal(found.status, 1, text);
    assert.match(found.stdout, /package-manager-auth-token/);
  }
  const { commit, run } = project();
  commit(".npmrc", npm("_authToken", "${NPM_TOKEN}"));
  commit(".yarnrc.yml", 'npmAuthToken: "${NPM_TOKEN}"');
  assert.equal(run(["history"]).status, 0);
});

test("the documentation example keys pass, and a project adds its own paths", () => {
  const { commit, write, run } = project();
  commit("docs.md", `aws_secret_access_key = "wJalrXUtnFEMI/K7MDENG/bPxRfiCY${"EXAMPLE"}KEY"`);
  assert.equal(run(["history"]).status, 0);
  commit("fixtures/key.txt", key());
  assert.equal(run(["history"]).status, 1);
  write("own.toml", `[extend]\npath = ${JSON.stringify(preset)}\n\n[[allowlists]]\npaths = ['''^fixtures/''']`);
  assert.equal(run(["history"], "own.toml").status, 0);
});

test("a config that cannot be loaded, and no mode, end 2", () => {
  const { run } = project();
  assert.equal(run(["history"], "missing.toml").status, 2);
  assert.equal(run([]).status, 2);
});

// Built at run time, so no line of this file reads as a key.
const privateKey = () => {
  const mark = (end) => `-----${end} RSA ${["PRIVATE", "KEY"].join(" ")}-----`;
  return `${mark("BEGIN")}\n${letters(64)}\n${letters(64)}\n${mark("END")}`;
};

test("a private key in a tracked file the default rules pass over fails each scan", () => {
  const files = ["assets/logo.svg", "vendor/github.com/x/y/testdata/id", "node_modules/x/id", "go.sum"];
  for (const file of [...files, "web/vendor/bundle/yarn.lock", ".gitleaks.toml"]) {
    const { git, write, commit, run, first } = project();
    write(file, privateKey());
    git("add", "-f", file);
    const staged = run(["staged"]);
    assert.equal(staged.status, 1, `${file}, staged: ${staged.stderr}`);
    assert.match(staged.stdout, /private-key/);
    assert.ok(staged.stdout.includes(` ${JSON.stringify(file)} as staged:`), staged.stdout);
    git("commit", "-qm", "key");
    assert.equal(run(["range", first, "HEAD"]).status, 1, `${file}, range`);
    commit("README.md", "still clean");
    const tree = run(["history"]);
    assert.equal(tree.status, 1, `${file}, history: ${tree.stderr}`);
    assert.ok(tree.stdout.includes(` ${JSON.stringify(file)} in the working tree:`), tree.stdout);
  }
});

test("a key committed in a passed-over file and taken out again is red in history", () => {
  const { commit, run } = project();
  const added = commit("go.sum", privateKey());
  commit("go.sum", "clean");
  const found = run(["history"]);
  assert.equal(found.status, 1);
  assert.ok(found.stdout.includes(`file "go.sum" at ${added}:`), found.stdout);
});

test("an ordinary go.sum line, and a token outside a lock file on the list, pass", () => {
  const { commit, run } = project();
  commit("go.sum", `example.org/secret-token v1.0.0 h1:${randomBytes(32).toString("base64")}`);
  commit("node_modules/x/config.js", key());
  const done = run(["history"]);
  assert.equal(done.status, 0, done.stdout);
});

test("a config without the private-key rule ends 2 where such a file is read", () => {
  const { write, commit, run } = project();
  commit("go.sum", "clean");
  write("own.toml", `[[rules]]\nid = "only"\nregex = '''made-up-nothing'''`);
  const done = run(["history"], "own.toml");
  assert.equal(done.status, 2, done.stderr);
  assert.match(done.stderr, /private-key/);
});

test("a binary among the passed-over files is named, in one line, and passes", () => {
  const { dir, git, run } = project();
  for (const file of ["a.png", "b.pdf"]) {
    writeFileSync(join(dir, file), Buffer.from([1, 0, 2]));
    git("add", file);
  }
  const staged = run(["staged"]);
  assert.equal(staged.status, 0, staged.stderr);
  assert.match(staged.stderr, /^not read, binary or archive: "a\.png", "b\.pdf"$/m);
});
