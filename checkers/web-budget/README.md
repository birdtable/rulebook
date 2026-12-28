# web-budget

The checks that a web program's budgets only shrink: the byte limits, the number of direct dependencies and the banned
names among them, each against the merge base. It is **not in a release yet**, as the runner is not written, so no rule
is enforced by it. `check(input)` is as in [gate-records](../gate-records/README.md).

| Entry | Places (each takes one) |
|---|---|
| `allowed-list-shrinks` | `lists` (takes many: the allowed console texts, the known accessibility findings) |
| `byte-budget-shrinks` | `limits` |
| `dependency-count-shrinks` | `manifest` |
| `banned-present-shrinks` | `manifest`, `banned` |

`read.mjs` and `options.one` are as in gate-records.

A file the merge base lacks, a renamed one included, is not judged: so is the change that adds one.

Not found: a dependency swapped for another does not raise the count, since the entry holds the number, not the names.

A limit is compared by its name, so one whose `path` moves to a smaller file passes. Of two rows with one name the
last counts.
