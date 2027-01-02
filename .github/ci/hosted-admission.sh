#!/usr/bin/env bash
# Adds the rule tests.admission.15 with the pinned gragas (.github/ci/hosted/commands-admission.sh), takes it to trial,
# prints what changed as one patch, which is read and then committed by hand, and proves the rule's two pairs on
# the patched tree. It pushes nothing. By a push of one trial branch alone, never landed.
# usage: bash .github/ci/hosted-admission.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail

[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }

git checkout -q -- .
git clean -fdqx
[ -z "$(git status --porcelain)" ]

echo '9ef5ec779cb00487f09f0c638359fcb7251969f20e919b2b316610ae9b7444b0  .github/ci/hosted/commands-admission.sh' | sha256sum -c -
bash .github/ci/hosted/commands-admission.sh

cat >>rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["tests.admission.15"],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-trial-tests-admission-15","position":null,"rejected":[],"text":"An ast-grep check refuses a 401 or 403 asserted without the error's code in TypeScript and JavaScript tests, with two example pairs; a status kept in a constant, a helper that asserts for the test and a table of cases are not seen.","title":"tests.admission.15 enters trial","who":"hand edit"}
ROW
gragas rule promote tests.admission.15 --decision decide-trial-tests-admission-15 --apply
echo '=== gragas validate'
gragas validate

git add -A
git diff --cached --stat
git diff --cached --binary >"${RUNNER_TEMP:?}/book.patch"
echo "== patch of $(git rev-parse HEAD), sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'

# On this runner alone, so that the proof reads a committed tree.
git commit -q -m 'the patch, on this runner alone'
echo '=== the two pairs of tests.admission.15'
bash .github/ci/hosted-admission-prove.sh
