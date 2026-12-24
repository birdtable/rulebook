// The checker on the licence list pnpm 11.29.1 wrote for eslint 10.17.0,
// eslint-plugin-sonarjs 4.2.3 and typescript 6.0.3, all development
// dependencies (its paths and descriptions left out), and on planted faults.
// The day is always given, so no result depends on the day the test runs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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

  it("takes no licence the rulebook has not judged from a project's list", () => {
    const list = { ...all, Zlib: [{ name: "data" }] };
    assert.deepEqual(check({ ...clean, all: list, allowed: own((ids) => [...ids, "Zlib"]) }), [
      "allowed list: Zlib: the rulebook has not judged it",
      "data: Zlib is not on the allowlist, and no exception names the package",
    ]);
  });

  it("refuses by name what a project's list may never hold", () => {
    const never = ["GPL-3.0-only", "AGPL-3.0-or-later", "LGPL-3.0-only", "SSPL-1.0", "EUPL-1.2", "EPL-2.0"];
    const unjudged = ["UNLICENSED", "Unknown", "GPLv3", "AGPLv3", "Proprietary", "constructor"];
    for (const [ids, said] of [[never, " never passes by the list"], [unjudged, ": the rulebook has not judged it"]]) {
      for (const id of ids) {
        const found = check({ ...clean, all: { ...all, [id]: [{ name: "x" }] }, allowed: own((list) => [...list, id]) });
        assert.deepEqual(found, [
          `allowed list: ${id}${said}`,
          `x: ${id} is not on the allowlist, and no exception names the package`,
        ]);
      }
    }
  });

  it("holds the book's list among the permissive and weak ids", () => {
    const classes = read("../classes.json");
    for (const id of allowed) {
      assert.ok(["permissive", "weak"].includes(classes[id]), id);
    }
  });

  const excepting = (licence) => ({
    ...clean,
    all: { ...all, [licence]: [{ name: "x" }] },
    exceptions: changed((list) => list.push({ package: "x", licence, expires: "2027-06-22", reason: "planted" })),
  });

  it("admits by no exception what always fails", () => {
    const unjudged = ["Unknown", "UNLICENSED", "Proprietary", "GPLv3"];
    const strong = ["AGPL-3.0-only", "GPL-3.0-only", "SSPL-1.0", "EUPL-1.2", "OSL-3.0", "CC-BY-SA-4.0"];
    for (const [ids, said] of [
      [unjudged, (id) => `x: ${id}: the rulebook has not judged it, so no exception admits it`],
      [strong, (id) => `x: ${id} is strong copyleft, which no exception admits`],
    ]) {
      for (const id of ids) {
        assert.deepEqual(check(excepting(id)), [said(id), `x: ${id} is not on the allowlist, and no exception names the package`]);
      }
    }
  });

  it("admits the other weak families by an exception", () => {
    for (const id of ["LGPL-2.1-or-later", "EPL-2.0", "CDDL-1.0"]) {
      assert.deepEqual(check(excepting(id)), [], id);
    }
  });

  it("reads an expression as SPDX does, and refuses one it cannot read", () => {
    assert.equal(satisfies("(MIT OR GPL-3.0-only)"), true);
    assert.equal(satisfies("MIT AND ISC"), true);
    assert.equal(satisfies("MIT AND GPL-3.0-only"), false);
    assert.equal(satisfies("(MIT OR GPL-3.0-only) AND ISC"), false);
    assert.equal(satisfies("Unknown"), false);
    assert.equal(satisfies("MIT OR see the file"), false);
    assert.equal(satisfies("MIT OR Apache-2.0 WITH LLVM-exception"), true);
  });

  it("refuses a missing licence and text that is not SPDX", () => {
    for (const licence of ["Unknown", "UNLICENSED", "SEE LICENSE IN LICENSE", "(MIT OR see the file)"]) {
      const found = check({ ...clean, all: { ...all, [licence]: [{ name: "x" }] } });
      assert.deepEqual(found, [`x: ${licence} is not on the allowlist, and no exception names the package`]);
    }
  });
});

