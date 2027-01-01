# copied-files

The checks of copied and generated files. A release holds it, and [rulebook-checks](../rulebook-checks/README.md) runs
what a project's config names, but no rule binds it yet, so no rule is enforced by it.

`check(input)` in `check.mjs` takes the [runner's input](../README.md#the-input) and gives `{findings, notJudged}`. It reads no disk, runs no
git and starts no program. With no `base` there is no merge base; a path `base` lacks is a new file.

An entry is named for its rule, with a number where one rule asks more than one thing. Where files lie is never a
default: each entry needs its places filled, and one that is not filled, or whose file is not there, is in
`notJudged` with the reason. So is one whose input holds nothing to judge (no command, no row): that is never a pass. So a project with no template or no lock is not judged. The places each entry takes are
those of `test/check.test.mjs`. The lists the checks read (copies, hashes, questions, the project's record) are JSON:
node reads no YAML.

Freshness of a generated file is `supply-provenance-4`'s alone: it judges that CI runs every command of the place
`generators` and compares. The entries of one kind of generated file judge only that it is there, that a command there
makes it, and the rule's own form.

What it does not see: a workflow and a task file are read line by line, so a compare in another job of the same file
passes. A compare's failure is seen as thrown away only when `true`, `:`, `exit 0` or an `echo` follows it on its line. A second copy of a locked spec is found by equal bytes, so one that has also been changed is not. A token
file's copy is known by its name. Only `package-lock.json` is read for a site's locked version. The duplicate baseline is
a number or one duplicate a line.

`gates-measures-1-1` takes the place `numberPages`, a JSON list `[{page, data, command}]` of the pages that hold
numbers. CI renders each one, to another path, and hands it over in `made` under the page's own path. Found: a tracked
page that differs from the rendered one, at the first line that does; a listed page with no `data` or `command`, one
whose data file is not tracked, and a rendered page that is not tracked. A page that was not rendered is not judged.

`gates-measures-1-2` takes the place `frozen`, one JSON data file or several, and the option `frozenKeys`. Every number
at or under one of those keys is frozen: one higher than at the merge base is found. A row of a list is known by its
`id`, `name`, `key` or `path`. The numbers of a row with none, and of a list of bare numbers, are not compared: where
they differ from the merge base the entry says it did not judge them. `ceiling-raise` in [baselines](../baselines/README.md) and
`budget-raise` in [gate-records](../gate-records/README.md) hold the same for their own records, with their own ways
past it; a file of theirs named here gets no such way.

Not seen by the two: a page with numbers that nobody listed, since no page is scanned for numerals; a number typed
into the data itself; whether the listed command is what rendered the page; a frozen number that is taken away, or
whose key or row is renamed or moved, and then comes back higher.

The test runs every entry over its own pair in `test/pairs/`: the bad side is found, the good side gives nothing.

`supply-provenance-8` takes `tokens` and `manifest`. A copy is any other file named as the token file is named; the manifest holds its hash and its bytes are equal to it. Whether the source at the named version has that hash is not judged.

Not seen: `arch-templates-1` takes the lock's own `owned` list, so a changed file added to it in the same change is
let off. A file the base lacks is not judged where the change also takes away a file of the same ending; one kept
beside a place pointed elsewhere goes unseen.
