// Holds the licence rules over the package manager's own licence list: every
// package's licence is on the list, every direct dependency is in it, a patched
// package is not under a weak copyleft, and a dated exception covers one named
// package and one licence, only as a development dependency, until it expires.
// It reads the output of `pnpm licenses list --json`, the manifests, the lock
// file and the patches folder, and scans no package files.
//
//   node check.mjs --all all.json --prod prod.json --exceptions exceptions.json
//     [--allowed allowed.json] [--today YYYY-MM-DD]
//     [--manifest package.json]... [--lock pnpm-lock.yaml] [--patches patches]
//
// all.json is `pnpm licenses list --json`, and prod.json the same with --prod,
// which is what ships. Exit 0 with no finding, 1 with findings, 2 when an
// input cannot be read: an error names the file and the place. The folder it is
// started in is the project's root, and a path inside the project that a link
// leads out of it is refused.
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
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
  for (const id of ids) {
    if (/[\s()]/.test(id)) {
      refused.push(`allowed list: ${id} is not one licence id`);
    } else if (classOf(id) === undefined) {
      refused.push(`allowed list: ${id}: the rulebook has not judged it`);
    } else if (classOf(id) !== "permissive" && !allowed.has(id)) {
      refused.push(`allowed list: ${id} never passes by the list`);
    } else {
      list.add(id);
    }
  }
  return { list, refused };
}

function isDay(text) {
  const t = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === text;
}

