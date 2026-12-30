# built-web

One module, `check.mjs`, holding the checks of the built web output: server entries, size budgets, script and outside origins.

`check(input)` reads nothing but its input and returns `{findings, notJudged}`. An entry whose input is not there is in `notJudged`, with the reason.

| Entry | Holds when |
|---|---|
| `web-delivery-7-server` | no server entry lies in the output |
| `web-delivery-7-empty` | the output a daemon embeds is not empty (`embedded`) |
| `web-speed-1` | each kind and class of built file, gzipped, is within its budget |
| `web-speed-2` | a page not listed as needing script runs none |
| `web-speed-7` | no page or stylesheet loads from an origin off the allow list |

The output folder comes in the entry's `made.out` as `{path, files}`, each file `{path, text}`; a row fills
`/made/out` with the folder's place. A folder that is there and empty is what `web-delivery-7-empty` finds; the
other entries have nothing in it to judge. A folder that is missing or holds a tracked file besides `.gitkeep` and
`.keep` is not judged.

The settings each entry reads, with their defaults, are `DEFAULTS` at the top of `check.mjs`. `test/pairs/<entry>/` holds the good and the bad project of each entry.

Not seen: an origin named only in `image-set("…")`, in an `import` inside a page's script, or a script in
`<iframe src="javascript:…">`.

A built file in no class has no budget. An address in `srcdoc` or in `href="javascript:"` is not seen.
