# command-tree

The checks of a program's stored command tree and the files beside it. A release holds it, and
[rulebook-checks](../rulebook-checks/README.md) runs what a project's config names, but no rule binds it yet, so no
rule is enforced by it.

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
| `components` | the patterns of the component folders, such as `ui/*` (a list) |
| `programFolder` | where a program's own Go files lie, with `{program}` |
| `positional-words` | the program's own words for an id or a name (a list) |

The lists (base verbs, refused names, positional words, spellings, quantity names, system names, widths) are options
with the defaults at the head of `check.mjs`.

A row whose state is neither `built` nor `planned`, and a flag with no type that is to be compared, are named in
`notJudged`. A tree that leaves `root` out of a row is read as that command needing no root.

What it does not see: only built commands that are not hidden are walked. The tree writes no root, group, order,
summary or examples today, so those entries are not judged until it does. A short form of a flag is not in the tree, a
writing command whose JSON kind is not `plan` is not known to write, and a command family's written files and menu place
are not looked for. Flags every command shares are not read. A removed --json field is not found where readers update on their own: the tree has no mark that says it was deprecated.
The change against what was released is taken against the merge base, not the last tag. The conformance call is found
by its name, in a comment too.

`docs-glossary-3` reads only the tree's exit words and codes: other word sets two programs share are not looked at.

The test runs every entry over its own pair in `test/pairs/`: the bad side is found, the good side gives nothing.

A stored tree the base lacks is not judged where the change also takes away a file of the same ending; one kept
beside a place pointed elsewhere goes unseen.

`cli-commands-27-1` and `27-3` judge each command by the keys it has: a command with no `group` is in no group and one
with no `root` needs none, so a key left out by mistake is not seen.
