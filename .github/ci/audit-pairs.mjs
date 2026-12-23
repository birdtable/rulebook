// Runs the pinned zizmor over each side of each pair, offline and alone, in a throwaway folder where the file
// has the name zizmor reads it by. A pair holds when the bad side gives the audit's id and the good side does
// not. The log gets the audit id, the pair number and hit or no hit; no output of the tool is printed.
//
//   node audit-pairs.mjs <zizmor>
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const zizmor = path.resolve(process.argv[2]);
const pairs = JSON.parse(readFileSync("trial-pairs/list.json", "utf8"));

function side(entry, name) {
  const dir = mkdtempSync(path.join(tmpdir(), "pair-"));
  try {
    mkdirSync(path.dirname(path.join(dir, entry.path)), { recursive: true });
    copyFileSync(`trial-pairs/${entry.rule}-${entry.pair}-${name}.yml`, path.join(dir, entry.path));
    const run = spawnSync(zizmor, ["--offline", "--no-config", "--no-progress", "--format=json-v1", "."], {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 1 << 26,
    });
    let found;
    try {
      found = JSON.parse(run.stdout);
    } catch {
      return "not read";
    }
    return found.some((f) => f.ident === entry.audit && !f.ignored) ? "hit" : "no hit";
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

let apart = 0;
for (const entry of pairs) {
  const bad = side(entry, "bad");
  const good = side(entry, "good");
  if (bad === "hit" && good === "no hit") apart++;
  console.log(`${entry.audit} ${entry.pair}: bad ${bad}, good ${good}`);
}
console.log(`${apart} of ${pairs.length} pairs separate`);
process.exit(apart === pairs.length ? 0 : 1);
