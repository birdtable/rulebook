// Plants one fault at a time on a repository the check passes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../check.mjs";

const good = () => ({
  manifests: [
    {
      path: "package.json",
      manifest: {
        name: "root",
        packageManager: "pnpm@12.15.0",
        engines: { node: ">=24.1.0 <25", pnpm: ">=12.15.0" },
        devDependencies: { typescript: "6.0.3", "@types/node": "catalog:", aliased: "npm:@scope/other@1.0.0" },
      },
    },
    {
      path: "web/package.json",
      manifest: {
        name: "web",
        engines: { node: "24.x" },
        dependencies: { typescript: "6.0.3", root: "workspace:*" },
        peerDependencies: { react: "^19.0.0" },
      },
    },
  ],
  config: {
    pmOnFail: "error",
    engineStrict: true,
    strictDepBuilds: true,
    ignorePnpmfile: true,
    allowBuilds: { esbuild: true, "core-js": false },
    catalogs: { default: { "@types/node": "24.9.0" } },
  },
  installs: [{ package: "esbuild", owner: "build", reason: "fetches its binary" }],
  versionFile: { path: ".node-version", text: "24.23.0\n" },
  deploys: [{ path: "sst.config.ts", text: 'runtime: "nodejs24.x"' }],
});

test("the good repository has no finding", () => {
  assert.deepEqual(check(good()), []);
});

