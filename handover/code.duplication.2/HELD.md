Its entries need rows in the ORDINARY list of checkers/rulebook-checks/rules.mjs, which a security
reader reads; without that they are strict.

It needs these places.jsonl rows:

{"example":["Taskfile.yml"],"line":"The file that holds the gate's commands.","one":true,"place_id":"gate-file","shape":"paths"}
{"example":["duplicates.baseline"],"line":"The duplicates allowed so far.","one":true,"place_id":"duplicate-baseline","shape":"paths"}

A pair here compares with the merge base (before/ and after/).
