# design-values

One module, `check.mjs`, holding the checks of the token file and the brand record: contrast, logo colours and hashes.

`check(input)` reads nothing but its input and returns `{findings, notJudged}`. An entry whose input is not there is in `notJudged`, with the reason, and so is a role whose kind is none of `border`, `fill`, `graphic`, `ring`, `status` and `text`.

| Entry | Holds when |
|---|---|
| `web-accessibility-15` | borders, state graphics and rings reach 3 to 1 |
| `web-tokens-8` | text and status roles reach 4.5 to 1, or 3 to 1 where large |
| `web-tokens-9` | every text and status role names the roles it may sit on |
| `web-tokens-18` | every role has a value in every mode |
| `web-content-8-colours` | a logo's colours are recorded source colours |
| `web-content-8-hashes` | a logo matches its recorded hash; only an SVG's can be computed |

The places `tokens` (the token file) and `brand` (the brand record) are the project's to name. The options each entry reads, with their defaults, are `DEFAULTS`
at the top of `check.mjs`. `test/pairs/<entry>/` holds the good and the bad project of each entry.

An SVG's `color`, `flood-color` and `lighting-color`, and an attribute split over two lines, are not read.
