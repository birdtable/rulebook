# birdtable/rulebook, for the hosted job. Run from the repository root, on a tree whose lock holds Conftest.
set -e
node held/conftest-instructions/add.mjs
gragas validate
