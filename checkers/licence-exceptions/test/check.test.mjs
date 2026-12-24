// The checker on the licence list pnpm 11.29.1 wrote for eslint 10.17.0,
// eslint-plugin-sonarjs 4.2.3 and typescript 6.0.3, all development
// dependencies (its paths and descriptions left out), and on planted faults.
// The day is always given, so no result depends on the day the test runs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ENTRIES, allowed, check, judge, satisfies } from "../check.mjs";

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
    assert.deepEqual(judge(clean), []);
  });

  it("passes on the day an exception expires", () => {
    assert.deepEqual(judge({ ...clean, today: "2027-06-22" }), []);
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
      assert.deepEqual(judge({ ...clean, ...change }), want);
    });
  }

  const own = (change) => ({ allowed: change([...allowed]) });

  it("makes MPL-2.0 a finding when a project's list leaves it out", () => {
    const list = { ...all, "MPL-2.0": [{ name: "unmodified" }] };
    assert.deepEqual(judge({ ...clean, all: list }), []);
    assert.deepEqual(judge({ ...clean, all: list, allowed: own((ids) => ids.filter((id) => id !== "MPL-2.0")) }), [
      "unmodified: MPL-2.0 is not on the allowlist, and no exception names the package",
    ]);
  });

  it("takes no licence the rulebook has not judged from a project's list", () => {
    const list = { ...all, Zlib: [{ name: "data" }] };
    assert.deepEqual(judge({ ...clean, all: list, allowed: own((ids) => [...ids, "Zlib"]) }), [
      "allowed list: Zlib: the rulebook has not judged it",
      "data: Zlib is not on the allowlist, and no exception names the package",
    ]);
  });

  it("refuses by name what a project's list may never hold", () => {
    const never = ["GPL-3.0-only", "AGPL-3.0-or-later", "LGPL-3.0-only", "SSPL-1.0", "EUPL-1.2", "EPL-2.0"];
    const unjudged = ["UNLICENSED", "Unknown", "GPLv3", "AGPLv3", "Proprietary", "constructor"];
    for (const [ids, said] of [[never, " never passes by the list"], [unjudged, ": the rulebook has not judged it"]]) {
      for (const id of ids) {
        const found = judge({ ...clean, all: { ...all, [id]: [{ name: "x" }] }, allowed: own((list) => [...list, id]) });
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

  // An id of the list that reads as no licence, such as Unknown, would be admitted by an exception.
  it("judges only ids that read as a licence", () => {
    for (const id of Object.keys(read("../classes.json"))) {
      assert.match(id, /^[A-Za-z0-9.+-]+( WITH [A-Za-z0-9.-]+)?$/);
      assert.doesNotMatch(id, /^(unknown|unlicensed)$/i);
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
        assert.deepEqual(judge(excepting(id)), [said(id), `x: ${id} is not on the allowlist, and no exception names the package`]);
      }
    }
  });

  it("admits the other weak families by an exception", () => {
    for (const id of ["LGPL-2.1-or-later", "EPL-2.0", "CDDL-1.0"]) {
      assert.deepEqual(judge(excepting(id)), [], id);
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
      const found = judge({ ...clean, all: { ...all, [licence]: [{ name: "x" }] } });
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
    assert.deepEqual(judge({ ...base, manifests }), [gone("gone"), gone("also")]);
  });

  it("reads an alias by its real name, and skips our own folders", () => {
    const dependencies = { short: "npm:@scope/real@1.0.0", ours: "workspace:*", near: "link:../near" };
    assert.deepEqual(judge({ ...base, manifests: [{ dependencies }] }), []);
  });

  it("excuses one only when the lock file marks every install of it optional", () => {
    const manifests = [{ optionalDependencies: { "@os/binary": "1.0.0" } }];
    const optional = "  '@os/binary@1.0.0':\n    optional: true\n";
    assert.deepEqual(judge({ ...base, manifests, lock: lock(optional) }), []);
    for (const held of ["  '@os/binary@1.0.0': {}\n", `${optional}\n  '@os/binary@2.0.0': {}\n`]) {
      assert.deepEqual(judge({ ...base, manifests, lock: lock(held) }), [gone("@os/binary")]);
    }
  });

  it("refuses a lock file it cannot read", () => {
    assert.throws(() => judge({ ...base, lock: "lockfileVersion: '6.0'\n" }), /version 9/);
  });
});

describe("a patched package", () => {
  const tree = { "MPL-2.0": [{ name: "@scope/weak" }], "(MIT OR MPL-2.0)": [{ name: "either" }], MIT: [{ name: "free" }] };
  const base = { all: tree, prod: {}, exceptions: { exceptions: [] }, today };
  const want = ["@scope/weak: it is patched, and MPL-2.0 passes only for a package used as published"];
  const inLock = ["@scope/weak", "either", "free"].map((name) => `  '${name}@1.0.0':\n    hash: abc\n`).join("");

  it("fails under a weak copyleft, however the patch is recorded", () => {
    assert.deepEqual(judge(base), []);
    assert.deepEqual(judge({ ...base, lock: `lockfileVersion: '9.0'\n\npatchedDependencies:\n${inLock}` }), want);
    const manifests = [{ pnpm: { patchedDependencies: { "@scope/weak@1.0.0": "patches/x.patch" } } }];
    assert.deepEqual(judge({ ...base, manifests }), want);
    const patches = ["@scope+weak+1.0.0.patch", "either+1.0.0.patch", "free+1.0.0.patch"];
    assert.deepEqual(judge({ ...base, patches }), want);
    assert.deepEqual(judge({ ...base, patches: ["parent++@scope+weak+1.0.0.patch"] }), want);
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
        [path.join(here, "..", "cli.mjs"), "--all", allFile, "--prod", "prod.json", "--exceptions", "exceptions.json", "--today", today, ...more],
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
  const run = (day, list = all, script = path.join(here, "..", "cli.mjs"), more = [], flags = []) =>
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
      const expired = run("2027-06-23", all, path.join(link, "cli.mjs"), [], flags);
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

// given is a runner's input: the files at `lists` are handed over as made, and are not among files.
const given = (all, lists, options) => {
  const files = { ...all };
  const made = {};
  for (const [name, at] of Object.entries(lists)) {
    if (Object.hasOwn(files, at)) {
      made[name] = { path: at, text: files[at] };
      delete files[at];
    }
  }
  return (entry) => ({ entries: [{ entry, options: options ?? { today }, made }], files });
};
const lists = { all: "all.json", prod: "prod.json" };
const lockOf = (...folders) => `lockfileVersion: '9.0'\n\nimporters:\n\n${folders.map((at) => `  ${at}: {}\n`).join("")}`;

const preset = (name) =>
  JSON.parse(readFileSync(new URL(`../../../held/licences/${name}`, import.meta.url), "utf8"));

it("holds the preset: the book's list, a tree on it passes and a planted one fails", () => {
  assert.deepEqual(preset("allowed.json").allowed, [...allowed]);
  const run = (list) =>
    judge({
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

describe("an entry", () => {
  const lock = lockOf(".");
  const tree = (licence, more = {}) => {
    const list = JSON.stringify(licence === undefined ? {} : { [licence]: [{ name: "here" }] });
    return {
      "web/all.json": list,
      "web/prod.json": "{}",
      "web/licence-exceptions.json": '{ "exceptions": [] }',
      "web/pnpm-lock.yaml": lock,
      "web/package.json": JSON.stringify({ dependencies: { here: "1.0.0" } }),
      ...more,
    };
  };
  const run = (entry, files) => check(given(files, { all: "web/all.json", prod: "web/prod.json" }, { today })(entry));
  it("is judged as of today where no option names a day", () => {
    const made = { all: "web/all.json", prod: "web/prod.json" };
    assert.deepEqual(check(given(tree("MIT"), made, {})("allowlist")), { findings: [], notJudged: [] });
  });

  const counts = (files) => ["allowlist", "spdx", "exceptions"].map((entry) => run(entry, files).findings.length);
  const excepted = (expires, licence = "GPL-3.0-only") =>
    JSON.stringify({ exceptions: [{ package: "here", licence, expires, reason: "a tool" }] });

  it("takes its own findings and no other", () => {
    assert.deepEqual(counts(tree("MIT")), [0, 0, 0]);
    assert.deepEqual(counts(tree("GPL-3.0-only")), [1, 0, 0]);
    assert.deepEqual(counts(tree("SEE LICENSE IN LICENSE")), [1, 1, 0]);
    assert.deepEqual(counts(tree("Unknown")), [1, 1, 0]);
    const expired = tree("GPL-3.0-only", { "web/licence-exceptions.json": excepted("2026-01-01") });
    assert.deepEqual(counts(expired), [1, 0, 1]);
  });

  it("names the file of a finding", () => {
    assert.equal(run("allowlist", tree("GPL-3.0-only")).findings[0].path, "web/all.json");
  });

  it("finds a declared dependency that is not installed, in a workspace's manifest too", () => {
    const app = { "web/app/package.json": JSON.stringify({ dependencies: { gone: "1.0.0" } }) };
    const files = tree("MIT", { ...app, "web/pnpm-lock.yaml": lockOf(".", "app") });
    assert.match(run("spdx", files).findings[0].message, /^gone: package.json declares it/);
  });

  it("fails an empty tree under spdx, and does not judge it elsewhere", () => {
    assert.equal(run("spdx", tree()).findings.length >= 1, true);
    for (const entry of ["allowlist", "exceptions"]) {
      const { findings, notJudged } = run(entry, tree());
      assert.deepEqual([findings.length, notJudged.length], [0, 1], entry);
    }
  });

  it("without its input says why, and is never green", () => {
    const { "web/pnpm-lock.yaml": _, ...unlocked } = tree("MIT");
    for (const [entry, files] of [
      ["allowlist", {}],
      ["allowlist", unlocked],
      ["spdx", tree("MIT", { "web/all.json": "not json" })],
      ["exceptions", tree("MIT", { "web/licence-exceptions.json": "{}" })],
      ["nothing", tree("MIT")],
    ]) {
      const { findings, notJudged } = run(entry, files);
      assert.deepEqual([findings.length, notJudged.length], [0, 1], entry);
    }
  });
});

const pairs = { allowlist: "supply.licences.1", spdx: "supply.licences.2", exceptions: "supply.licences.3" };
const side = (rule, name) => {
  const dir = path.join(here, "pairs", rule, "1", name);
  return Object.fromEntries(readdirSync(dir).map((file) => [file, readFileSync(path.join(dir, file), "utf8")]));
};

describe("each entry over its own pair", () => {
  it("has a pair for every entry", () => {
    assert.deepEqual(Object.keys(pairs).sort(), Object.keys(ENTRIES).sort());
  });
  for (const [entry, rule] of Object.entries(pairs)) {
    it(`${entry} over ${rule}`, () => {
      const run = (name) => check(given(side(rule, name), lists)(entry));
      assert.deepEqual(run("good"), { findings: [], notJudged: [] });
      const { findings, notJudged } = run("bad");
      assert.deepEqual([findings.length > 0, notJudged], [true, []]);
    });
  }
});

describe("an entry's faults", () => {
  const record = (licence, name = "here") => ({ package: name, licence, expires: "2999-01-01", reason: "a tool" });
  const json = (value) => JSON.stringify(value, null, 2);
  const files = (licence, more = {}) => ({
    "all.json": json({ [licence]: [{ name: "here" }] }),
    "prod.json": "{}",
    "licence-exceptions.json": json({ exceptions: [] }),
    "pnpm-lock.yaml": lockOf("."),
    "package.json": json({ dependencies: { here: "1.0.0" } }),
    ...more,
  });
  const run = (entry, all) => check(given(all, lists, { today })(entry));
  const at = ({ findings }) => findings.map((f) => `${f.path}:${f.line}`);
  const counts = ({ findings, notJudged }) => [findings.length, notJudged.length];

  it("lets no exception cover what is no licence", () => {
    for (const licence of ["Unknown", "UNLICENSED"]) {
      const given = files(licence, { "licence-exceptions.json": json({ exceptions: [record(licence)] }) });
      assert.deepEqual(["allowlist", "spdx", "exceptions"].map((entry) => run(entry, given).findings.length), [1, 1, 1]);
    }
  });

  it("does not judge the list with exceptions and no shipped list", () => {
    const { "prod.json": _, ...given } = files("GPL-3.0-only", {
      "licence-exceptions.json": json({ exceptions: [record("GPL-3.0-only")] }),
    });
    assert.deepEqual(counts(run("allowlist", given)), [0, 1]);
  });

  it("leaves an entry alone when a file it does not read is broken", () => {
    for (const name of ["licence-exceptions.json", "prod.json", "allowed.json"]) {
      const given = files("MIT", { [name]: "{" });
      assert.deepEqual(counts(run("spdx", given)), [0, 0], name);
      const { notJudged } = run("allowlist", given);
      assert.equal(notJudged.length, 1, name);
      assert.ok(notJudged[0].reason.startsWith(`${name}: `), notJudged[0].reason);
    }
    const { "pnpm-lock.yaml": _, ...unlocked } = files("MIT");
    assert.deepEqual(counts(run("exceptions", unlocked)), [0, 0]);
  });

  it("names the record's file and line", () => {
    assert.deepEqual(at(run("allowlist", files("GPL-3.0-only"))), ["all.json:4"]);
    const manifest = files("MIT", { "package.json": json({ dependencies: { here: "1", gone: "1" } }) });
    assert.deepEqual(at(run("spdx", manifest)), ["package.json:4"]);
    const two = json({ exceptions: [record("MIT", "other"), record("MIT", "a*")] });
    assert.deepEqual(at(run("exceptions", files("MIT", { "licence-exceptions.json": two }))), ["licence-exceptions.json:9"]);
    const own = files("MIT", { "allowed.json": json({ allowed: ["MIT", "GPL-3.0-only"] }) });
    assert.deepEqual(at(run("allowlist", own)), ["allowed.json:4"]);
    const mismatch = files("GPL-3.0-only", { "licence-exceptions.json": json({ exceptions: [record("ISC")] }) });
    assert.deepEqual(at(run("allowlist", mismatch)), ["licence-exceptions.json:3"]);
  });

  it("says which file has the unexpected shape", () => {
    for (const [name, text] of [
      ["package.json", json({ dependencies: { here: 1 } })],
      ["all.json", json({ MIT: [null] })],
    ]) {
      const { notJudged } = run("spdx", files("MIT", { [name]: text }));
      assert.ok(notJudged[0].reason.startsWith(`${name}: `), notJudged[0].reason);
      assert.doesNotMatch(notJudged[0].reason, /Cannot|TypeError|not a function/);
    }
  });

  it("takes no list but the ones made holds", () => {
    assert.deepEqual(counts(check({ entries: [{ entry: "spdx" }], files: files("MIT") })), [0, 1]);
    const { "all.json": list, ...rest } = files("GPL-3.0-only");
    const elsewhere = { ...rest, "out/reports/all.json": list };
    const found = check(given(elsewhere, { all: "out/reports/all.json", prod: "prod.json" }, { today })("allowlist"));
    assert.deepEqual(at(found), ["out/reports/all.json:4"]);
  });

  it("reads the manifests of the folders the lock names, and no other", () => {
    const red = json({ dependencies: { gone: "1.0.0" } });
    const apart = {
      "test/fixtures/a/package.json": red,
      "sub/package.json": red,
      "sub/pnpm-lock.yaml": lockOf("."),
    };
    for (const entry of ["allowlist", "spdx"]) {
      assert.deepEqual(counts(run(entry, files("MIT", apart))), [0, 0], entry);
      const inside = { "packages/a/package.json": red, "pnpm-lock.yaml": lockOf(".", "'packages/a'") };
      assert.deepEqual(at(run("spdx", files("MIT", inside))), ["packages/a/package.json:3"]);
      const gone = run(entry, files("MIT", { "pnpm-lock.yaml": lockOf(".", "packages/a") }));
      assert.deepEqual(counts(gone), [0, 1], entry);
      assert.match(gone.notJudged[0].reason, /packages\/a\/package\.json is not there/);
    }
  });

  it("takes the project at its lock file, and does not guess between two", () => {
    const moved = Object.fromEntries(Object.entries(files("MIT")).map(([name, text]) => [`web/${name}`, text]));
    const at = (all) => check(given(all, { all: "web/all.json", prod: "web/prod.json" }, { today })("spdx"));
    assert.deepEqual(counts(at(moved)), [0, 0]);
    const two = { ...moved, "app/pnpm-lock.yaml": moved["web/pnpm-lock.yaml"] };
    assert.deepEqual(counts(at(two)), [0, 1]);
    assert.match(at(two).notJudged[0].reason, /app\/pnpm-lock\.yaml and web\/pnpm-lock\.yaml/);
  });
});
