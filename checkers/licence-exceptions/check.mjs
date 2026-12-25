// Holds the licence rules over the package manager's own licence list: every
// package's licence is on the list, every direct dependency is in it, a patched
// package is not under a weak copyleft, and a dated exception covers one named
// package and one licence, only as a development dependency, until it expires.
// It reads the output of `pnpm licenses list --json`, the manifests, the lock
// file and the patches folder, and scans no package files.
//
// check.mjs reads no disk and starts nothing; cli.mjs is the command line.
import { openInput } from "./input.mjs";
// The ids the rulebook has judged, each permissive, weak or strong copyleft.
import classes from "./classes.json" with { type: "json" };

// The book's allowed licences (supply.licences.1), used when a project gives no
// list of its own. MPL-2.0 is allowed for a package used as published, which a
// licence list cannot show: review holds it.
export const allowed = new Set([
  "MIT",
  "MIT-0",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "0BSD",
  "BlueOak-1.0.0",
  "MPL-2.0",
  "CC0-1.0",
  "Unlicense",
  "PSF-2.0",
  "Python-2.0",
  "CC-BY-3.0",
]);

const classOf = (id) => (Object.hasOwn(classes, id) ? classes[id] : undefined);

// A licence that passes only for a package used as published.
const weak = /(^|[\s(])(MPL|LGPL|EPL|CDDL)-/;

// One id, perhaps with an exception; anything else is not SPDX text.
const operand = /^[A-Za-z0-9.+-]+( WITH [A-Za-z0-9.-]+)?$/;

const declaring = ["dependencies", "devDependencies", "optionalDependencies"];

const fields = ["package", "licence", "expires", "reason"];

// satisfies reads one SPDX id, or ids joined by OR alone or by AND alone, in
// at most one pair of parentheses. Anything else is not on the list.
export function satisfies(expression, list = allowed) {
  const text = expression.replace(/^\((.*)\)$/, "$1");
  const either = text.includes(" OR ") && !text.includes(" AND ");
  const ids = text.split(either ? " OR " : " AND ");
  if (!ids.every((id) => operand.test(id))) {
    return false;
  }
  return either ? ids.some((id) => list.has(id)) : ids.every((id) => list.has(id));
}

// listed reads a project's own list: it may name a permissive id, and a weak
// one the book's list holds. Each other word is a finding. Without a list of its
// own, the book's stands.
function listed(own) {
  if (own === undefined) {
    return { list: allowed, refused: [] };
  }
  const ids = own?.allowed;
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string" && id !== "")) {
    throw new Error("the allowed file holds no list of licence ids named allowed");
  }
  const list = new Set();
  const refused = [];
  ids.forEach((id, i) => {
    if (/[\s()]/.test(id)) {
      refused.push([i, `allowed list: ${id} is not one licence id`]);
    } else if (classOf(id) === undefined) {
      refused.push([i, `allowed list: ${id}: the rulebook has not judged it`]);
    } else if (classOf(id) !== "permissive" && !allowed.has(id)) {
      refused.push([i, `allowed list: ${id} never passes by the list`]);
    } else {
      list.add(id);
    }
  });
  return { list, refused };
}

function isDay(text) {
  const t = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === text;
}

// blame runs a reading of one input, and marks an error with that input.
function blame(input, read) {
  try {
    return read();
  } catch (error) {
    error.input ??= input;
    throw error;
  }
}

// installed reads one licence list into [package, licence, place] rows.
function installed(list, file) {
  if (list === null || typeof list !== "object" || Array.isArray(list) || "error" in list) {
    throw new Error(`${file} is not a licence list`);
  }
  return Object.entries(list).flatMap(([licence, packages]) => {
    if (!Array.isArray(packages)) {
      throw new Error(`${file} is not a licence list`);
    }
    return packages.map((one, i) => {
      const name = one?.name;
      if (typeof name !== "string" || name === "") {
        throw new Error(`${file} names a package with no name`);
      }
      return [name, licence, [licence, i, "name"]];
    });
  });
}

