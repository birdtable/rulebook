# gate-records

The checks of a project's gate records: allow lists, exemptions, parked items, quarantined tests, metrics, test
budgets, shared ceilings and legacy files. A release holds it, and [rulebook-checks](../rulebook-checks/README.md)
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

The registry of a project's rules is JSON with the list `rules`. A row is `{id, status, check, instruction, tier,
budget_s, plant, control, refusal, two_sided, level, other_plant}`. `registry-check` finds an `active` row with no
`check` and no `instruction: true`; `registry-tier` an `active` row with no `tier` or no `budget_s` above zero, unless it is an instruction with no check; `registry-plants`
a row with a check and no `plant`, `control` or `refusal`; `registry-sides` a `two_sided` row at `level` `gate` without
`plant` and `other_plant`. They read what the file says: not that a check or a plant is there, was run or kept its budget.

A gate-change record is a record of `changes` with `adds` (an id), `widens` (an id), or `raises` (a path) and `to` (a
number). It counts where the base lacks it, known by those fields alone.

`new-exemption` and `widened-exemption` are not judged where `exemptions` names another file than at the merge base,
and `legacy-files` where a file the endings of `sources` took there is taken no more. A layer the change adds to
`layers` takes its files off the legacy paths: that is how a layer is declared, and it is meant.

What it does not see: an exception written as a `//nolint` comment takes a parser and is not read. A narrowed
exemption row passes. The age of a quarantined test is not printed. A records file the base lacks is not judged where
the change also takes away a file of the same ending; one kept beside a place pointed elsewhere is read as new.
