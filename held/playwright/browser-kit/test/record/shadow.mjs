// Prints what the two shadow pages' records hold, but for the run's own items.
import { readFileSync } from "node:fs";
import { join } from "node:path";

for (const side of ["shadow-good", "shadow-bad"]) {
  const [first, ...items] = readFileSync(
    join(import.meta.dirname, "made", side, "record.jsonl"),
    "utf8",
  )
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
  console.log(`== ${side}: ${first.result}`);
  for (const { page, state, width, theme, ...item } of items) {
    if (!["page-state", "design-list"].includes(item.item))
      console.log(JSON.stringify(item));
  }
}