// nameOf reads the package's name from name@version, as a lock key or an alias
// writes it.
function nameOf(key) {
  const text = key.replace(/^'(.*)'$/, "$1").replace(/\(.*$/, "");
  const at = text.lastIndexOf("@");
  return at > 0 ? text.slice(0, at) : text;
}

// locked reads a pnpm lock file, version 9: the folders of its install, the
// packages it patches, and those every one of whose installs it marks optional.
function locked(text) {
  if (!/^lockfileVersion: '?9\./m.test(text)) {
    throw new Error("the lock file is not a pnpm lock of version 9");
  }
  const patched = [];
  const installs = [];
  const importers = [];
  let block;
  for (const line of text.split(/\r?\n/)) {
    const top = /^([A-Za-z]+):/.exec(line);
    const key = /^ {2}(\S.*?):(\s|$)/.exec(line);
    if (top) {
      block = top[1];
    } else if (key && block === "importers") {
      importers.push(key[1].replace(/^'(.*)'$/, "$1"));
    } else if (key && block === "patchedDependencies") {
      patched.push(nameOf(key[1]));
    } else if (key && block === "snapshots") {
      installs.push({ name: nameOf(key[1]), optional: false });
    } else if (block === "snapshots" && /^ {4}optional: true$/.test(line)) {
      if (installs.length > 0) {
        installs.at(-1).optional = true;
      }
    }
  }
  const needed = new Set(installs.filter((one) => !one.optional).map((one) => one.name));
  const optional = new Set(installs.map((one) => one.name).filter((name) => !needed.has(name)));
  return { patched, optional, importers };
}

// patchedByFile reads the package from a patch-package file name, such as
// @scope+name+1.0.0.patch or parent++child+1.0.0.patch.
function patchedByFile(file) {
  const parts = file.replace(/\.patch$/, "").split("++").at(-1).split("+");
  return parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
}

// missing answers a finding for each direct dependency the list does not hold,
// at the manifest that declares it. Our own workspace and linked folders are not
// packages the list holds.
function missing(manifests, held, optional) {
  return manifests.flatMap((manifest, i) =>
    blame(`manifest ${i}`, () => {
      if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) {
        throw new Error("a manifest is not a package.json");
      }
      return declaring.flatMap((field) =>
        Object.entries(manifest[field] ?? {}).flatMap(([name, spec]) => {
          if (typeof spec !== "string") {
            throw new Error(`the version of ${name} is not text`);
          }
          if (/^(workspace|link):/.test(spec)) {
            return [];
          }
          const real = spec.startsWith("npm:") ? nameOf(spec.slice(4)) : name;
          const line = `${name}: package.json declares it, and the list does not hold it: is it installed?`;
          return held.has(real) || optional.has(real) ? [] : [[["spdx"], line, { input: `manifest ${i}`, keys: [field, name] }]];
        }),
      );
    }),
  );
}

// judge answers each finding as one line; none means all three rules hold. today
// is a YYYY-MM-DD, and an exception is good through its expiry day.
export function judge(inputs) {
  // One line for a dependency, however many manifests declare it.
  const seen = new Set();
  return judged(inputs).flatMap(([, line, at]) => {
    const again = at?.input.startsWith("manifest") && seen.has(line);
    seen.add(line);
    return again ? [] : [line];
  });
}

// An exception that does not cover its package fails the list as much as itself.
const uncovered = ["allowlist", "exceptions"];

// judged answers each finding with the entries it belongs to.
function judged({ all, prod, exceptions, today, allowed: own, manifests = [], lock, patches = [] }) {
  if (!isDay(today)) {
    throw new Error(`today ${today} is not a day`);
  }
  blame("exceptions", () => {
    if (!Array.isArray(exceptions?.exceptions)) {
      throw new Error("the exceptions file holds no list named exceptions");
    }
  });
  const { list, refused } = blame("allowed", () => listed(own));
  const packages = blame("all", () => installed(all, "the full list"));
  const shipped = new Set(blame("prod", () => installed(prod, "the shipped list")).map(([name]) => name));
  if (packages.length === 0) {
    return [[["spdx"], "the full list holds no package: was anything installed?"]];
  }

  const { patched: inLock, optional } =
    lock === undefined ? { patched: [], optional: new Set() } : blame("lock", () => locked(lock));
  const patched = new Set([
    ...inLock,
    ...manifests.flatMap((manifest) => Object.keys(manifest?.pnpm?.patchedDependencies ?? {}).map(nameOf)),
    ...patches.filter((file) => file.endsWith(".patch")).map(patchedByFile),
  ]);
  const held = new Set(packages.map(([name]) => name));
  const published = new Set([...list].filter((id) => !weak.test(id)));

  const found = [
    ...refused.map(([i, line]) => [["allowlist"], line, { input: "allowed", keys: ["allowed", i] }]),
    ...missing(manifests, held, optional),
  ];
  const note = (entries, line, at) => found.push([entries, line, at]);
  const excepted = new Map();
  const records = new Map();
  exceptions.exceptions.forEach((entry, i) => {
    const at = { input: "exceptions", keys: ["exceptions", i] };
    const fault = (entries, line) => note(entries, line, at);
    const keys = Object.keys(entry ?? {});
    const whole =
      keys.every((key) => fields.includes(key)) &&
      fields.every((key) => typeof entry?.[key] === "string" && entry[key].trim() !== "");
    if (!whole) {
      fault(["exceptions"], `exception ${i + 1}: it holds ${fields.join(", ")}, each as text, and nothing else`);
      return;
    }
    const { package: name, licence, expires } = entry;
    if (/[*?]/.test(name)) {
      fault(["exceptions"], `${name}: an exception names one package, with no pattern`);
    } else if (/[\s()]/.test(licence)) {
      fault(["exceptions"], `${name}: an exception names one licence, not ${licence}`);
    } else if (excepted.has(name)) {
      fault(["exceptions"], `${name}: a second exception for one package, which has one licence`);
    } else if (classOf(licence) === undefined) {
      fault(["exceptions"], `${name}: ${licence}: the rulebook has not judged it, so no exception admits it`);
    } else if (classOf(licence) === "strong") {
      fault(["exceptions"], `${name}: ${licence} is strong copyleft, which no exception admits`);
    } else if (!isDay(expires)) {
      fault(["exceptions"], `${name}: expires ${expires} is not a day`);
    } else {
      if (today > expires) {
        fault(uncovered, `${name}: its exception expired after ${expires}`);
      }
      if (shipped.has(name)) {
        fault(uncovered, `${name}: it ships, and an exception covers a development dependency only`);
      }
      excepted.set(name, licence);
      records.set(name, at);
    }
  });

  for (const [name, licence, keys] of packages) {
    const at = { input: "all", keys };
    if (patched.has(name) && weak.test(licence) && !satisfies(licence, published)) {
      note(["allowlist"], `${name}: it is patched, and ${licence} passes only for a package used as published`, at);
    }
    if (satisfies(licence, list)) {
      continue;
    }
    const covered = excepted.get(name);
    if (covered === undefined) {
      const entries = readable(licence) ? ["allowlist"] : ["allowlist", "spdx"];
      note(entries, `${name}: ${licence} is not on the allowlist, and no exception names the package`, at);
    } else if (covered !== licence) {
      note(uncovered, `${name}: its licence is ${licence}, and its exception covers ${covered} alone`, records.get(name));
    }
  }
  return found;
}

