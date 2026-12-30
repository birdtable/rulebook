It needs this places.jsonl row:

{"example":["tokens.json"],"line":"The token file.","place_id":"tokens","shape":"paths","one":true}

Its entry, design-values/web-tokens-18, also needs a row in the ORDINARY list of
checkers/rulebook-checks/rules.mjs, which a security reader reads; without it the entry is strict.
