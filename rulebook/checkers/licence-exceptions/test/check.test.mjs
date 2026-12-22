// The checker on the licence list pnpm 11.29.1 wrote for eslint 10.17.0,
// eslint-plugin-sonarjs 4.2.3 and typescript 6.0.3, all development
// dependencies (its paths and descriptions left out), and on planted faults.
// The day is always given, so no result depends on the day the test runs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { allowed, check, satisfies } from "../check.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file) => JSON.parse(readFileSync(path.join(here, file), "utf8"));
const all = read("sonarjs.pnpm.json");
const exceptions = read("../sonarjs-exceptions.json");
const today = "2026-12-22";
const clean = { all, prod: {}, exceptions, today };

const plugin = "eslint-plugin-sonarjs";
const data = "@sonarsource/analyzer-commons-configurations";
const changed = (change) => {
  const copy = structuredClone(exceptions);
  change(copy.exceptions);
  return copy;
};

describe("the checker", () => {
  it("passes the two exceptions on what the pinned plugin installs", () => {
    assert.deepEqual(check(clean), []);
  });

  it("passes on the day an exception expires", () => {
    assert.deepEqual(check({ ...clean, today: "2027-06-22" }), []);
  });

  const plants = [
    [
      "an expired exception",
      { today: "2027-06-23" },
      [`${plugin}: its exception expired after 2027-06-22`, `${data}: its exception expired after 2027-06-22`],
    ],
    [
      "an excepted package that ships",
      { prod: { "LGPL-3.0-only": [{ name: plugin }] } },
      [`${plugin}: it ships, and an exception covers a development dependency only`],
    ],
    [
      "a second licence on an excepted package",
      { all: { ...all, "GPL-3.0-only": [{ name: plugin }] } },
      [`${plugin}: its licence is GPL-3.0-only, and its exception covers LGPL-3.0-only alone`],
    ],
    [
      "a second exception for one package",
      { exceptions: changed((list) => list.push({ ...list[0], licence: "GPL-3.0-only" })) },
      [`${plugin}: a second exception for one package, which has one licence`],
    ],
    [
      "an exception naming two licences",
      { exceptions: changed((list) => (list[0].licence = "LGPL-3.0-only OR GPL-3.0-only")) },
      [
        `${plugin}: an exception names one licence, not LGPL-3.0-only OR GPL-3.0-only`,
        `${plugin}: LGPL-3.0-only is not on the allowlist, and no exception names the package`,
      ],
    ],
    [
      "a package no exception names",
      { exceptions: changed((list) => list.pop()) },
      [`${data}: LGPL-3.0-only is not on the allowlist, and no exception names the package`],
    ],
    [
      "an exception naming a pattern",
      { exceptions: changed((list) => (list[1].package = "@sonarsource/*")) },
      [
        "@sonarsource/*: an exception names one package, with no pattern",
        `${data}: LGPL-3.0-only is not on the allowlist, and no exception names the package`,
      ],
    ],
    [
      "an exception with no expiry",
      { exceptions: changed((list) => delete list[1].expires) },
      [
        "exception 2: it holds package, licence, expires, reason, each as text, and nothing else",
        `${data}: LGPL-3.0-only is not on the allowlist, and no exception names the package`,
      ],
    ],
    [
      "an expiry that is not a day",
      { exceptions: changed((list) => (list[1].expires = "2027-06-31")) },
      [
        `${data}: expires 2027-06-31 is not a day`,
        `${data}: LGPL-3.0-only is not on the allowlist, and no exception names the package`,
      ],
    ],
    ["a list with no package", { all: {} }, ["the full list holds no package: was anything installed?"]],
  ];

  for (const [name, change, want] of plants) {
    it(`refuses ${name}`, () => {
      assert.deepEqual(check({ ...clean, ...change }), want);
    });
  }

  const own = (change) => ({ allowed: change([...allowed]) });

  it("makes MPL-2.0 a finding when a project's list leaves it out", () => {
    const list = { ...all, "MPL-2.0": [{ name: "unmodified" }] };
    assert.deepEqual(check({ ...clean, all: list }), []);
    assert.deepEqual(check({ ...clean, all: list, allowed: own((ids) => ids.filter((id) => id !== "MPL-2.0")) }), [
      "unmodified: MPL-2.0 is not on the allowlist, and no exception names the package",
    ]);
  });

  it("passes a permissive licence a project's list adds", () => {
    const list = { ...all, "CC0-1.0": [{ name: "data" }] };
    assert.equal(check({ ...clean, all: list }).length, 1);
    assert.deepEqual(check({ ...clean, all: list, allowed: own((ids) => [...ids, "CC0-1.0"]) }), []);
  });

  it("refuses by name what a project's list may never hold", () => {
    for (const id of ["GPL-3.0-only", "AGPL-3.0-or-later", "LGPL-3.0-only", "SSPL-1.0", "UNLICENSED", "Unknown"]) {
      const found = check({ ...clean, all: { ...all, [id]: [{ name: "x" }] }, allowed: own((ids) => [...ids, id]) });
      assert.deepEqual(found, [
        `allowed list: ${id} never passes by the list`,
        `x: ${id} is not on the allowlist, and no exception names the package`,
      ]);
    }
  });

  it("reads an expression as SPDX does, and refuses one it cannot read", () => {
    assert.equal(satisfies("(MIT OR GPL-3.0-only)"), true);
    assert.equal(satisfies("MIT AND ISC"), true);
    assert.equal(satisfies("MIT AND GPL-3.0-only"), false);
    assert.equal(satisfies("(MIT OR GPL-3.0-only) AND ISC"), false);
    assert.equal(satisfies("Unknown"), false);
  });
});

describe("the command", () => {
  const scratch = mkdtempSync(path.join(tmpdir(), "licence-exceptions-"));
  after(() => rmSync(scratch, { recursive: true, force: true }));
  const file = (name, value) => {
    const at = path.join(scratch, name);
    writeFileSync(at, JSON.stringify(value));
    return at;
  };
  const run = (day, list = all, script = path.join(here, "..", "check.mjs"), more = []) =>
    spawnSync(
      process.execPath,
      [
        script,
        "--all",
        file("all.json", list),
        "--prod",
        file("prod.json", {}),
        "--exceptions",
        file("exceptions.json", exceptions),
        "--today",
        day,
        ...more,
      ],
      { encoding: "utf8" },
    );

  it("exits 0 with no finding, 1 with findings and 2 on an input it cannot read", () => {
    assert.equal(run(today).status, 0);
    const expired = run("2027-06-23");
    assert.equal(expired.status, 1);
    assert.match(expired.stdout, /expired after 2027-06-22/);
    const broken = run(today, { error: { code: "ERR_PNPM_MISSING_PACKAGE_INDEX_FILE" } });
    assert.equal(broken.status, 2);
    assert.match(broken.stderr, /the full list is not a licence list/);
  });

  it("checks when it is started through a symlinked folder", () => {
    const link = path.join(scratch, "linked");
    symlinkSync(path.join(here, ".."), link, "junction");
    const expired = run("2027-06-23", all, path.join(link, "check.mjs"));
    assert.equal(expired.status, 1);
    assert.match(expired.stdout, /expired after 2027-06-22/);
  });

  it("reads a project's own list from --allowed", () => {
    const found = run(today, all, undefined, ["--allowed", file("allowed.json", { allowed: ["MIT", "GPL-3.0-only"] })]);
    assert.equal(found.status, 1);
    assert.match(found.stdout, /allowed list: GPL-3.0-only never passes by the list/);
  });
});
