// Plants one fault at a time on a small built folder, and runs the pinned
// size-limit and the ratchet on it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../shrinks.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const preset = JSON.parse(readFileSync(here("../.size-limit.json"), "utf8"));

function measured(budget, manifest = {}, args = ["--config", ".size-limit.json"]) {
  const at = mkdtempSync(join(tmpdir(), "size-limit-preset-"));
  mkdirSync(join(at, "dist"));
  writeFileSync(join(at, "dist/app.js"), "export const a = 1;\n".repeat(50));
  const devDependencies = { "size-limit": "14.3.0", "@size-limit/file": "14.3.0" };
  writeFileSync(join(at, "package.json"), JSON.stringify({ devDependencies, ...manifest }));
  writeFileSync(join(at, ".size-limit.json"), JSON.stringify(budget));
  symlinkSync(here("../node_modules"), join(at, "node_modules"));
  const out = spawnSync(process.execPath, [here("../node_modules/size-limit/bin.js"), ...args], { cwd: at, encoding: "utf8" });
  return { status: out.status, said: out.stdout + out.stderr };
}

const script = { name: "script", path: "dist/**/*.js", limit: "1 kB" };

test("a build inside its budget passes", () => {
  const out = measured([script]);
  assert.equal(out.status, 0, out.said);
});

test("a file over its budget fails", () => {
  const out = measured([{ ...script, limit: "10 B" }]);
  assert.equal(out.status, 1, out.said);
});

test("a budget that matches no file fails", () => {
  const out = measured([script, { name: "font", path: "dist/**/*.woff2", limit: "1 kB" }]);
  assert.equal(out.status, 1, out.said);
});

test("a budget in package.json does not take the file's place", () => {
  const manifest = { "size-limit": [{ ...script, limit: "1 MB" }] };
  const out = measured([{ ...script, limit: "10 B" }], manifest);
  assert.equal(out.status, 1, out.said);
});

test("the ratchet reads the old budget itself, and fails with no base", () => {
  const at = mkdtempSync(join(tmpdir(), "size-limit-ratchet-"));
  const run = (command, args) => spawnSync(command, args, { cwd: at, encoding: "utf8" });
  const git = (...args) => {
    const out = run("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args]);
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.trim();
  };
  const budget = (limit) => writeFileSync(join(at, ".size-limit.json"), JSON.stringify([{ ...script, limit }]));
  const ratchet = (...args) => run(process.execPath, [here("../shrinks.mjs"), ...args]);
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "before the budget");
  const empty = git("rev-parse", "HEAD");
  const manifest = (keys) => writeFileSync(join(at, "package.json"), JSON.stringify(keys));
  manifest({});
  budget("1 kB");
  git("add", ".size-limit.json");
  git("commit", "-q", "-m", "base");
  const base = git("rev-parse", "HEAD");
  assert.equal(ratchet(base).status, 0);
  manifest({ "size-limit": [] });
  assert.match(ratchet(base).stdout, /package.json holds a size-limit key/);
  manifest({});
  budget("2 kB");
  git("commit", "-q", "-a", "-m", "raised");
  assert.equal(ratchet(base).status, 1);
  assert.equal(ratchet(empty).status, 0);
  assert.equal(ratchet("").status, 2);
  assert.equal(ratchet("0123456789012345678901234567890123456789").status, 2);
});

test("the preset's budget may shrink", () => {
  assert.deepEqual(check(preset, preset), []);
  assert.deepEqual(check(preset, preset.map((entry) => ({ ...entry, limit: "1 B" }))), []);
});

const plants = {
  "a risen limit": [(b) => (b[0].limit = "171 kB"), /rose/],
  "a unit that rises": [(b) => (b[0].limit = "170 KiB"), /rose/],
  "an entry gone": [(b) => b.shift(), /gone/],
  "a narrower path": [(b) => (b[0].path = "dist/main.js"), /another way/],
  "another measure": [(b) => (b[0].gzip = true), /another way/],
  "a second entry of one name": [(b) => b.push({ ...b[0] }), /twice/],
};

for (const [name, [plant, finding]] of Object.entries(plants)) {
  test(name, () => {
    const after = structuredClone(preset);
    plant(after);
    assert.match(check(preset, after).join("\n"), finding);
  });
}

test("a limit that is no size is not read as one", () => {
  assert.throws(() => check(preset, [{ name: "script", limit: "1 s" }]), /no byte limit/);
});

// What stands is what git holds, by exact name: each of these is a folder that is gone.
for (const [name, folder, move] of [
  ["a folder renamed by case alone", "Web", (git) => (git("mv", "Web", "aside"), git("mv", "aside", "web"))],
  ["a folder whose name is not ASCII", "w\u00e9b", (git) => git("mv", "w\u00e9b", "web")],
  ["a budget left on disk and taken out of git", "old", (git, at) => (cpSync(join(at, "old"), join(at, "web"), { recursive: true }), git("rm", "-r", "-q", "--cached", "old"))],
]) {
  test(`${name} is a path that is gone`, () => {
    const at = mkdtempSync(join(tmpdir(), "size-limit-gone-"));
    const git = (...args) => {
      const identity = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
      const out = spawnSync("git", [...identity, ...args], { cwd: at, encoding: "utf8" });
      assert.equal(out.status, 0, out.stderr);
      return out.stdout.trim();
    };
    git("init", "-q");
    mkdirSync(join(at, folder));
    writeFileSync(join(at, folder, ".size-limit.json"), JSON.stringify([{ ...script, limit: "1 kB" }]));
    git("add", folder);
    git("commit", "-q", "-m", "base");
    const base = git("rev-parse", "HEAD");
    move(git, at);
    writeFileSync(join(at, "web", ".size-limit.json"), JSON.stringify([{ ...script, limit: "5 MB" }]));
    writeFileSync(join(at, "web", "package.json"), "{}");
    const out = spawnSync(process.execPath, [here("../shrinks.mjs"), base], { cwd: join(at, "web"), encoding: "utf8" });
    assert.equal(out.status, 2, out.stdout);
    assert.match(out.stderr, /there is gone/);
  });
}

test("a budget that moved folders is still held", () => {
  const at = mkdtempSync(join(tmpdir(), "size-limit-moved-"));
  const git = (...args) => {
    const identity = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
    const out = spawnSync("git", [...identity, ...args], { cwd: at, encoding: "utf8" });
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.trim();
  };
  const put = (folder, limit) => {
    mkdirSync(join(at, folder), { recursive: true });
    writeFileSync(join(at, folder, ".size-limit.json"), JSON.stringify([{ ...script, limit }]));
    writeFileSync(join(at, folder, "package.json"), "{}");
  };
  git("init", "-q");
  put("web", "1 kB");
  git("add", "web");
  git("commit", "-q", "-m", "base");
  const base = git("rev-parse", "HEAD");
  put("sibling", "5 MB");
  const beside = spawnSync(process.execPath, [here("../shrinks.mjs"), base], { cwd: join(at, "sibling"), encoding: "utf8" });
  assert.equal(beside.status, 0, beside.stderr);
  renameSync(join(at, "web"), join(at, "gone"));
  put("app", "5 MB");
  const ratchet = (...args) =>
    spawnSync(process.execPath, [here("../shrinks.mjs"), base, ...args], { cwd: join(at, "app"), encoding: "utf8" });
  assert.equal(ratchet().status, 2, ratchet().stdout);
  const out = ratchet("web/.size-limit.json");
  assert.equal(out.status, 1, out.stderr);
  assert.match(out.stdout, /rose/);
});
