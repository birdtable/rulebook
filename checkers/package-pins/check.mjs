// Holds a pnpm repository's manifests and settings to the pins the package
// manager does not hold itself.
//
//   pnpm config list --json > config.json
//   node check.mjs --config config.json --node-version .node-version
//     [--installs install-scripts.json] [--deploy sst.config.ts]... package.json [more manifests]
//
// The first manifest is the root's. The settings are read as pnpm reads them,
// from its own listing. Of the pnpm-workspace.yaml beside the root's manifest
// only the top keys' names are read, for includes. It reads files only and starts
// nothing. Exit 0 with no finding, 1 with findings, 2 when a file cannot be read.
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

// The pnpm major the preset's settings are written for.
const settingsOf = 12;
const installed = ["dependencies", "devDependencies", "optionalDependencies"];
const exact = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const alias = /^npm:(?:@[^/@]+\/)?[^/@]+@(.+)$/;

// The forms of a range that admit one major only: a version with ^ or ~, the
// major alone or with .x, and a floor closed by the next major.
function major(range) {
  const one = /^[\^~]?v?(\d+)(\.(\d+|x|\*)){0,2}$/.exec(range);
  if (one) {
    return Number(one[1]);
  }
  const closed = /^>=\s*(\d+)(?:\.\d+){0,2}\s+<\s*(\d+)(?:\.0){0,2}$/.exec(range);
  return closed && Number(closed[2]) === Number(closed[1]) + 1 ? Number(closed[1]) : undefined;
}

// resolved answers the specifier a catalog: one stands for.
function resolved(name, specifier, config) {
  if (!specifier.startsWith("catalog:")) {
    return specifier;
  }
  const catalog = specifier.slice("catalog:".length) || "default";
  // The default catalog is written as `catalog` or as `catalogs.default`.
  const listed = config.catalogs?.[catalog] ?? (catalog === "default" ? config.catalog : undefined);
  return listed?.[name] ?? specifier;
}

function dependencies(manifests, config, find) {
  const siblings = new Set(manifests.map(({ manifest }) => manifest.name).filter(Boolean));
  const versions = new Map();
  for (const { path, manifest } of manifests) {
    for (const section of installed) {
      for (const [name, declared] of Object.entries(manifest[section] ?? {})) {
        const at = `${path}: ${section}.${name}`;
        const specifier = resolved(name, String(declared), config);
        if (/^(file|link|portal):/.test(specifier)) {
          find(`${at} is a local path, ${specifier}: no local-path link reaches the main branch`);
          continue;
        }
        if (specifier.startsWith("workspace:") || siblings.has(name)) {
          if (!specifier.startsWith("workspace:") || !siblings.has(name)) {
            find(`${at} is ${specifier}: a sibling is linked with workspace:, and only a sibling is`);
          }
          continue;
        }
        const version = alias.exec(specifier)?.[1] ?? specifier;
        if (!exact.test(version)) {
          find(`${at} is ${specifier}, not one exact version`);
        }
        const seen = versions.get(name);
        if (seen === undefined) {
          versions.set(name, { specifier, path });
        } else if (seen.specifier !== specifier) {
          find(`${at} is ${specifier}, and ${seen.path} has ${seen.specifier}: one version across the workspace`);
        }
      }
    }
  }
}

// overrides and packageExtensions decide what is installed as a manifest does. An override may also drop a
// package ("-") or take a direct dependency's version ("$name"), which is held where it is declared.
function settings(manifests, config, find) {
  const siblings = new Set(manifests.map(({ manifest }) => manifest.name).filter(Boolean));
  const held = (at, name, declared, ranged) => {
    const specifier = resolved(name, String(declared), config);
    if (/^(file|link|portal):/.test(specifier)) {
      find(`${at} is a local path, ${specifier}: no local-path link reaches the main branch`);
      return;
    }
    if (ranged || specifier === "-" || specifier.startsWith("$") || (specifier.startsWith("workspace:") && siblings.has(name))) {
      return;
    }
    if (!exact.test(alias.exec(specifier)?.[1] ?? specifier)) {
      find(`${at} is ${specifier}, not one exact version`);
    }
  };
  if (config.ignorePnpmfile !== true) {
    find("settings: ignorePnpmfile is not true, so a .pnpmfile rewrites what is installed");
  }
  for (const key of ["pnpmfile", "globalPnpmfile"]) {
    if (config[key] !== undefined) {
      find(`settings: ${key} names a file of code that rewrites what is installed`);
    }
  }
  for (const { path, manifest } of manifests) {
    for (const [selector, declared] of Object.entries(manifest.resolutions ?? {})) {
      const name = /((?:@[^/@*]+\/)?[^/@*]+)(?:@[^/]*)?$/.exec(selector)?.[1] ?? selector;
      held(`${path}: resolutions.${selector}`, name, declared, false);
    }
  }
  for (const [selector, declared] of Object.entries(config.overrides ?? {})) {
    const name = /(?:^|>)((?:@[^/@>]+\/)?[^/@>]+)(?:@[^>]*)?$/.exec(selector)?.[1] ?? selector;
    held(`settings: overrides.${selector}`, name, declared, false);
  }
  for (const [selector, extension] of Object.entries(config.packageExtensions ?? {})) {
    for (const section of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      for (const [name, declared] of Object.entries(extension?.[section] ?? {})) {
        held(`settings: packageExtensions.${selector}.${section}.${name}`, name, declared, section === "peerDependencies");
      }
    }
  }
}

