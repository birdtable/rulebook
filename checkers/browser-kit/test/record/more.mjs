// Prints what the two records of the second and third pairs of pages hold.
import { readFileSync } from "node:fs";
import { join } from "node:path";

for (const side of ["more-good", "more-bad", "rest-good", "rest-bad"]) {
  const lines = readFileSync(
    join(import.meta.dirname, "made", side, "record.jsonl"),
    "utf8",
  )
    .trimEnd()
    .split("\n")
    .slice(1);
  console.log(`== ${side}: ${lines.length} items`);
  const seen = new Set();
  for (const line of lines) {
    const { page, state, width, theme, pointer, ...item } = JSON.parse(line);
    const short = JSON.stringify(item);
    if (!seen.has(short)) console.log(short);
    seen.add(short);
  }
}
