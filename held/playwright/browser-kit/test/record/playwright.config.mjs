import { join } from "node:path";

// The reporter reads a path against the working directory: these are beside this file, wherever the
// run starts.
const made = join(import.meta.dirname, "made");

export default {
  testDir: ".",
  testMatch: [
    "record.spec.mjs",
    "more.spec.mjs",
    "rest.spec.mjs",
    "shadow.spec.mjs",
    "corpus.spec.mjs",
    "mends.spec.mjs",
  ],
  workers: 1,
  projects: [
    { name: "good", grep: /side-good/ },
    { name: "bad", grep: /side-bad/ },
    { name: "more-good", grep: /side-more-good/ },
    { name: "more-bad", grep: /side-more-bad/ },
    { name: "rest-good", grep: /side-rest-good/ },
    { name: "rest-bad", grep: /side-rest-bad/ },
    { name: "shadow-good", grep: /side-shadow-good/ },
    { name: "shadow-bad", grep: /side-shadow-bad/ },
    { name: "corpus", grep: /side-corpus/ },
    { name: "mends", grep: /side-mends/ },
  ],
  reporter: [
    ["list"],
    [
      "../../report.mjs",
      {
        out: join(made, "findings.json"),
        record: join(made, "{project}", "record.jsonl"),
        commit: "a".repeat(40),
      },
    ],
  ],
};