// installed reads one licence list into [package, licence] pairs.
function installed(list, file) {
  if (list === null || typeof list !== "object" || Array.isArray(list) || "error" in list) {
    throw new Error(`${file} is not a licence list`);
  }
  return Object.entries(list).flatMap(([licence, packages]) => {
    if (!Array.isArray(packages)) {
      throw new Error(`${file} is not a licence list`);
    }
    return packages.map(({ name }) => {
      if (typeof name !== "string" || name === "") {
        throw new Error(`${file} names a package with no name`);
      }
      return [name, licence];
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

// locked reads a pnpm lock file, version 9: the packages it patches, and those
// every one of whose installs it marks optional.
function locked(text) {
  if (!/^lockfileVersion: '?9\./m.test(text)) {
    throw new Error("the lock file is not a pnpm lock of version 9");
  }
  const patched = [];
  const installs = [];
  let block;
  for (const line of text.split(/\r?\n/)) {
    const top = /^([A-Za-z]+):/.exec(line);
    const key = /^ {2}(\S.*?):(\s|$)/.exec(line);
    if (top) {
      block = top[1];
    } else if (key && block === "patchedDependencies") {
      patched.push(nameOf(key[1]));
    } else if (key && block === "snapshots") {
      installs.push({ name: nameOf(key[1]), optional: false });
    } else if (block === "snapshots" && /^ {4}optional: true$/.test(line)) {
      installs.at(-1).optional = true;
    }
  }
  const needed = new Set(installs.filter((one) => !one.optional).map((one) => one.name));
  const optional = new Set(installs.map((one) => one.name).filter((name) => !needed.has(name)));
  return { patched, optional };
}

// patchedByFile reads the package from a patch-package file name, such as
// @scope+name+1.0.0.patch or parent++child+1.0.0.patch.
function patchedByFile(file) {
  const parts = file.replace(/\.patch$/, "").split("++").at(-1).split("+");
  return parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
}

// missing answers a finding for each direct dependency the list does not hold.
// Our own workspace and linked folders are not packages the list holds.
function missing(manifests, held, optional) {
  const found = new Set();
  for (const manifest of manifests) {
    if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) {
      throw new Error("a manifest is not a package.json");
    }
    for (const [name, spec] of declaring.flatMap((field) => Object.entries(manifest[field] ?? {}))) {
      if (/^(workspace|link):/.test(spec)) {
        continue;
      }
      const real = spec.startsWith("npm:") ? nameOf(spec.slice(4)) : name;
      if (!held.has(real) && !optional.has(real)) {
        found.add(`${name}: package.json declares it, and the list does not hold it: is it installed?`);
      }
    }
  }
  return [...found];
}

// check answers each finding as one line; none means the rule holds. today is
// a YYYY-MM-DD, and an exception is good through its expiry day.
export function check({ all, prod, exceptions, today, allowed: own, manifests = [], lock, patches = [] }) {
  if (!isDay(today)) {
    throw new Error(`today ${today} is not a day`);
  }
  if (!Array.isArray(exceptions?.exceptions)) {
    throw new Error("the exceptions file holds no list named exceptions");
  }
  const { list, refused } = listed(own);
  const packages = installed(all, "the full list");
  const shipped = new Set(installed(prod, "the shipped list").map(([name]) => name));
  if (packages.length === 0) {
    return ["the full list holds no package: was anything installed?"];
  }

  const { patched: inLock, optional } = lock === undefined ? { patched: [], optional: new Set() } : locked(lock);
  const patched = new Set([
    ...inLock,
    ...manifests.flatMap((manifest) => Object.keys(manifest?.pnpm?.patchedDependencies ?? {}).map(nameOf)),
    ...patches.filter((file) => file.endsWith(".patch")).map(patchedByFile),
  ]);
  const held = new Set(packages.map(([name]) => name));
  const published = new Set([...list].filter((id) => !weak.test(id)));

  const found = [...refused, ...missing(manifests, held, optional)];
  const excepted = new Map();
  exceptions.exceptions.forEach((entry, i) => {
    const keys = Object.keys(entry ?? {});
    const whole =
      keys.every((key) => fields.includes(key)) &&
      fields.every((key) => typeof entry?.[key] === "string" && entry[key].trim() !== "");
    if (!whole) {
      found.push(`exception ${i + 1}: it holds ${fields.join(", ")}, each as text, and nothing else`);
      return;
    }
    const { package: name, licence, expires } = entry;
    if (/[*?]/.test(name)) {
      found.push(`${name}: an exception names one package, with no pattern`);
    } else if (/[\s()]/.test(licence)) {
      found.push(`${name}: an exception names one licence, not ${licence}`);
    } else if (excepted.has(name)) {
      found.push(`${name}: a second exception for one package, which has one licence`);
    } else if (classOf(licence) === undefined) {
      found.push(`${name}: ${licence}: the rulebook has not judged it, so no exception admits it`);
    } else if (classOf(licence) === "strong") {
      found.push(`${name}: ${licence} is strong copyleft, which no exception admits`);
    } else if (!isDay(expires)) {
      found.push(`${name}: expires ${expires} is not a day`);
    } else {
      if (today > expires) {
        found.push(`${name}: its exception expired after ${expires}`);
      }
      if (shipped.has(name)) {
        found.push(`${name}: it ships, and an exception covers a development dependency only`);
      }
      excepted.set(name, licence);
    }
  });

  for (const [name, licence] of packages) {
    if (patched.has(name) && weak.test(licence) && !satisfies(licence, published)) {
      found.push(`${name}: it is patched, and ${licence} passes only for a package used as published`);
    }
    if (satisfies(licence, list)) {
      continue;
    }
    const covered = excepted.get(name);
    if (covered === undefined) {
      found.push(`${name}: ${licence} is not on the allowlist, and no exception names the package`);
    } else if (covered !== licence) {
      found.push(`${name}: its licence is ${licence}, and its exception covers ${covered} alone`);
    }
  }
  return found;
}

function within(root, path) {
  const way = relative(root, path);
  return way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

// opened answers where a named path really lies. A path inside the project that
// a link leads out of it is refused.
function opened(path) {
  const real = realpathSync.native(path);
  if (within(process.cwd(), resolve(path)) && !within(realpathSync.native(process.cwd()), real)) {
    throw new Error(`${path} leads out of the project`);
  }
  return real;
}

const text = (path) => readFileSync(opened(path), "utf8");

// The parser's own message quotes the file, so it is not passed on.
function json(path) {
  const content = text(path);
  try {
    return JSON.parse(content);
  } catch {
    throw new Error(`${path} is not JSON`);
  }
}

function main(args) {
  let found;
  try {
    const { values } = parseArgs({
      args,
      options: {
        all: { type: "string" },
        prod: { type: "string" },
        exceptions: { type: "string" },
        today: { type: "string" },
        allowed: { type: "string" },
        manifest: { type: "string", multiple: true },
        lock: { type: "string" },
        patches: { type: "string" },
      },
    });
    const read = (flag) => {
      if (values[flag] === undefined) {
        throw new Error(`--${flag} is missing`);
      }
      return json(values[flag]);
    };
    // The patches folder may be absent only when nobody named one.
    let patches = [];
    try {
      patches = readdirSync(opened(values.patches ?? "patches"));
    } catch (error) {
      if (values.patches !== undefined || error.code !== "ENOENT") {
        throw error;
      }
    }
    found = check({
      manifests: (values.manifest ?? ["package.json"]).map(json),
      lock: text(values.lock ?? "pnpm-lock.yaml"),
      patches,
      all: read("all"),
      prod: read("prod"),
      exceptions: read("exceptions"),
      today: values.today ?? new Date().toISOString().slice(0, 10),
      allowed: values.allowed === undefined ? undefined : read("allowed"),
    });
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  for (const line of found) {
    console.log(line);
  }
  return found.length === 0 ? 0 : 1;
}

// Node resolves symlinks in import.meta.url, unless told not to, and leaves them
// in argv, so both are compared resolved: unequal, the command would exit 0
// having checked nothing.
if (process.argv[1] !== undefined && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  process.exitCode = main(process.argv.slice(2));
}
