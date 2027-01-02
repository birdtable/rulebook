# birdtable/rulebook, for the hosted job. Run from the repository root, after add.sh, and only once all ten conftest
# pairs are proven on GitHub. A rule with one pair unproven stays proposed: take its line out.
# On trial a policy with deny ends the run red, in every project with the mark instruction-budget or
# instruction-headings. A project without the mark is not judged.
set -e
cat >> rulebook/decisions.jsonl <<'ROWS'
{"cited_bindings":[],"cited_rules":["agents.instructions.8","agents.instructions.9"],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-trial-agents-instructions-8-9","position":null,"rejected":[],"text":"Enters trial: where a project declares its mark, conftest entries read the instruction files and the project's own limit, headings, lines and mentions, each refusal with a good and a bad example.","title":"The instruction file rules enter trial","who":"hand edit"}
ROWS
gragas rule promote agents.instructions.8 --decision decide-trial-agents-instructions-8-9 --apply
gragas rule promote agents.instructions.9 --decision decide-trial-agents-instructions-8-9 --apply
