# command-tree

The checks of a program's stored command tree and the files beside it. A release holds it, and
[rulebook-checks](../rulebook-checks/README.md) runs what a project's config names. A rule binds every entry but four:
`cli-commands-27-1`, `27-3`, `29-1` and `29-2`, which read keys the tree doesn't write.

`check(input)` in `check.mjs` takes the [runner's input](../README.md#the-input) and gives `{findings, notJudged}`. It reads no disk, runs no
git and starts no program. With no `base` there is no merge base; a path `base` lacks is a new file.

An entry is named for its rule, with a number where one rule asks more than one thing. Where files lie is never a
default: each entry needs its places filled, and one that is not filled, or whose file is not there, is in
`notJudged` with the reason. So is one whose input holds nothing to judge (no command, no row): that is never a pass.

| Place | What lies there |
|---|---|
| `tree` | the stored command tree |
| `readme` | the README with the command table |
| `readers` | `owned` or `independent`: who reads the program's output |
| `doctor`, `installs`, `topics` | the doctor lines, the pieces setup installs, the help topics |
| `verbs` | the program's table of its own verbs |
| `journeys` | the journey map |
| `golden` | the pattern of a command's golden, with `{command}` and `{kind}` |
| `generated` | the JSON list of the generated files |
| `components` | the patterns of the component folders, such as `ui/*` (a list) |
| `programFolder` | where a program's own Go files lie, with `{program}` |
| `positional-words` | the program's own words for an id or a name (a list) |

The lists (base verbs, refused names, positional words, spellings, quantity names, system names, widths) are options
with the defaults at the head of `check.mjs`.

A row whose state is neither `built` nor `planned`, and a flag with no type that is to be compared, are named in
`notJudged`. A tree that leaves `root` out of a row is read as that command needing no root.

What it does not see: only built commands that are not hidden are walked. The tree writes no root, group, order,
summary or examples today, so the four entries that read them are not judged until it does. A short form of a flag is not in the tree, a
writing command whose JSON kind is not `plan` is not known to write, and a command family's written files and menu place
are not looked for. Flags every command shares are not read. A removed --json field is not found where readers update on their own: the tree has no mark that says it was deprecated.
The change against what was released is taken against the merge base, not the last tag. The conformance call is found
by its name, in code alone: a comment, a text and the function's own declaration are no call.

Whether a command sits apart because it needs root (`cli.commands.27`) has no check. The tree would have to say which
commands need root, and it doesn't; a proposed rule is no reason to change its form. `cli-commands-27-2` holds the other
half from the command's path: no group is named for an operating system.

`cli-commands-19-4` takes each group of commands for a subject that needs a help topic. `cli-output-11` lets a golden
list every command where `generated` names it, and doesn't look whether a generator writes it.

Where a command is declared and who registers it (`cli.commands.20`, `cli.commands.29`) is read from the Go sources by
ast-grep rows of the rulebook, not here.

`docs-glossary-3` reads only the tree's exit words and codes: other word sets two programs share are not looked at.

The test runs every entry over its own pair in `test/pairs/`: the bad side is found, the good side gives nothing.

A stored tree the base lacks is not judged where the change also takes away a file of the same ending; one kept
beside a place pointed elsewhere goes unseen.

`cli-commands-27-1` and `27-3` judge each command by the keys it has: a command with no `group` is in no group and one
with no `root` needs none, so a key left out by mistake is not seen.
