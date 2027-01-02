# birdtable/rulebook, for the hosted job. Run from the repository root, on a tree that holds the knip commits.
# The promote runs only once the rule's pair is proven on GitHub.
cat >> rulebook/decisions.jsonl <<'ROWS'
{"cited_bindings":[],"cited_rules":["code.duplication.4"],"cited_sources":["knip-duplicate-exports"],"decided_on":"2027-01-02","decision_id":"decide-trial-code-duplication-4","position":null,"rejected":[],"text":"Enters trial: the knip entry stands at error with a good and a bad example. A named export beside the same default and an alias kept while callers move are refused too; a wrapper and a second name given by a re-export pass.","title":"The one name an export rule enters trial","who":"hand edit"}
ROWS
gragas rule promote code.duplication.4 --decision decide-trial-code-duplication-4 --apply
