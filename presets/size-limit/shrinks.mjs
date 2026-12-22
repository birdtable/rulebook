// Holds a byte budget to the one at the merge base: no limit rises, no entry
// goes, and how an entry is measured does not change.
//
//   git show "$base":.size-limit.json > "$old"
//   node shrinks.mjs "$old" .size-limit.json
//
// Exit 0 with no finding, 1 with findings, 2 when a budget cannot be read.
import { readFileSync, realpathSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const units = { b: 1, kb: 1e3, mb: 1e6, kib: 1024, mib: 1024 ** 2 };

function bytes(entry) {
  const found = /^\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*$/i.exec(entry.limit ?? "");
  const unit = units[found?.[2].toLowerCase()];
  if (unit === undefined) {
    throw new Error(`${entry.name} has no byte limit: ${entry.limit}`);
  }
  return Number(found[1]) * unit;
}

// check answers each finding as one line; none means the budget only shrank.
export function check(before, after) {
  const findings = [];
  const now = new Map();
  for (const entry of after) {
    bytes(entry);
    if (now.has(entry.name)) {
      findings.push(`${entry.name} is given twice`);
    }
    now.set(entry.name, entry);
  }
  for (const { limit, ...measured } of before) {
    const { limit: raised, ...still } = now.get(measured.name) ?? {};
    if (raised === undefined) {
      findings.push(`${measured.name} is gone from the budget`);
    } else if (!isDeepStrictEqual(still, measured)) {
      findings.push(`${measured.name} is measured another way than at the merge base`);
    } else if (bytes({ limit: raised }) > bytes({ name: measured.name, limit })) {
      findings.push(`${measured.name} rose from ${limit} to ${raised}: a budget only shrinks`);
    }
  }
  return findings;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const [before, after] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, "utf8")));
    if (!Array.isArray(before) || !Array.isArray(after)) {
      throw new Error("name the old budget and the new one, each a list");
    }
    const findings = check(before, after);
    for (const line of findings) {
      console.log(line);
    }
    process.exitCode = findings.length === 0 ? 0 : 1;
  } catch (error) {
    console.error(`shrinks: ${error.message}`);
    process.exitCode = 2;
  }
}
