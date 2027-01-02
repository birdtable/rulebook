# birdtable/rulebook, for the hosted job. Run from the repository root, after add.sh, and only once all eight conftest
# pairs are proven on GitHub. A rule with one pair unproven stays proposed: take its line out.
# On trial a policy with deny is reported as not done for its level, in every project whose files put the rule in scope.
set -e
cat >> rulebook/decisions.jsonl <<'ROWS'
{"cited_bindings":[],"cited_rules":["agents.instructions.8","agents.instructions.9"],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-trial-agents-instructions-8-9","position":null,"rejected":[],"text":"Enters trial: conftest entries read the instruction files and the project's own limit and headings, each refusal with a good and a bad example.","title":"The instruction file rules enter trial","who":"hand edit"}
ROWS
gragas rule promote agents.instructions.8 --decision decide-trial-agents-instructions-8-9 --apply
gragas rule promote agents.instructions.9 --decision decide-trial-agents-instructions-8-9 --apply
