#!/bin/sh
# Fourth. Runs once the pair of lambda.runtime.2 is proven on GitHub.
set -eu
cat >> rulebook/decisions.jsonl <<'ROWS'
{"cited_bindings":[],"cited_rules":["lambda.runtime.2"],"cited_sources":["aws-lambda-nodejs-handler","aws-lambda-nodejs-runtime-callback"],"decided_on":"2027-01-01","decision_id":"decide-trial-lambda-runtime-2","position":null,"rejected":["A limit on parameters in general, which is a number each project sets."],"text":"An ast-grep rule holds it, with a bad and a good example that are proven, so it enters trial.","title":"lambda.runtime.2 enters trial","who":"hand edit"}
ROWS
gragas rule promote lambda.runtime.2 --decision decide-trial-lambda-runtime-2 --apply
