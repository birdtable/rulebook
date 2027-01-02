# birdtable/rulebook, for the hosted job. Run from the repository root, on a tree whose lock holds Conftest.
set -e
node held/conftest-instructions/add.mjs
gragas rule edit agents.instructions.8 --statement "Set a size limit for the AGENTS.md and CLAUDE.md of one folder together, and fail the gate when they pass it, unless a dated exception names a higher limit, an owner, a reason and a last day that has not passed." --apply
gragas rule edit agents.instructions.9 --statement "Give an instruction file the headings, lines and mentions the project lists for it, and keep those lists in the project." --apply
gragas validate --apply
gragas validate
