# web-source

One module, `check.mjs`, holding the checks of which files a web project holds, and of its message files.

`check(input)` reads nothing but its input and returns `{findings, notJudged}`. An entry whose input is not there is in `notJudged`, with the reason.

| Entry | Holds when |
|---|---|
| `astro-build-1-static` | no `.astro` file has a `server:defer` island, and no `astro.config` sets an adapter or server output or has `src/actions` beside it |
| `astro-lint-1-inline` | no `.astro` file holds `is:inline`, but where the entry's `exempt` says so |
| `web-parts-20` | a new component folder holds its module, stylesheet, stories and test |
| `web-testing-8-file` | each page has a story file beside it |
| `react-components-2-widgets` | no `.tsx` or `.jsx` file outside the entry's `exempt` writes a widget's role by hand |
| `web-accessibility-6-zoom` | no viewport tag in an `.html` or `.astro` file stops the reader from zooming |
| `web-content-10-keys` | each locale has the base language's keys |
| `web-content-10-placeholders` | each message takes the base language's placeholders and plurals |

The place `component-folders` is the project's to name. The options each entry reads, with their defaults, are `DEFAULTS` at the top of `check.mjs`. `test/pairs/<entry>/` holds the good and the bad project of each entry.

`web-parts-20` follows no rename: a component folder that moved is read as new.

The astro entries read the text, not a tree. Not seen: an adapter or output set through a variable or an imported object, and `is:inline` in markup a script writes.
