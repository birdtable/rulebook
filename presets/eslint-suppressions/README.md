# The ratchet beside ESLint's bulk suppressions

`eslint --suppress-all` records today's errors in `eslint-suppressions.json`, a new error fails, and
`eslint --prune-suppressions` drops what was fixed. That is not a ratchet: a suppressed file can grow and ESLint
still exits 0, and the file of suppressions can be written again. `ratchet.mjs` compares with the merge base: no
count rises, no entry is added, and no file with an entry has more lines than it had there.

A change that switches a rule on names it with `--new <rule>`, which counts only while the base holds no entry of
that rule. A renamed file is a new entry and fails: fix what it holds, or rename it in a change that does.

What it does not hold: the owner, ticket and stage of each baseline, and that the count reaches zero.
