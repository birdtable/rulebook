// The package's installs are held to releases.json beside this test
// (supply.intake.6, supply.age.1): each dependency is one exact release with one
// row at that release, published at least 7 days before the day the test runs,
// and each row is a dependency. The lockfile resolves every package from the npm
// registry with a sha512 integrity.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const releasesFile = path.join(here, "releases.json");

interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

interface Release {
  module: string;
  version: string;
  released: string;
  licence: string;
}

// parse reads releases.json in its one shape: a row a line, with these keys in
// this order. A key written twice, a key left out and a key of no use are
// refused, where JSON.parse alone takes each.
function parse(text: string): Release[] {
  const rows = JSON.parse(text) as Release[];
  const lines = rows.map(({ module, version, released, licence }) => JSON.stringify({ module, version, released, licence }));
  const shaped = `[\n${lines.map((line) => `  ${line}`).join(",\n")}\n]\n`;
  if (text !== shaped || rows.some((row) => Object.values(row).length !== 4 || !row.licence)) {
    throw new Error("releases.json: not one row a line with module, version, released and licence, each once");
  }
  return rows;
}

interface Lock {
  packages: Record<string, { resolved?: string; integrity?: string; link?: boolean }>;
}

const exact = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const registry = "https://registry.npmjs.org/";
const ageWindow = 7 * 24 * 60 * 60 * 1000;

