# web-budget

The checks that a web program's budgets only shrink: the byte limits, the number of direct dependencies and the banned
names among them, each against the merge base. A release holds it, and [rulebook-checks](../rulebook-checks/README.md)
runs what a project's config names, but no rule binds it yet, so no rule is enforced by it. `check(input)` is as in
[gate-records](../gate-records/README.md).

| Entry | Places (each takes one) |
|---|---|
| `allowed-list-shrinks` | `lists` (takes many: the allowed console texts, the known accessibility findings) |
| `byte-budget-shrinks` | `limits` |
| `dependency-count-shrinks` | `manifest` |
| `banned-present-shrinks` | `manifest`, `banned` |

`read.mjs` is as in gate-records.

A file the merge base lacks has nothing to compare with, and a note says so; where it may be a renamed one it is not
judged.

Both dependency entries read `dependencies` and `optionalDependencies`. `banned-present-shrinks` is not judged where
`banned` names another file than at the merge base, or where a name is newly present that the list held there and
holds no more.

Not found: a dependency swapped for another does not raise the count, since the entry holds the number, not the names.

A limit is compared by its name, so one whose `path` moves to a smaller file passes. Of two rows with one name the
last counts.
