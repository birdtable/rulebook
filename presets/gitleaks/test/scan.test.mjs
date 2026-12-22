// The preset run by gitleaks itself: a planted key fails and a clean tree passes.
// Every key is built at run time, so this file holds none.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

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
  const { run, first } = project();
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

test("an untracked key fails the history scan, which reads the working tree", () => {
  const { write, run } = project();
  write("local.env", key());
  assert.equal(run(["history"]).status, 1);
});

test("a range that cannot be resolved fails closed", () => {
  const { run, first } = project();
  for (const [base, head] of [["0".repeat(40), "HEAD"], ["no-such-branch", "HEAD"], [first, "gone"], ["--all", "HEAD"]]) {
    assert.equal(run(["range", base, head]).status, 2, base);
  }
  assert.equal(run(["range", first]).status, 2);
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
