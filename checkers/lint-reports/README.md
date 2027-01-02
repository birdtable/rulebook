# lint-reports

Checks over what the project's CI had ESLint write earlier in the same job.

`check(input)` reads nothing but its input and returns `{findings, notJudged}`. An entry's `made` holds the files CI wrote
and `input.files` the tracked ones. An entry whose file was not made is in `notJudged`, with the reason.

| Entry | Holds | Reads |
|---|---|---|
| `ts-lint-config-5-typed` | a test file is linted without type information | `printed` |
| `ts-lint-config-5-rules` | the function-length cap and the non-null assertion rule are off in a test file | `printed` |
| `ts-lint-config-7-parse` | every root config file parses | `report`, `configs` |
| `ts-lint-config-7-ignored` | every root config file is linted | `report`, `configs` |
| `ts-lint-config-8` | no file of an output folder is linted | `report`, `outputs` |
| `lint-warn` | no rule is at warn | `printed` |
| `lint-plants` | every rule that is on has a planted file | `printed`, `plants` |
| `lint-fatal` | no file of the report has a fatal parse error | `report` |

`printed` and `report` are files CI writes, handed over as `{path, text}` in the entry's `made` under those names; a row fills each with
a place (`fills` of `/made/<name>`). `printed` is the JSON of `eslint --print-config <a test file>`; `report` is
that of `eslint --format json`. `configs`
and `outputs` are patterns of the project's root config files and output folders. `testRules` names the two rules.

A file `configs` named at the merge base that is gone or renamed is not judged by name. With no merge base it
is not told.

`plants` names a tracked JSON file with the list `plants` of `{rule, plant}`, the plant a tracked file. That the rule
fires on it, and that a clean file has no finding, is not run; a config of another linter is not read.

`lint-fatal` finds one message with `fatal: true` in each file of the report under the project's folder. A message with no
`ruleId` that is not fatal is left. It does not read another linter's report, and a run that ended before it wrote a
report shows only as not judged.

Only the one printed file is judged. An output folder that holds nothing when the linter runs gives no finding, since the
report names only files the linter read.