describe("the declared dependencies", () => {
  const tree = { MIT: [{ name: "here" }, { name: "@scope/real" }] };
  const base = { all: tree, prod: {}, exceptions: { exceptions: [] }, today };
  const lock = (snapshots, more = "") => `lockfileVersion: '9.0'\n${more}\nsnapshots:\n\n${snapshots}`;
  const gone = (name) => `${name}: package.json declares it, and the list does not hold it: is it installed?`;

  it("refuses by name one that is declared and not in the list", () => {
    const manifests = [{ dependencies: { here: "1.0.0", gone: "1.0.0" }, devDependencies: { also: "2.0.0" } }];
    assert.deepEqual(check({ ...base, manifests }), [gone("gone"), gone("also")]);
  });

  it("reads an alias by its real name, and skips our own folders", () => {
    const dependencies = { short: "npm:@scope/real@1.0.0", ours: "workspace:*", near: "link:../near" };
    assert.deepEqual(check({ ...base, manifests: [{ dependencies }] }), []);
  });

  it("excuses one only when the lock file marks every install of it optional", () => {
    const manifests = [{ optionalDependencies: { "@os/binary": "1.0.0" } }];
    const optional = "  '@os/binary@1.0.0':\n    optional: true\n";
    assert.deepEqual(check({ ...base, manifests, lock: lock(optional) }), []);
    for (const held of ["  '@os/binary@1.0.0': {}\n", `${optional}\n  '@os/binary@2.0.0': {}\n`]) {
      assert.deepEqual(check({ ...base, manifests, lock: lock(held) }), [gone("@os/binary")]);
    }
  });

  it("refuses a lock file it cannot read", () => {
    assert.throws(() => check({ ...base, lock: "lockfileVersion: '6.0'\n" }), /version 9/);
  });
});

describe("a patched package", () => {
  const tree = { "MPL-2.0": [{ name: "@scope/weak" }], "(MIT OR MPL-2.0)": [{ name: "either" }], MIT: [{ name: "free" }] };
  const base = { all: tree, prod: {}, exceptions: { exceptions: [] }, today };
  const want = ["@scope/weak: it is patched, and MPL-2.0 passes only for a package used as published"];
  const inLock = ["@scope/weak", "either", "free"].map((name) => `  '${name}@1.0.0':\n    hash: abc\n`).join("");

  it("fails under a weak copyleft, however the patch is recorded", () => {
    assert.deepEqual(check(base), []);
    assert.deepEqual(check({ ...base, lock: `lockfileVersion: '9.0'\n\npatchedDependencies:\n${inLock}` }), want);
    const manifests = [{ pnpm: { patchedDependencies: { "@scope/weak@1.0.0": "patches/x.patch" } } }];
    assert.deepEqual(check({ ...base, manifests }), want);
    const patches = ["@scope+weak+1.0.0.patch", "either+1.0.0.patch", "free+1.0.0.patch"];
    assert.deepEqual(check({ ...base, patches }), want);
    assert.deepEqual(check({ ...base, patches: ["parent++@scope+weak+1.0.0.patch"] }), want);
  });
});

