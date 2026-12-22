// Holds supply.licences.3 over the package manager's own licence list: a dated
// exception covers one named package and one licence, only as a development
// dependency, and fails once expired. It reads the output of
// `pnpm licenses list --json` and scans no files itself.
//
//   node check.mjs --all all.json --prod prod.json --exceptions exceptions.json
//     [--allowed allowed.json] [--today YYYY-MM-DD]
//
// all.json is `pnpm licenses list --json`, and prod.json the same with --prod,
// which is what ships. Exit 0 with no finding, 1 with findings, 2 when an
// input cannot be read.
import { readFileSync, realpathSync } from "node:fs";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

// The book's allowed licences (supply.licences.1), used when a project gives no
// list of its own. MPL-2.0 is allowed for a package used as published, which a
// licence list cannot show: review holds it.
export const allowed = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "0BSD",
  "BlueOak-1.0.0",
  "MPL-2.0",
]);

// What a project's own list may never name: what the rule says never passes,
// and LGPL, which passes by a dated exception alone.
const never = /^(AGPL|GPL|LGPL|SSPL)(-|\+|$)|^(UNLICENSED|UNKNOWN)$/i;

const fields = ["package", "licence", "expires", "reason"];

// satisfies reads one SPDX id, or ids joined by OR alone or by AND alone, in
// at most one pair of parentheses. Anything else is not on the list.
export function satisfies(expression, list = allowed) {
  const text = expression.replace(/^\((.*)\)$/, "$1");
  if (text.includes(" OR ") && !text.includes(" AND ")) {
    return text.split(" OR ").some((id) => list.has(id));
  }
  return text.split(" AND ").every((id) => list.has(id));
}

// listed reads a project's own list: the ids it may name, and a finding for
// each it may not. Without one, the book's list stands.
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
    } else if (never.test(id)) {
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

// check answers each finding as one line; none means the rule holds. today is
// a YYYY-MM-DD, and an exception is good through its expiry day.
export function check({ all, prod, exceptions, today, allowed: own }) {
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

  const found = [...refused];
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
      },
    });
    const read = (flag) => {
      if (values[flag] === undefined) {
        throw new Error(`--${flag} is missing`);
      }
      return JSON.parse(readFileSync(values[flag], "utf8"));
    };
    found = check({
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

// Node resolves symlinks in import.meta.url and leaves them in argv, so both are
// compared resolved: unequal, the command would exit 0 having checked nothing.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
