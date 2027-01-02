#!/usr/bin/env bash
# The book's part: gragas validate on the committed rules, then code.duplication.4 taken to trial, what that
# changed printed as one patch, and the knip pairs of three rules proven. It pushes nothing.
# usage: bash .github/ci/numbers-book.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail

echo '=== gragas validate, as committed'
gragas validate
bash .github/ci/numbers-promote.sh

git add -A
git diff --cached --stat
git diff --cached --binary >"${RUNNER_TEMP:?}/book.patch"
echo "== patch of $(git rev-parse HEAD), sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'

# On this runner alone, so that the proof reads a committed tree.
git commit -q -m 'the patch, on this runner alone'
bash .github/ci/numbers-prove.sh
