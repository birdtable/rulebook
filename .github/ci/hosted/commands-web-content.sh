# birdtable/rulebook, for the hosted job. Run from the repository root, on a tree that holds the web.content.2 commits.
# Each promote runs only once its rule's pairs are proven on GitHub.
cat >> rulebook/decisions.jsonl <<'ROWS'
{"cited_bindings":[],"cited_rules":["web.testing.18","web.testing.19","web.testing.20"],"cited_sources":[],"decided_on":"2027-01-01","decision_id":"decide-trial-web-testing-18-20","position":null,"rejected":[],"text":"Enters trial: the entries stand at error with a good and a bad example each, on story files alone.","title":"The story file rules enter trial","who":"hand edit"}
{"cited_bindings":[],"cited_rules":["web.content.2"],"cited_sources":[],"decided_on":"2027-01-01","decision_id":"decide-trial-web-content-2","position":null,"rejected":[],"text":"Enters trial: ast-grep entries of its own fail on a hand-written formatting call outside test, spec and story files; the formatter module waives its lines.","title":"The one formatter rule enters trial","who":"hand edit"}
{"cited_bindings":[],"cited_rules":["ts.lint.8"],"cited_sources":[],"decided_on":"2027-01-01","decision_id":"decide-active-ts-lint-8","position":null,"rejected":[],"text":"A may rule goes into force with its entry at error and its pair.","title":"The default parameter rule goes into force","who":"hand edit"}
ROWS
gragas rule edit web.content.2 --source own-book-rows-third --apply
gragas rule promote web.testing.18 --decision decide-trial-web-testing-18-20 --apply
gragas rule promote web.testing.19 --decision decide-trial-web-testing-18-20 --apply
gragas rule promote web.testing.20 --decision decide-trial-web-testing-18-20 --apply
gragas rule promote web.content.2 --decision decide-trial-web-content-2 --apply
gragas rule promote ts.lint.8 --decision decide-active-ts-lint-8 --apply
