// The package's installs are held to the rulebook's TypeScript register,
// docs/registers/ts/libraries.yaml (supply.intake.6, supply.age.1): each
// dependency is one exact release with one row at that release, published at
// least 7 days before the day the test runs, and each row is a dependency. The
// lockfile resolves every package from the npm registry with a sha512
// integrity. The register is read by the exact shape of its use lines, so a
// line of another shape is refused rather than skipped.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const registerFile = path.join(root, "..", "..", "docs", "registers", "ts", "libraries.yaml");

interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

interface Lock {
  packages: Record<string, { resolved?: string; integrity?: string; link?: boolean }>;
}

const exact = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const useLine =
  /^    use: \{module: ("?)((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)\1, version: ([0-9]+\.[0-9]+\.[0-9]+), released: "([0-9]{4}-[0-9]{2}-[0-9]{2})", age: "([0-9]{4}-[0-9]{2}-[0-9]{2})", licence: ([A-Za-z0-9.+-]+), package: "[^"]+"\}$/;
const registry = "https://registry.npmjs.org/";
const ageWindow = 7 * 24 * 60 * 60 * 1000;

// day reads a YYYY-MM-DD as that UTC day, or undefined if it is not a day.
function day(text: string): number | undefined {
  const t = Date.parse(`${text}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== text ? undefined : t;
}

// check answers each problem a line; none means the three files agree.
function check(register: string, manifest: Manifest, lock: Lock, today: string): string[] {
  const bad: string[] = [];
  const installs = { ...manifest.dependencies, ...manifest.devDependencies };
  const rows = new Map<string, { version: string; at: number }>();
  const todayOn = day(today);
  if (todayOn === undefined) {
    return [`today ${today} is not a day`];
  }
  register.split("\n").forEach((line, i) => {
    const at = i + 1;
    if (!/^\s*use:/.test(line)) {
      return;
    }
    const m = useLine.exec(line);
    if (m === null) {
      bad.push(`libraries.yaml:${at}: a use line the test cannot read`);
      return;
    }
    const [, , name = "", version = "", released = "", age = ""] = m;
    if (rows.has(name)) {
      bad.push(`libraries.yaml:${at}: ${name} has a row already`);
    }
    rows.set(name, { version, at });
    const on = day(released);
    const clear = day(age);
    if (on === undefined || clear === undefined) {
      bad.push(`libraries.yaml:${at}: released ${released} and age ${age} are each a day`);
    } else if (clear - on !== ageWindow) {
      bad.push(`libraries.yaml:${at}: age is ${age}, and released ${released} and the 7-day window make another day`);
    } else if (clear > todayOn) {
      bad.push(`libraries.yaml:${at}: age is ${age}, after today ${today}: the release is inside the window`);
    }
  });
  for (const [name, version] of Object.entries(installs)) {
    const row = rows.get(name);
    if (!exact.test(version)) {
      bad.push(`package.json: ${name} is ${version}, which is not one exact release`);
    } else if (row === undefined) {
      bad.push(`package.json: ${name} has no row in libraries.yaml`);
    } else if (row.version !== version) {
      bad.push(`package.json: ${name} is ${version}, and its row at libraries.yaml:${row.at} holds ${row.version}`);
    }
  }
  for (const [name, row] of rows) {
    if (!(name in installs)) {
      bad.push(`libraries.yaml:${row.at}: ${name} is installed by no checker: drop the row`);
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

const register = readFileSync(registerFile, "utf8");
const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as Manifest;
const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8")) as Lock;

describe("the register", () => {
  it("holds every install of the package, today", () => {
    expect(check(register, manifest, lock, new Date().toISOString().slice(0, 10))).toEqual([]);
  });
});

// The plants run on fixed files and a fixed day, so a plant's refusal never
// depends on the day the test runs.
const plantToday = "2026-12-09";
const plantRegister = [
  "libraries:",
  "  - key: a",
  '    use: {module: eslint, version: 10.16.0, released: "2026-11-27", age: "2026-12-04", licence: MIT, package: "p"}',
  "  - key: b",
  '    use: {module: "@types/node", version: 24.19.4, released: "2026-11-25", age: "2026-12-02", licence: MIT, package: "p"}',
  "",
].join("\n");
const plantManifest: Manifest = { devDependencies: { eslint: "10.16.0", "@types/node": "24.19.4" } };
const plantLock: Lock = {
  packages: {
    "": {},
    "node_modules/eslint": { resolved: `${registry}eslint/-/eslint-10.16.0.tgz`, integrity: "sha512-x" },
  },
};

function swap(text: string, from: string, to: string): string {
  if (text.split(from).length !== 2) {
    throw new Error(`the plant's text is not in the file once: ${from}`);
  }
  return text.replace(from, to);
}

describe("the register refuses", () => {
  it("nothing on the clean plants", () => {
    expect(check(plantRegister, plantManifest, plantLock, plantToday)).toEqual([]);
  });

  const plants: [string, () => string[], string][] = [
    [
      "a range in package.json",
      () => check(plantRegister, { devDependencies: { ...plantManifest.devDependencies, eslint: "^10.16.0" } }, plantLock, plantToday),
      "package.json: eslint is ^10.16.0, which is not one exact release",
    ],
    [
      "a runtime dependency with no row",
      () => check(plantRegister, { ...plantManifest, dependencies: { zod: "4.1.0" } }, plantLock, plantToday),
      "package.json: zod has no row in libraries.yaml",
    ],
    [
      "another release than the row",
      () => check(plantRegister, { devDependencies: { ...plantManifest.devDependencies, eslint: "10.15.0" } }, plantLock, plantToday),
      "package.json: eslint is 10.15.0, and its row at libraries.yaml:3 holds 10.16.0",
    ],
    [
      "a row no checker installs",
      () => check(plantRegister, { devDependencies: { eslint: "10.16.0" } }, plantLock, plantToday),
      "libraries.yaml:5: @types/node is installed by no checker: drop the row",
    ],
    [
      "a package in two rows",
      () => check(plantRegister + plantRegister.split("\n")[2] + "\n", plantManifest, plantLock, plantToday),
      "libraries.yaml:6: eslint has a row already",
    ],
    [
      "a use line of another shape",
      () => check(swap(plantRegister, 'age: "2026-12-04", licence: MIT, package', 'age: "2026-12-04", package'), plantManifest, plantLock, plantToday),
      "libraries.yaml:3: a use line the test cannot read",
    ],
    [
      "a range in a row",
      () => check(swap(plantRegister, "version: 10.16.0", "version: ^10.16.0"), plantManifest, plantLock, plantToday),
      "libraries.yaml:3: a use line the test cannot read",
    ],
    [
      "a date that is not a day",
      () => check(swap(plantRegister, '"2026-11-27"', '"2026-11-31"'), plantManifest, plantLock, plantToday),
      "libraries.yaml:3: released 2026-11-31 and age 2026-12-04 are each a day",
    ],
    [
      "an age that is not released plus 7 days",
      () => check(swap(plantRegister, '"2026-12-04"', '"2026-12-03"'), plantManifest, plantLock, plantToday),
      "libraries.yaml:3: age is 2026-12-03, and released 2026-11-27 and the 7-day window make another day",
    ],
    [
      "a release still inside the window",
      () => check(plantRegister, plantManifest, plantLock, "2026-12-03"),
      "libraries.yaml:3: age is 2026-12-04, after today 2026-12-03: the release is inside the window",
    ],
    [
      "a lock entry from another registry",
      () =>
        check(
          plantRegister,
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
          plantRegister,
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