// includes refuses the key that takes settings from a config dependency, which
// is not read here. YAML has many ways to spell a key, so no YAML is read:
// every top line of the file is a plain `name:` or a `- ` item, or the file is
// refused.
function includes(config, workspace, find) {
  const lines = workspace.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/).filter((line) => !/^\s*(#|$)|^(---\s*$|%)/.test(line));
  const indent = /^ */.exec(lines[0] ?? "")[0];
  // A line at the first line's indent or left of it is a top line.
  const top = lines.filter((line) => /^ */.exec(line)[0].length <= indent.length);
  const plain = (line) => line.startsWith(indent) && /^([A-Za-z][A-Za-z0-9_-]*:|-)(\s|$)/.test(line.slice(indent.length));
  if (!top.every(plain)) {
    find("settings: pnpm-workspace.yaml has a top line that is not a plain name: or - item, whose key is not read here");
  }
  if (config.includes !== undefined || top.some((line) => line.slice(indent.length).startsWith("includes:"))) {
    find("settings: the includes key takes settings from a config dependency, which is not read here");
  }
}

// uncommented answers a script without its comments. A string is passed over first, so a glob's "/*" opens none.
const uncommented = (text) =>
  text.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/.*|\/\*[\s\S]*?\*\//g, (hit, string) => string ?? " ");

// parts answers the three numbers of a version, and order compares two.
const parts = (version) => version.split(".").map(Number);
const order = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function packageManager(root, config, find) {
  const { path, manifest } = root;
  const pin = /^pnpm@(\d+\.\d+\.\d+)(\+sha\d+\.[0-9a-f]+)?$/.exec(manifest.packageManager ?? "")?.[1];
  const floor = /^>=\s*(\d+\.\d+\.\d+)$/.exec(manifest.engines?.pnpm ?? "")?.[1];
  if (pin === undefined) {
    find(`${path}: packageManager does not pin pnpm to one exact version`);
  } else if (parts(pin)[0] !== settingsOf) {
    find(`${path}: packageManager pins pnpm ${pin}, and these settings are pnpm ${settingsOf}'s`);
  }
  if (floor === undefined) {
    find(`${path}: engines.pnpm is not one minimum, >=x.y.z`);
  } else if (pin !== undefined && (parts(floor)[0] !== parts(pin)[0] || order(parts(floor), parts(pin)) > 0)) {
    find(`${path}: engines.pnpm >=${floor} has not the pin's major, or lies above the pin ${pin}`);
  }
  if (manifest.devEngines?.packageManager !== undefined) {
    find(`${path}: devEngines.packageManager is a second pin, read before packageManager`);
  }
  if (config.pmOnFail !== "error") {
    find("settings: pmOnFail is not error, so another pnpm version does not fail");
  }
  if (config.engineStrict !== true) {
    find("settings: engineStrict is not true, so a wrong engine does not fail");
  }
}

function installScripts(config, installs, find) {
  if (config.strictDepBuilds !== true) {
    find("settings: strictDepBuilds is not true, so an unreviewed install script does not fail the install");
  }
  if (config.dangerouslyAllowAllBuilds === true) {
    find("settings: dangerouslyAllowAllBuilds runs every install script");
  }
  if (config.permissions !== undefined) {
    find("settings: permissions outranks allowBuilds, the one allowlist read here");
  }
  const allowed = new Set();
  for (const [name, value] of Object.entries(config.allowBuilds ?? {})) {
    if (value === true) {
      allowed.add(name);
    } else if (value !== false) {
      find(`settings: allowBuilds.${name} is neither true nor false`);
    }
  }
  const reasoned = new Set();
  for (const entry of installs) {
    const { package: name, owner, reason } = entry ?? {};
    if (![name, owner, reason].every((part) => typeof part === "string" && part.trim() !== "")) {
      find(`install scripts: ${JSON.stringify(entry)} lacks a package, an owner or a reason`);
      continue;
    }
    reasoned.add(name);
    if (!allowed.has(name)) {
      find(`install scripts: ${name} has a reason and allowBuilds does not allow it`);
    }
  }
  for (const name of allowed) {
    if (!reasoned.has(name)) {
      find(`settings: allowBuilds.${name} runs an install script with no owner and reason on record`);
    }
  }
}

function node({ manifests, config, versionFile, deploys }, find) {
  const wanted = /^v?(\d+)(\.\d+){0,2}$/.exec(versionFile.text.trim())?.[1];
  if (wanted === undefined) {
    find(`${versionFile.path} names no one Node version`);
    return;
  }
  const same = (at, declared, got) => {
    if (got !== Number(wanted)) {
      find(`${at} is ${declared}, not only Node ${wanted}, the major ${versionFile.path} names`);
    }
  };
  if (manifests[0].manifest.engines?.node === undefined) {
    find(`${manifests[0].path}: engines.node is not declared`);
  }
  for (const { path, manifest } of manifests) {
    const engine = manifest.engines?.node;
    if (engine !== undefined) {
      same(`${path}: engines.node`, engine, major(engine));
    }
    for (const section of [...installed, "peerDependencies"]) {
      const types = manifest[section]?.["@types/node"];
      if (types !== undefined) {
        same(`${path}: ${section}.@types/node`, types, major(resolved("@types/node", types, config)));
      }
    }
    for (const runtime of [manifest.devEngines?.runtime ?? []].flat()) {
      if (runtime.name === "node") {
        same(`${path}: devEngines.runtime`, runtime.version, major(String(runtime.version)));
      }
    }
  }
  for (const { path, text } of deploys) {
    const runtimes = [...uncommented(text).matchAll(/\bnodejs(\d+)\.x\b/g)];
    if (runtimes.length === 0) {
      find(`${path} names no Node runtime`);
    }
    for (const [declared, got] of runtimes) {
      same(path, declared, Number(got));
    }
  }
}

// check answers each finding as one line; none means the rules hold.
export function check({ manifests, config, workspace = "", installs = [], versionFile, deploys = [] }) {
  const findings = [];
  const find = (line) => findings.push(line);
  dependencies(manifests, config, find);
  settings(manifests, config, find);
  includes(config, workspace, find);
  packageManager(manifests[0], config, find);
  installScripts(config, installs, find);
  node({ manifests, config, versionFile, deploys }, find);
  return findings;
}

function object(path) {
  const value = JSON.parse(readFileSync(path, "utf8"));
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${path} is not one object`);
  }
  return value;
}

function main(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      config: { type: "string" },
      "node-version": { type: "string" },
      installs: { type: "string" },
      deploy: { type: "string", multiple: true, default: [] },
    },
  });
  if (!values.config || !values["node-version"] || positionals.length === 0) {
    throw new Error("name --config, --node-version and the manifests, the root's first");
  }
  const text = (path) => ({ path, text: readFileSync(path, "utf8") });
  let installs = [];
  if (values.installs !== undefined) {
    installs = JSON.parse(readFileSync(values.installs, "utf8"));
    if (!Array.isArray(installs)) {
      throw new Error(`${values.installs} is not a list`);
    }
  }
  let workspace = "";
  try {
    workspace = readFileSync(join(dirname(positionals[0]), "pnpm-workspace.yaml"), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
  return check({
    workspace,
    manifests: positionals.map((path) => ({ path, manifest: object(path) })),
    config: object(values.config),
    installs,
    versionFile: text(values["node-version"]),
    deploys: values.deploy.map(text),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const findings = main(process.argv.slice(2));
    for (const line of findings) {
      console.log(line);
    }
    process.exitCode = findings.length === 0 ? 0 : 1;
  } catch (error) {
    console.error(`package-pins: ${error.message}`);
    process.exitCode = 2;
  }
}