// readable says whether a licence is SPDX text. Unknown and UNLICENSED say
// that there is none.
function readable(licence) {
  const ids = licence.replace(/[()]/g, "").split(/ (?:OR|AND) /);
  return ids.every((id) => operand.test(id) && !/^(unknown|unlicensed)$/i.test(id));
}

// Each entry: what it reads beside the full list, and what of that it cannot do
// without.
export const ENTRIES = {
  allowlist: {
    reads: ["prod", "exceptions", "allowed", "lock", "manifest", "patches"],
    needs: ["pnpm-lock.yaml"],
  },
  spdx: { reads: ["lock", "manifest"], needs: ["pnpm-lock.yaml"] },
  exceptions: { reads: ["prod", "exceptions", "allowed"], needs: ["prod", "licence-exceptions.json"] },
};

const named = { exceptions: "licence-exceptions.json", allowed: "allowed.json", lock: "pnpm-lock.yaml" };

// rootOf answers a path's folder, ending in a slash, or nothing at the top.
const rootOf = (file) => file.slice(0, file.lastIndexOf("/") + 1);

// lineOf answers the line of the value at these keys in a JSON text that
// parses, or 1.
function lineOf(text, keys) {
  const tokens = [...text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g)];
  const want = JSON.stringify(keys);
  let next = 0;
  let at;
  const value = (path) => {
    const token = tokens[next++];
    if (JSON.stringify(path) === want) {
      at = token.index;
    }
    if (token[0] !== "{" && token[0] !== "[") {
      return;
    }
    for (let i = 0; next < tokens.length && !/^[}\]]$/.test(tokens[next][0]); i++) {
      let key = i;
      if (token[0] === "{") {
        key = JSON.parse(tokens[next][0]);
        next += 2;
      }
      value([...path, key]);
      if (tokens[next]?.[0] === ",") {
        next++;
      }
    }
    next++;
  };
  value([]);
  return at === undefined ? 1 : text.slice(0, at).split("\n").length;
}

// rootAt answers the project's folder: that of the lock file nearest the top, or, with no lock, of the
// exceptions file nearest it. Two at one depth do not settle it.
function rootAt(tracked) {
  const depth = (file) => file.split("/").length;
  for (const name of ["pnpm-lock.yaml", "licence-exceptions.json"]) {
    const [first, second] = tracked
      .filter((file) => file.slice(rootOf(file).length) === name)
      .sort((a, b) => depth(a) - depth(b));
    if (second !== undefined && depth(first) === depth(second)) {
      return { unsettled: `two files named ${name} at one depth, ${first} and ${second}` };
    }
    if (first !== undefined) {
      return { root: rootOf(first) };
    }
  }
  return { root: "" };
}

