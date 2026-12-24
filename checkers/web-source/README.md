# web-source

One module, `check.mjs`, holding the checks of which files a web project holds, and of its message files.

`check(input)` reads nothing but its input and returns `{findings, notJudged}`. An entry whose input is not there is in `notJudged`, with the reason.

| Entry | Holds when |
|---|---|
| `web-parts-20` | a new component folder holds its module, stylesheet, stories and test |
| `web-testing-8-file` | each page has a story file beside it |
| `web-content-10-keys` | each locale has the base language's keys |
| `web-content-10-placeholders` | each message takes the base language's placeholders and plurals |

The place `component-folders` is the project's to name. The options each entry reads, with their defaults, are `DEFAULTS` at the top of `check.mjs`. `test/pairs/<entry>/` holds the good and the bad project of each entry.

`web-parts-20` follows no rename: a component folder that moved is read as new.
