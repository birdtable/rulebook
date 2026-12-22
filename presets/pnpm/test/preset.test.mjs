// Runs the pinned pnpm on a repository that carries the preset, with one fault
// planted at a time. Every package installed is packed here: nothing is fetched.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../../../checkers-held/package-pins/check.mjs";

const pnpm = fileURLToPath(new URL("../node_modules/@pnpm/exe.linux-x64/pnpm", import.meta.url));
const preset = readFileSync(new URL("../pnpm-workspace.yaml", import.meta.url), "utf8");
const root = mkdtempSync(join(tmpdir(), "pnpm-preset-"));

function put(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
}

// A dependency whose install script leaves a mark.
put(join(root, "package/package.json"), { name: "planted", version: "1.0.0", scripts: { postinstall: "node mark.js" } });
put(join(root, "package/mark.js"), "require('node:fs').writeFileSync(require('node:path').join(__dirname, 'ran'), '')");
execFileSync("tar", ["-czf", join(root, "planted.tgz"), "-C", root, "package"]);
const planted = `file:${join(root, "planted.tgz")}`;

function repository(manifest = {}, files = {}) {
  const at = mkdtempSync(join(root, "repository-"));
  put(join(at, "package.json"), { name: "app", version: "1.0.0", ...manifest });
  put(join(at, "pnpm-workspace.yaml"), preset);
  for (const [name, value] of Object.entries(files)) {
    put(join(at, name), value);
  }
  return at;
}

function run(at, ...args) {
  const out = spawnSync(pnpm, [...args, "--offline", "--store-dir", join(root, "store")], { cwd: at, encoding: "utf8" });
  return { status: out.status, said: out.stdout + out.stderr };
}

const ran = (at) => existsSync(join(at, "node_modules/planted/ran"));

test("an unlisted install script fails the install and does not run", () => {
  const at = repository({ dependencies: { planted } });
  const out = run(at, "install");
  assert.notEqual(out.status, 0, out.said);
  assert.match(out.said, /ERR_PNPM_IGNORED_BUILDS/);
  assert.equal(ran(at), false);
});

test("ignore-scripts in .npmrc stops no script, so the preset does not use it", () => {
  const at = repository({ dependencies: { planted } }, { ".npmrc": "ignore-scripts=true\n" });
  put(join(at, "pnpm-workspace.yaml"), "dangerouslyAllowAllBuilds: true\n");
  const out = run(at, "install");
  assert.equal(out.status, 0, out.said);
  assert.equal(ran(at), true);
});

test("another pnpm version fails", () => {
  const out = run(repository({ packageManager: "pnpm@11.0.0" }), "install");
  assert.match(out.said, /ERR_PNPM_BAD_PM_VERSION/);
  assert.notEqual(out.status, 0);
});

test("a wrong engine fails", () => {
  const out = run(repository({ engines: { node: ">=99" } }), "install");
  assert.match(out.said, /ERR_PNPM_UNSUPPORTED_ENGINE/);
  assert.notEqual(out.status, 0);
});

test("the lockfile check passes in step, fails once the manifest moves, and installs nothing", () => {
  const at = repository();
  const lockCheck = () => run(at, "install", "--frozen-lockfile", "--lockfile-only", "--ignore-scripts");
  assert.equal(run(at, "install", "--lockfile-only").status, 0);
  const made = lockCheck();
  assert.equal(made.status, 0, made.said);
  put(join(at, "package.json"), { name: "app", version: "1.0.0", dependencies: { planted } });
  const moved = lockCheck();
  assert.match(moved.said, /ERR_PNPM_OUTDATED_LOCKFILE/);
  assert.notEqual(moved.status, 0);
  assert.equal(existsSync(join(at, "node_modules")), false);
});