// tree reads one project: the two licence lists `made` holds, and its tracked files.
function tree(files, made, root, own) {
  const shipped = typeof made.prod?.path === "string" && typeof made.prod.text === "string";
  const has = (name) => (name === "prod" ? shipped : own.includes(root + name));
  // The manifests are those of the folders the lock names, and no other.
  let manifests;
  const installed = () => {
    manifests ??= blame("lock", () => {
      const { importers } = locked(files[root + named.lock]);
      if (importers.length === 0) {
        throw new Error("the lock file names no folder under importers");
      }
      return importers.map((at) => {
        const file = `${root}${at === "." ? "" : `${at}/`}package.json`;
        if (!Object.hasOwn(files, file)) {
          throw new Error(`it names the folder ${at}, and ${file} is not there`);
        }
        return file;
      });
    });
    return manifests;
  };
  const pathOf = (input) => {
    if (input === "all" || input === "prod") {
      return made[input].path;
    }
    return input.startsWith("manifest ") ? installed()[Number(input.slice(9))] : root + named[input];
  };
  const textOf = (input) => (input === "all" || input === "prod" ? made[input].text : files[pathOf(input)]);
  const parse = (input) => blame(input, () => JSON.parse(textOf(input)));
  const inputs = (reads) => {
    const wants = (input, name) => reads.includes(input) && has(name);
    const read = {
      all: parse("all"),
      prod: wants("prod", "prod") ? parse("prod") : {},
      exceptions: wants("exceptions", "licence-exceptions.json") ? parse("exceptions") : { exceptions: [] },
      allowed: wants("allowed", "allowed.json") ? parse("allowed") : undefined,
      lock: wants("lock", "pnpm-lock.yaml") ? textOf("lock") : undefined,
      manifests: reads.includes("manifest") ? installed().map((file, i) => parse(`manifest ${i}`)) : [],
      patches: reads.includes("patches")
        ? own.filter((file) => file.startsWith(`${root}patches/`)).map((file) => file.slice(`${root}patches/`.length))
        : [],
    };
    // Without the shipped list no exception can be known to cover only what stays home.
    if (reads.includes("prod") && !shipped && read.exceptions?.exceptions?.length > 0) {
      throw new Error("there are exceptions and no list of what ships, made.prod");
    }
    return read;
  };
  return { has, inputs, pathOf, textOf };
}

/**
 * check({ entries, files }) gives { findings: [{ entry, path, line, message }], notJudged: [{ entry, reason }] }.
 * An entry's `made` holds the two licence lists, {path, text} each: all, and prod (the list with --prod).
 * files are the tracked ones: by name the lock file, beside it licence-exceptions.json, patches/ and a
 * project's own allowed.json where it has one, and the package.json of each folder the lock names under
 * importers. An option `today` sets the day.
 */
export function check(input) {
  input = openInput(input);
  const findings = [];
  const notJudged = [];
  for (const { entry, options, made } of input.entries ?? []) {
    const no = (reason) => notJudged.push({ entry, reason });
    if (!Object.hasOwn(ENTRIES, entry)) {
      no("this checker has no such entry");
      continue;
    }
    if (typeof made?.all?.path !== "string" || typeof made.all.text !== "string") {
      no("no licence list: made.all is not filled");
      continue;
    }
    const files = input.files ?? {};
    const tracked = Object.keys(files)
      .filter((file) => !/(^|\/)node_modules\//.test(file))
      .sort();
    const { root, unsettled } = rootAt(tracked);
    if (unsettled !== undefined) {
      no(unsettled);
      continue;
    }
    const own = tracked.filter((file) => file.startsWith(root));
    const list = made.all.path;
    const { has, inputs, pathOf, textOf } = tree(files, made, root, own);
    const { reads, needs } = ENTRIES[entry];
    const absent = needs.filter((name) => !has(name));
    if (absent.length > 0) {
      no(`${list}: no ${absent.map((name) => (name === "prod" ? "made.prod" : name)).join(" and no ")}`);
      continue;
    }
    try {
      const read = inputs(reads);
      const today = options?.today ?? new Date().toISOString().slice(0, 10);
      const lines = judged({ ...read, today });
      if (entry !== "spdx" && installed(read.all, "the full list").length === 0) {
        no(`${list} holds no package: was anything installed?`);
        continue;
      }
      for (const [entries, message, at] of lines) {
        if (entries.includes(entry)) {
          const path = at === undefined ? list : pathOf(at.input);
          const line = at === undefined ? 1 : lineOf(textOf(at.input), at.keys);
          findings.push({ entry, path, line, message });
        }
      }
    } catch (error) {
      no(`${error.input === undefined ? list : pathOf(error.input)}: ${error.message}`);
    }
  }
  return { findings, notJudged };
}
