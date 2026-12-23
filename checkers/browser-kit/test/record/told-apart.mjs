// A stand-in judge, a help and no proof: gragas's own judge replaces it. It reads the two records and says, for each of the four rules in force, whether each holds a finding.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (side) =>
  readFileSync(join(import.meta.dirname, "made", side, "record.jsonl"), "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));

// The finding of each rule, as the record form says it; undefined where the items are not there.
const some = (items, names, finding) => {
  const these = items.filter((item) => names.includes(item.item));
  return these.length === 0 ? undefined : these.some(finding);
};
const rules = {
  "react.routing.9": (i) =>
    some(i, ["route-change"], (x) => !x.title_changed || x.focus === "other"),
  "web.accessibility.6": (i) =>
    some(i, ["spacing-look", "viewport-meta"], (x) =>
      x.item === "spacing-look"
        ? x.cut > 0
        : !x.scalable || (x.max_scale_percent > 0 && x.max_scale_percent < 200),
    ),
  "web.layout.5": (i) =>
    some(
      i,
      ["target-look"],
      (x) => x.under_24 > 0 || (x.pointer === "coarse" && x.under_44 > 0),
    ),
  "web.parts.17": (i) =>
    some(i, ["part-look"], (x) => {
      const want = i.find((y) => y.item === "design-part" && y.part === x.part);
      return (
        x.found === 0 || x.width !== want.width || x.height !== want.height
      );
    }),
};

const [good, bad] = ["good", "bad"].map(read);
let wrong = 0;
for (const [rule, finds] of Object.entries(rules)) {
  const [inGood, inBad] = [finds(good), finds(bad)];
  console.log(`${rule}: finding in good ${inGood}, in bad ${inBad}`);
  if (inGood !== false || inBad !== true) wrong += 1;
}
console.log(wrong === 0 ? "told apart: 4 of 4" : `NOT told apart: ${wrong}`);
process.exitCode = wrong === 0 ? 0 : 1;
