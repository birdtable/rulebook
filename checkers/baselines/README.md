# baselines

The checks of a project's registered baselines and the files they suppress. A release holds it, and
[rulebook-checks](../rulebook-checks/README.md) runs what a project's config names, but no rule binds it yet, so no
rule is enforced by it. `check(input)` is as in [gate-records](../gate-records/README.md).

The register is a JSON file of format 1 whose records name their `tool_file`; only the form of ESLint's bulk
suppressions is read, and a record of another tool is in `notJudged`.

The verdicts file is JSON with a list `verdicts` of `{baseline, key, to, by, author}`; only a verdict the base lacks
counts. `read.mjs` is as in [gate-records](../gate-records/README.md).

| Entry | Places (each takes one) | Options |
|---|---|---|
| `ceiling-raise` | `register`, `verdicts` | `author` |
| `baseline-missing-file`, `baseline-rename`, `empty-baseline` | `register` | |
| `suppressed-file-lines` | `suppressions` | |
| `escape-suppressions-shrink` | `suppressions` | `escapes` (rule names) |
| `oversize-count` | `excluded` (a list of patterns; none when unfilled) | `max` (1000) |

`oversize-count` reads the tree and the merge base alone: the number of code files with more than `max` lines may not
rise. It sees the number, so one file falling under the limit while another passes it goes unseen. It is not judged where
`max` rose since the merge base, or where a code file is excluded now that the settings there counted.
`escape-suppressions-shrink` is not judged where `escapes` names a rule no more that it named at the merge base.
`suppressed-file-lines` is not judged where `suppressions` names another file than at the merge base.

A rename is a file gone from the base and new in the tree with the same text. A tool file under a new name is
compared with the one the record of the same `id`, else the same `rule`, named at the base, so a record that
changes `id`, `rule` and `tool_file` in one change counts as new and goes unseen. A suppressed file moved and grown
in one change is not the same text, so `suppressed-file-lines` does not see it. A file the base lacks is not judged
where the change also takes away a file of the same ending; one kept beside a place pointed elsewhere goes unseen.
`author` is not compared with the merge base's: it names this change's author.
A rule name in `escapes` spelled wrong counts nothing and is not told from a rule no file suppresses.
