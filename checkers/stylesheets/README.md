# stylesheets

One module, `check.mjs`, holding the checks of the stylesheets: reduced motion, mode blocks, class prefix, token reads.

`check(input)` reads nothing but its input and returns `{findings, notJudged}`. An entry whose input is not there is in `notJudged`, with the reason.

| Entry | Holds when |
|---|---|
| `web-accessibility-5` | motion is switched off under reduced motion |
| `web-tokens-11-override` | what follows the system setting has a stored choice |
| `web-tokens-11-mode` | a mode block sets no property the default block lacks |
| `web-tokens-13` | where the scoping is a prefix, each selector's first class has it |
| `web-tokens-19-names` | the generated CSS and Go file name the same colour roles |
| `web-tokens-19-values` | each of those roles has one value in both |
| `web-tokens-17-undefined` | every `var()` read without a fallback is defined |
| `web-tokens-17-unread` | the change leaves no property unread that was not unread at the merge base |

Token reads are `var()` only: a theme class is not followed, so the unread entry does not judge a project whose sheet declares a theme.

The places `ui-parameters`, `tokens-css` and `tokens-go` are the project's to name. The options each entry reads, with their defaults, are `DEFAULTS` at the top of `check.mjs`. `test/pairs/<entry>/` holds the good and the bad project of each entry.

Not found: a scoping mechanism spelt wrong is read as another mechanism than the prefix, which `web-tokens-13` does not check.