const root = (s) => s.manifests[0].manifest;
const web = (s) => s.manifests[1].manifest;
const plants = {
  "a range": [(s) => (web(s).dependencies.typescript = "^6.0.3"), /typescript is \^6\.0\.3, not one exact/],
  "a tag": [(s) => (root(s).devDependencies.typescript = "latest"), /not one exact/],
  "a git address": [(s) => (web(s).dependencies.x = "github:a/b"), /not one exact/],
  "a ranged alias": [(s) => (root(s).devDependencies.aliased = "npm:other@^1.0.0"), /not one exact/],
  "a file: link": [(s) => (web(s).dependencies.x = "file:../x"), /local path/],
  "a link: in the catalog": [(s) => (s.config.catalogs.default["@types/node"] = "link:../t"), /local path/],
  "a catalog entry that is not there": [(s) => (web(s).dependencies.x = "catalog:none"), /not one exact/],
  "two versions": [(s) => (web(s).dependencies.typescript = "6.0.2"), /one version across/],
  "a ranged override": [(s) => (s.config.overrides = { typescript: "^5" }), /overrides.typescript is \^5/],
  "an override to a path": [(s) => (s.config.overrides = { "a>typescript@5": "file:../x" }), /local path/],
  "a ranged added dependency": [(s) => (s.config.packageExtensions = { "a@1": { dependencies: { b: "^1" } } }), /dependencies.b is \^1/],
  "an added peer by path": [(s) => (s.config.packageExtensions = { "a@1": { peerDependencies: { b: "link:../b" } } }), /local path/],
  "pnpmfiles read": [(s) => delete s.config.ignorePnpmfile, /ignorePnpmfile is not true/],
  "a pnpmfile named": [(s) => (s.config.pnpmfile = "x.cjs"), /pnpmfile names a file/],
  "a global pnpmfile named": [(s) => (s.config.globalPnpmfile = "x.cjs"), /globalPnpmfile names a file/],
  "a ranged resolution": [(s) => (root(s).resolutions = { b: "^1" }), /resolutions\.b is \^1/],
  "a floor of an old major": [(s) => (root(s).engines.pnpm = ">=0.0.1"), /pin's major/],
  "a floor above the pin": [(s) => (root(s).engines.pnpm = ">=12.16.0"), /above the pin/],
  "a second comparator": [(s) => (root(s).engines.pnpm = ">=12.15.0 || <2"), /not one minimum/],
  "a pin older than the settings": [(s) => (root(s).packageManager = "pnpm@1.0.0"), /settings are pnpm 12's/],
  "a pin newer than the settings": [(s) => ((root(s).packageManager = "pnpm@13.0.0"), (root(s).engines.pnpm = ">=13.0.0")), /settings are pnpm 12's/],
  "a sibling by version": [(s) => (web(s).dependencies.root = "1.0.0"), /sibling is linked/],
  "workspace: with no sibling": [(s) => (web(s).dependencies.x = "workspace:*"), /sibling is linked/],
  "no package manager": [(s) => delete root(s).packageManager, /packageManager does not pin/],
  "a ranged package manager": [(s) => (root(s).packageManager = "pnpm@^12.0.0"), /packageManager does not pin/],
  "no minimum pnpm": [(s) => delete root(s).engines.pnpm, /engines\.pnpm/],
  "a second pin": [(s) => (root(s).devEngines = { packageManager: { name: "pnpm" } }), /second pin/],
  "pmOnFail downloads": [(s) => (s.config.pmOnFail = "download"), /pmOnFail/],
  "no engineStrict": [(s) => delete s.config.engineStrict, /engineStrict/],
  "no strictDepBuilds": [(s) => delete s.config.strictDepBuilds, /strictDepBuilds/],
  "every build allowed": [(s) => (s.config.dangerouslyAllowAllBuilds = true), /dangerouslyAllowAllBuilds/],
  "permissions": [(s) => (s.config.permissions = {}), /permissions/],
  "an unset allowBuilds value": [(s) => (s.config.allowBuilds.x = "set this"), /neither true nor false/],
  "an allowed build with no reason": [(s) => (s.installs = []), /no owner and reason/],
  "a reason with no owner": [(s) => (s.installs[0].owner = " "), /lacks a package/],
  "a stale reason": [(s) => (s.config.allowBuilds.esbuild = false), /does not allow it/],
  "includes in the listing": [(s) => (s.config.includes = ["shared"]), /includes key/],
  "includes in the file": [(s) => (s.workspace = "packages:\n  - web\nincludes:\n  - shared\n"), /includes key/],
  "includes quoted, the file indented": [(s) => (s.workspace = "# shared\n  'includes' : [shared]\n"), /not a plain name/],
  "a file written as a flow mapping": [(s) => (s.workspace = "---\n{includes: [shared]}\n"), /not a plain name/],
  "a key with an escape": [(s) => (s.workspace = '"inc\\u006Cudes": [shared]\n'), /not a plain name/],
  "an anchor before the key": [(s) => (s.workspace = "&k includes: [shared]\n"), /not a plain name/],
  "a tag before the key": [(s) => (s.workspace = "!!str includes: [shared]\n"), /not a plain name/],
  "an indented file after a marker with a comment": [(s) => (s.workspace = "--- # settings\n  includes: [shared]\n"), /not a plain name/],
  "a tagged flow mapping": [(s) => (s.workspace = "!!map {includes: [shared]}\n"), /not a plain name/],
  "an anchored flow mapping": [(s) => (s.workspace = "&a {includes: [shared]}\n"), /not a plain name/],
  "lines that end in a lone CR": [(s) => (s.workspace = "saveExact: true\rincludes: [shared]\r"), /includes key/],
  "a key left of the first line": [(s) => (s.workspace = "  saveExact: true\nincludes: [shared]\n"), /not a plain name/],
  "no engines.node": [(s) => delete root(s).engines.node, /engines\.node is not declared/],
  "an open floor": [(s) => (root(s).engines.node = ">=24"), /not only Node 24/],
  "two majors": [(s) => (web(s).engines.node = "^22 || ^24"), /not only Node 24/],
  "another major in engines": [(s) => (web(s).engines.node = "22.x"), /not only Node 24/],
  "another types major": [(s) => (s.config.catalogs.default["@types/node"] = "22.1.0"), /@types\/node/],
  "another runtime pin": [(s) => (root(s).devEngines = { runtime: { name: "node", version: "^22.0.0" } }), /devEngines\.runtime/],
  "another deploy runtime": [(s) => (s.deploys[0].text = "nodejs22.x"), /sst\.config\.ts is nodejs22\.x/],
  "a deploy file with no runtime": [(s) => (s.deploys[0].text = ""), /names no Node runtime/],
  "a runtime in a comment only": [(s) => (s.deploys[0].text = '// runtime: "nodejs24.x"\n/* nodejs24.x */'), /names no Node runtime/],
  "no version": [(s) => (s.versionFile.text = "lts/*"), /names no one Node version/],
};

for (const [name, [plant, finding]] of Object.entries(plants)) {
  test(name, () => {
    const s = good();
    plant(s);
    const findings = check(s);
    assert.ok(findings.some((line) => finding.test(line)), findings.join("\n"));
  });
}

test("the default catalog written as catalog is read", () => {
  const s = good();
  s.config.catalog = s.config.catalogs.default;
  delete s.config.catalogs;
  assert.deepEqual(check(s), []);
});

test("the command reads the deploy files and the pnpm-workspace.yaml beside the root manifest", () => {
  const s = good();
  const at = mkdtempSync(join(tmpdir(), "package-pins-"));
  const put = (name, value) => writeFileSync(join(at, name), typeof value === "string" ? value : JSON.stringify(value));
  put("package.json", root(s));
  put("config.json", s.config);
  put("installs.json", s.installs);
  put("version", s.versionFile.text);
  put("sst.config.ts", 'runtime: "nodejs22.x"');
  const run = (...more) =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL("../check.mjs", import.meta.url)), "--config", "config.json", "--node-version", "version", "--installs", "installs.json", ...more, "package.json"],
      { cwd: at, encoding: "utf8" },
    );
  assert.equal(run().status, 0);
  assert.match(run("--deploy", "sst.config.ts").stdout, /sst\.config\.ts is nodejs22\.x/);
  put("pnpm-workspace.yaml", "includes:\n  - shared\n");
  assert.match(run().stdout, /includes key/);
});

test("the command: 0 on the good one, 1 on a fault, 2 on what it cannot read", () => {
  const s = good();
  const at = mkdtempSync(join(tmpdir(), "package-pins-"));
  const put = (name, value) => writeFileSync(join(at, name), typeof value === "string" ? value : JSON.stringify(value));
  put("root.json", root(s));
  put("config.json", s.config);
  put("installs.json", s.installs);
  put("version", s.versionFile.text);
  const run = (...more) =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL("../check.mjs", import.meta.url)), "--config", "config.json", "--node-version", "version", ...more],
      { cwd: at },
    ).status;
  assert.equal(run("--installs", "installs.json", "root.json"), 0);
  assert.equal(run("root.json"), 1);
  assert.equal(run("missing.json"), 2);
  assert.equal(run(), 2);
});
