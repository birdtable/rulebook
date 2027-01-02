# measure-records

The checks of what a project records as measured and piloted: a gate's cost, a shape rule's rates and a rule
pack's pilot list. No rule binds it yet, so no rule is enforced by it.

`check(input)` in `check.mjs` takes the [runner's input](../README.md#the-input) and gives `{findings, notJudged}`.
It reads no disk, runs no git and starts no program. An unfilled place, a file that is not there or is of another
shape, and a row or a pack with nothing to read are `notJudged`. Nothing is compared with the merge base.

| Entry | Places | Finds |
|---|---|---|
| `gates-command-9` | `registry`, `measures` | a `cost` line of a row with a `tier` that names no workload, has no input count above zero, no seconds or no load |
| `gates-plants-14` | `registry`, `measures` | a `hits` line of a row with `shape: true` with no planted hit or clean control, a rate that is no number from 0 to 1, or a zero rate and no known positive |
| `gates-registry-10` | `packs` (a list), `pilots` | a pack with no pilot list; a list with no first project, check, result of a check, signer or day of signing |

The files are JSON. The registry is the one [gate-records](../gate-records/README.md) reads, with the list `rules`; a
row says it is a shape rule by `shape: true`. A retired row owes nothing. A pack file names its pack in `pack`.

The measures file holds the list `measures`, a line's `check` being the row's id:

- `{kind: "cost", check, workload, inputs, seconds, load}`, `load` a number or a text;
- `{kind: "hits", check, hit, control, false_positive, false_negative, known}`, `known` being the known positive
  the search found.

The pilot lists stand in the list `pilots`: `{pack, project, checks: [{check, result}], signed_by, signed_on}`.
The packs in use are those the place `packs` names.

Misses: a typed number is not told from a measured one; whether the signer read the list stays a person's; other
projects on a pack are not seen from one repository, so neither is which was first. A planted hit, a control, a known
positive and a check a list names are not opened or run. A line of another kind, or for no row, and a list for no
pack in use are not read. A shape rule whose row does not say `shape: true` is not found. A row with no line is not
judged and is no finding.
