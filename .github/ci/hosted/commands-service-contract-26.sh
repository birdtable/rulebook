#!/bin/sh
# Second of two. Runs once pairs 1 and 2 of service.contract.26 are proven on GitHub.
set -eu
cat >> rulebook/decisions.jsonl <<'ROWS'
{"cited_bindings":[],"cited_rules":["service.contract.26"],"cited_sources":["google-aip-136"],"decided_on":"2027-01-01","decision_id":"decide-trial-service-contract-26","position":null,"rejected":[],"text":"Two Spectral rules hold it, each with a bad and a good example that are proven, so it enters trial.","title":"service.contract.26 enters trial","who":"hand edit"}
ROWS
gragas rule promote service.contract.26 --decision decide-trial-service-contract-26 --apply
