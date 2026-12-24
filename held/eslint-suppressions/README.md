# The ratchet beside ESLint's bulk suppressions

`eslint --suppress-all` records today's errors in `eslint-suppressions.json`, a new error fails, and
`eslint --prune-suppressions` drops what was fixed. That is not a ratchet: a suppressed file can grow and ESLint
still exits 0, and the file of suppressions can be written again. `ratchet.mjs` compares with the merge base: no
count rises, no entry is added, and no file with an entry has more lines than it had there.

A change that switches a rule on names it with `--new <rule>`, which counts only for a file the base's ESLint
configuration has that rule off for. While the base has no suppressions file, `--new` also counts for a rule that is on
there, in a file the change does not touch: its errors were there before. The base's configuration is read in a
temporary worktree of the base, so where the base holds a configuration that ESLint does not find for the file, the ratchet exits 2, and where it holds
none at all and no `package.json` there names eslint, `--new` passes. Whoever runs ESLint with `--config` gives the
ratchet the same path. A suppressions file the base has at a place the tree no longer has is exit 2 until `--old` names it, from
the repository's top. With `--suppressions-location`, give the ratchet the same path as `--file`; a file the
base has and the tree does not is a finding. In a workspace, run it in each package that has its own. A renamed file is a new entry and fails: fix what it holds, or rename it in a change that does.

A package of the same repository that the base's configuration imports is read as the base has it, so one the base
lacks, or one whose built files are not committed, is exit 2.

What it does not hold: pnpm's hoisted or injected copy of a package of the same repository under `node_modules/.pnpm`,
which is read as the change has it; a base with a configuration ESLint finds by itself and another given by
`--config`, where `--config` is not given to the ratchet; a configuration that is not flat; the owner, ticket and stage of each baseline, and that the count reaches zero.
