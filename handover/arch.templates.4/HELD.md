Its entries need rows in the ORDINARY list of checkers/rulebook-checks/rules.mjs, which a security
reader reads; without that they are strict.

It needs these places.jsonl rows:

{"example":["template/managed.txt"],"line":"The files the template manages.","one":true,"place_id":"managed-list","shape":"paths"}
{"example":["skip.txt"],"line":"The files a template update leaves alone.","one":true,"place_id":"skip-list","shape":"paths"}
{"example":["template/"],"line":"The folder of the template's files.","one":true,"place_id":"template-folder","shape":"paths"}