test("pnpm lists the preset's settings as the package-pins checker reads them", () => {
  const manifest = {
    name: "app",
    packageManager: "pnpm@12.15.0",
    engines: { node: "24.x", pnpm: ">=12.15.0" },
  };
  const out = spawnSync(pnpm, ["config", "list", "--json"], { cwd: repository(manifest), encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const findings = check({
    manifests: [{ path: "package.json", manifest }],
    config: JSON.parse(out.stdout),
    versionFile: { path: ".node-version", text: "24.23.0" },
  });
  assert.deepEqual(findings, []);
});

test("pnpm lists each forbidden setting where the checker reads it", () => {
  const manifest = { name: "app", packageManager: "pnpm@12.15.0", engines: { node: "24.x", pnpm: ">=12.15.0" } };
  const at = repository(manifest);
  put(
    join(at, "pnpm-workspace.yaml"),
    [
      "strictDepBuilds: true",
      "engineStrict: true",
      "pmOnFail: error",
      "dangerouslyAllowAllBuilds: true",
      "allowBuilds:",
      "  unlisted: true",
      "permissions:",
      "  planted: {}",
      "overrides:",
      '  ranged: "^5"',
      "packageExtensions:",
      '  "planted@1":',
      "    dependencies:",
      '      added: "file:../mine"',
      "catalog:",
      '  cataloged: "^1.0.0"',
      "",
    ].join("\n"),
  );
  const out = spawnSync(pnpm, ["config", "list", "--json"], { cwd: at, encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const used = { ...manifest, dependencies: { cataloged: "catalog:" } };
  const findings = check({
    manifests: [{ path: "package.json", manifest: used }],
    config: JSON.parse(out.stdout),
    versionFile: { path: ".node-version", text: "24.23.0" },
  }).join("\n");
  for (const finding of [
    /dangerouslyAllowAllBuilds runs/,
    /allowBuilds\.unlisted runs/,
    /permissions outranks/,
    /overrides\.ranged is \^5/,
    /packageExtensions\.planted@1\.dependencies\.added is a local path/,
    /dependencies\.cataloged is \^1\.0\.0/,
  ]) {
    assert.match(findings, finding);
  }
});

// A dependency the manifest does not name, added by each door in turn.
put(join(root, "other/package.json"), { name: "other", version: "1.0.0" });
execFileSync("tar", ["-czf", join(root, "other.tgz"), "-C", root, "other"]);
const other = `file:${join(root, "other.tgz")}`;
const locked = (at) => readFileSync(join(at, "pnpm-lock.yaml"), "utf8");

for (const [name, text] of [
  [".pnpmfile.cjs", "module.exports = { hooks: { readPackage: (p) => ((p.dependencies = {}), p) } };\n"],
  [".pnpmfile.mjs", "export const hooks = { readPackage: (p) => ((p.dependencies = {}), p) };\n"],
]) {
  test(`a ${name} beside the manifest does not take effect`, () => {
    const at = repository({ dependencies: { planted } }, { [name]: text });
    const out = run(at, "install", "--lockfile-only");
    assert.equal(out.status, 0, out.said);
    assert.match(locked(at), /planted\.tgz/);
  });
}

test("a top-level resolutions is held by the checker, whatever pnpm makes of it", () => {
  const manifest = { name: "app", packageManager: "pnpm@12.15.0", engines: { node: "24.x", pnpm: ">=12.15.0" }, resolutions: { planted: other } };
  const at = repository({ dependencies: { planted }, resolutions: { planted: other } });
  const installed = run(at, "install", "--lockfile-only");
  assert.equal(installed.status, 0, installed.said);
  const out = spawnSync(pnpm, ["config", "list", "--json"], { cwd: repository(manifest), encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const config = JSON.parse(out.stdout);
  console.log("resolutions takes effect:", locked(at).includes("other.tgz"), "listed as overrides:", JSON.stringify(config.overrides ?? null), "ignorePnpmfile:", JSON.stringify(config.ignorePnpmfile ?? null));
  const findings = check({ manifests: [{ path: "package.json", manifest }], config, versionFile: { path: ".node-version", text: "24.23.0" } });
  assert.match(findings.join("\n"), /resolutions\.planted is a local path/);
});