describe("the command", () => {
  it("names in an error the file and the place, and refuses a path inside the project that a link leads out of it", () => {
    const at = mkdtempSync(path.join(tmpdir(), "licence-exceptions-"));
    const project = path.join(at, "project");
    const outside = path.join(at, "project-2");
    for (const folder of [project, outside, path.join(outside, "patches")]) {
      mkdirSync(folder);
    }
    for (const folder of [project, outside]) {
      writeFileSync(path.join(folder, "all.json"), JSON.stringify(all));
      writeFileSync(path.join(folder, "prod.json"), "{}");
      writeFileSync(path.join(folder, "exceptions.json"), JSON.stringify(exceptions));
      writeFileSync(path.join(folder, "package.json"), "{}");
      writeFileSync(path.join(folder, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    }
    writeFileSync(path.join(project, "torn.json"), "planted-text {");
    symlinkSync(outside, path.join(project, "out"), "junction");
    symlinkSync(project, path.join(project, "in"), "junction");
    const start = (allFile, ...more) =>
      spawnSync(
        process.execPath,
        [path.join(here, "..", "check.mjs"), "--all", allFile, "--prod", "prod.json", "--exceptions", "exceptions.json", "--today", today, ...more],
        { cwd: project, encoding: "utf8" },
      );
    const refused = (got, said) => {
      assert.equal(got.status, 2, got.stdout);
      assert.match(got.stderr, said);
    };
    const torn = start("torn.json");
    refused(torn, /torn\.json is not JSON/);
    assert.doesNotMatch(torn.stdout + torn.stderr, /planted-text/);
    refused(start(path.join("out", "all.json")), /all\.json leads out of the project/);
    assert.equal(start(path.join("in", "all.json")).status, 0);
    assert.equal(start(path.join(outside, "all.json")).status, 0);
    symlinkSync(path.join(outside, "patches"), path.join(project, "patches"), "junction");
    refused(start("all.json"), /patches leads out of the project/);
    rmSync(path.join(project, "patches"));
    for (const name of ["package.json", "pnpm-lock.yaml"]) {
      rmSync(path.join(project, name));
      symlinkSync(path.join(outside, name), path.join(project, name));
      refused(start("all.json"), new RegExp(`${name} leads out of the project`));
      rmSync(path.join(project, name));
      writeFileSync(path.join(project, name), name === "package.json" ? "{}" : "lockfileVersion: '9.0'\n");
    }
    rmSync(at, { recursive: true, force: true });
  });

  const scratch = mkdtempSync(path.join(tmpdir(), "licence-exceptions-"));
  after(() => rmSync(scratch, { recursive: true, force: true }));
  const file = (name, value) => {
    const at = path.join(scratch, name);
    writeFileSync(at, JSON.stringify(value));
    return at;
  };
  const text = (name, value) => {
    const at = path.join(scratch, name);
    writeFileSync(at, value);
    return at;
  };
  const run = (day, list = all, script = path.join(here, "..", "check.mjs"), more = [], flags = []) =>
    spawnSync(
      process.execPath,
      [
        ...flags,
        script,
        "--all",
        file("all.json", list),
        "--prod",
        file("prod.json", {}),
        "--exceptions",
        file("exceptions.json", exceptions),
        "--today",
        day,
        "--manifest",
        file("package.json", {}),
        "--lock",
        text("pnpm-lock.yaml", "lockfileVersion: '9.0'\n"),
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
    for (const flags of [[], ["--preserve-symlinks-main"]]) {
      const expired = run("2027-06-23", all, path.join(link, "check.mjs"), [], flags);
      assert.equal(expired.status, 1, flags.join());
      assert.match(expired.stdout, /expired after 2027-06-22/);
    }
  });

  it("reads the manifests and the patches folder it is given", () => {
    const found = run(today, all, undefined, ["--manifest", file("web.json", { dependencies: { gone: "1.0.0" } })]);
    assert.equal(found.status, 1);
    assert.match(found.stdout, /gone: package.json declares it/);
    assert.equal(run(today, all, undefined, ["--patches", path.join(scratch, "none")]).status, 2);
  });

  it("reads a project's own list from --allowed", () => {
    const found = run(today, all, undefined, ["--allowed", file("allowed.json", { allowed: ["MIT", "GPL-3.0-only"] })]);
    assert.equal(found.status, 1);
    assert.match(found.stdout, /allowed list: GPL-3.0-only never passes by the list/);
  });
});

const preset = (name) =>
  JSON.parse(readFileSync(new URL(`../../../held/licences/${name}`, import.meta.url), "utf8"));

it("holds the preset: the book's list, a tree on it passes and a planted one fails", () => {
  assert.deepEqual(preset("allowed.json").allowed, [...allowed]);
  const run = (list) =>
    check({
      all: list,
      prod: list,
      exceptions: preset("licence-exceptions.json"),
      allowed: preset("allowed.json"),
      today: "2027-01-01",
    });
  assert.deepEqual(run({ MIT: [{ name: "good" }], "MPL-2.0": [{ name: "also-good" }] }), []);
  for (const licence of ["GPL-3.0-only", "WTFPL", "Unknown"]) {
    assert.equal(run({ MIT: [{ name: "good" }], [licence]: [{ name: "planted" }] }).length, 1, licence);
  }
  assert.equal(run({}).length, 1);
});