// day reads a YYYY-MM-DD as that UTC day, or undefined if it is not a day.
function day(text: string): number | undefined {
  const t = Date.parse(`${text}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== text ? undefined : t;
}

// check answers each problem a line; none means the three files agree.
function check(releases: Release[], manifest: Manifest, lock: Lock, today: string): string[] {
  const bad: string[] = [];
  const installs = { ...manifest.dependencies, ...manifest.devDependencies };
  const rows = new Map<string, string>();
  const todayOn = day(today);
  if (todayOn === undefined) {
    return [`today ${today} is not a day`];
  }
  for (const { module: name, version, released } of releases) {
    if (rows.has(name)) {
      bad.push(`releases.json: ${name} has a row already`);
    }
    rows.set(name, version);
    const on = day(released);
    if (on === undefined) {
      bad.push(`releases.json: ${name} released ${released}, which is not a day`);
    } else if (on + ageWindow > todayOn) {
      bad.push(`releases.json: ${name} released ${released}, inside the 7-day window on ${today}`);
    }
  }
  for (const [name, version] of Object.entries(installs)) {
    const row = rows.get(name);
    if (!exact.test(version)) {
      bad.push(`package.json: ${name} is ${version}, which is not one exact release`);
    } else if (row === undefined) {
      bad.push(`package.json: ${name} has no row in releases.json`);
    } else if (row !== version) {
      bad.push(`package.json: ${name} is ${version}, and its row in releases.json holds ${row}`);
    }
  }
  for (const name of rows.keys()) {
    if (!(name in installs)) {
      bad.push(`releases.json: ${name} is installed by no checker: drop the row`);
    }
  }
  for (const [where, entry] of Object.entries(lock.packages)) {
    if (where === "" || entry.link === true) {
      continue;
    }
    if (entry.resolved?.startsWith(registry) !== true) {
      bad.push(`package-lock.json: ${where} resolves from ${entry.resolved ?? "nowhere"}, not ${registry}`);
    }
    if (entry.integrity?.startsWith("sha512-") !== true) {
      bad.push(`package-lock.json: ${where} has no sha512 integrity`);
    }
  }
  return bad;
}

const releases = parse(readFileSync(releasesFile, "utf8"));
const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as Manifest;
const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8")) as Lock;

describe("the releases", () => {
  it("hold every install of the package, today", () => {
    expect(check(releases, manifest, lock, new Date().toISOString().slice(0, 10))).toEqual([]);
  });
});

// The plants run on fixed files and a fixed day, so a plant's refusal never
// depends on the day the test runs.
const plantToday = "2026-12-09";
const eslint: Release = { module: "eslint", version: "10.16.0", released: "2026-11-27", licence: "MIT" };
const types: Release = { module: "@types/node", version: "24.19.4", released: "2026-11-25", licence: "MIT" };
const plantReleases = [eslint, types];
const plantManifest: Manifest = { devDependencies: { eslint: "10.16.0", "@types/node": "24.19.4" } };
const plantLock: Lock = {
  packages: {
    "": {},
    "node_modules/eslint": { resolved: `${registry}eslint/-/eslint-10.16.0.tgz`, integrity: "sha512-x" },
  },
};

describe("the releases' file refuses", () => {
  const row = '{"module":"eslint","version":"10.16.0","released":"2026-11-27","licence":"MIT"}';
  it("nothing in its one shape", () => {
    expect(parse(`[\n  ${row}\n]\n`)).toEqual([eslint]);
  });
  it.each([
    ["a key written twice", row.replace('"licence"', '"version":"10.15.0","licence"')],
    ["a row with no licence", row.replace(',"licence":"MIT"', "")],
    ["an empty licence", row.replace('"MIT"', '""')],
    ["a key of no use", row.replace("}", ',"age":"2026-12-04"}')],
  ])("%s", (_, bad) => {
    expect(() => parse(`[\n  ${bad}\n]\n`)).toThrow("releases.json: not one row a line");
  });
});

describe("the releases refuse", () => {
  it("nothing on the clean plants", () => {
    expect(check(plantReleases, plantManifest, plantLock, plantToday)).toEqual([]);
  });

  const plants: [string, () => string[], string][] = [
    [
      "a range in package.json",
      () => check(plantReleases, { devDependencies: { ...plantManifest.devDependencies, eslint: "^10.16.0" } }, plantLock, plantToday),
      "package.json: eslint is ^10.16.0, which is not one exact release",
    ],
    [
      "a runtime dependency with no row",
      () => check(plantReleases, { ...plantManifest, dependencies: { zod: "4.1.0" } }, plantLock, plantToday),
      "package.json: zod has no row in releases.json",
    ],
    [
      "another release than the row",
      () => check(plantReleases, { devDependencies: { ...plantManifest.devDependencies, eslint: "10.15.0" } }, plantLock, plantToday),
      "package.json: eslint is 10.15.0, and its row in releases.json holds 10.16.0",
    ],
    [
      "a row no checker installs",
      () => check(plantReleases, { devDependencies: { eslint: "10.16.0" } }, plantLock, plantToday),
      "releases.json: @types/node is installed by no checker: drop the row",
    ],
    [
      "a package in two rows",
      () => check([...plantReleases, eslint], plantManifest, plantLock, plantToday),
      "releases.json: eslint has a row already",
    ],
    [
      "a date that is not a day",
      () => check([{ ...eslint, released: "2026-11-31" }, types], plantManifest, plantLock, plantToday),
      "releases.json: eslint released 2026-11-31, which is not a day",
    ],
    [
      "a release still inside the window",
      () => check(plantReleases, plantManifest, plantLock, "2026-12-03"),
      "releases.json: eslint released 2026-11-27, inside the 7-day window on 2026-12-03",
    ],
    [
      "a lock entry from another registry",
      () =>
        check(
          plantReleases,
          plantManifest,
          { packages: { "node_modules/eslint": { resolved: "https://registry.example.test/eslint.tgz", integrity: "sha512-x" } } },
          plantToday,
        ),
      "package-lock.json: node_modules/eslint resolves from https://registry.example.test/eslint.tgz, not https://registry.npmjs.org/",
    ],
    [
      "a lock entry with no sha512",
      () =>
        check(
          plantReleases,
          plantManifest,
          { packages: { "node_modules/eslint": { resolved: `${registry}eslint/-/eslint-10.16.0.tgz`, integrity: "sha1-x" } } },
          plantToday,
        ),
      "package-lock.json: node_modules/eslint has no sha512 integrity",
    ],
  ];

  it.each(plants)("%s", (_, run, want) => {
    expect(run()).toContain(want);
  });
});
