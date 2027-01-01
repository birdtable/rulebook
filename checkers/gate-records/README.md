# gate-records

The checks of a project's gate records: allow lists, exemptions, parked items, quarantined tests, metrics, test
budgets, shared ceilings and legacy files, and of its registry of rules, its rule packs and its lint configs. A release holds it, and [rulebook-checks](../rulebook-checks/README.md)
runs what a project's config names, but no rule binds it yet, so no rule is enforced by it.

`check(input)` in `check.mjs` takes the [runner's input](../README.md#the-input) and gives `{findings, notJudged}`. It reads no disk, runs
no git and starts no program. With no `base` there is no merge base; a path `base` lacks is a new file. An
input with nothing to judge, an unfilled place or a file of an unexpected shape leaves that entry in `notJudged`.
`read.mjs` is what the checks of a project's files share: the same file lies in each folder that uses it, as the runner
takes one checker's folder, and `checkers/imports.test.mjs` holds the copies equal.

The files read are JSON. Records stand in a list under one key (`allow`, `exemptions`, `changes`, `watch`,
`quarantine`, `budgets`, `shared`), a record's reason is a field of it, and the layout holds the list `layers`. An allow
record is `{entry, reason, exit, owner, expires}`.

The places that take a single file are those the Places column names, but `allow`, which takes many. rulebook-checks
refuses a config entry that holds `one`.

| Entry | Places | Options |
|---|---|---|
| `exit-fields` | `allow` | |
| `exit-expired` | `allow` | `today` |
| `new-exemption`, `widened-exemption` | `exemptions`, `changes` | |
| `parked-fields` | `watch` | |
| `parked-recheck` | `watch` | `today` |
| `quarantine-fields` | `quarantine` | |
| `quarantine-expired` | `quarantine` | `today` |
| `null-metric` | `metrics` | |
| `budget-raise` | `budgets` | |
| `budget-margin` | `budgets` | `margin` |
| `shared-over-ceiling` | `ceilings` | |
| `shared-ceiling-raise` | `ceilings`, `changes` | |
| `legacy-files` | `layout` | `sources` |
| `registry-check`, `registry-tier`, `registry-plants`, `registry-sides` | `registry` | |
| `registry-links`, `registry-row`, `registry-owner`, `registry-message` | `registry` | |
| `registry-rung` | `registry`, `changes` | |
| `registry-packs`, `registry-pack-form` | `registry`, `packs` (a list) | |
| `framework-packs` | `manifests` (a list), `moduleAllow`, `packs` (a list) | |
| `lint-off-reason` | `lintConfigs` (a list) | |

The registry of a project's rules is JSON with the list `rules`. A row is `{id, status, check, instruction, tier,
budget_s, plant, control, refusal, two_sided, level, other_plant}`. `registry-check` finds an `active` row with no
`check` and no `instruction: true`; `registry-tier` an `active` row with no `tier` or no `budget_s` above zero, unless it is an instruction with no check; `registry-plants`
a row with a check and no `plant`, `control` or `refusal`; `registry-sides` a `two_sided` row at `level` `gate` without
`plant` and `other_plant`. They read what the file says: not that a check or a plant is there, was run or kept its budget.

A gate-change record is a record of `changes` with `adds` (an id), `widens` (an id), `raises` (a path) and `to` (a
number), or `moves` (a rule's id) and `to` (its rung). It counts where the base lacks it, known by those fields alone.

`new-exemption` and `widened-exemption` are not judged where `exemptions` names another file than at the merge base,
and `registry-rung` where `registry` names another file than at the merge base,
and `legacy-files` where a file the endings of `sources` took there is taken no more. A layer the change adds to
`layers` takes its files off the legacy paths: that is how a layer is declared, and it is meant.

A row may also hold `zero_by`, `prevents`, `fixture`, `owner` or `card`, `rung`, `home` and `fix`. A retired row owes
none of them.

| Entry | Finds |
|---|---|
| `registry-links` | an id that stands twice; a file a row names that is not tracked (a backticked path, or a whole `check`, `plant`, `control`, `refusal`, `other_plant` or `fixture`, with a slash and an ending, under a first folder the tree holds and with an ending a tracked file has); a cited id, of a family the registry has, that is no row |
| `registry-row` | a row with no `status`, `zero_by` or `prevents`; with no `check` and no mark where it is not `active`; with no check, mark, `fixture` or `plant` |
| `registry-owner` | a row with no `owner` or `card`, or more than one |
| `registry-rung` | a rung that is not `review`, `ratcheted`, `zero` or `enforced`, on a row with a check or a rung; a rung moved since the merge base with no record |
| `registry-message` | a row with a check and no `home` or `fix` |
| `registry-packs` | a pack row with a base row's id; an exemption with no `kind` or no one-line `reason` |
| `registry-pack-form` | a field a pack does not have; a value with `${`; a row with no `id`, `level`, `check` or `plant`; a narrowing with no reason or of no base row |
| `framework-packs` | a direct requirement whose allow record names no pack, or a pack that is not there or has no row with a plant |
| `lint-off-reason` | a rule a lint config switches off with no comment on its line or alone above it |

A pack is JSON `{pack, rows, exemptions}`: a row is `{id, level, check, plant, narrows: [{id, reason}]}`, an exemption
`{kind, rule, reason}`. The module allow file is JSON with the list `allow` of `{module, pack}`.

Misses: a ticket a row cites is not looked up and a command it names is not run; ids cited outside the registry are not
read; a named file whose whole top folder is gone, or that was the last of its ending, passes; a pack no allow record
names is not found; cards kept in other files are not read; no schema file is read, and logic written inside a value without `${` is
not seen; every requirement is asked for a pack, a framework or not, and `devDependencies` are not read; the first
screen of a failing test is a review question; `lint-off-reason` runs no config, so a rule switched off through a
variable, a spread, an ignored pattern or a preset left out is not seen, and it cannot tell that a comment gives a
measure.

What it does not see: an exception written as a `//nolint` comment takes a parser and is not read. A narrowed
exemption row passes. The age of a quarantined test is not printed. A records file the base lacks is not judged where
the change also takes away a file of the same ending; one kept beside a place pointed elsewhere is read as new.
