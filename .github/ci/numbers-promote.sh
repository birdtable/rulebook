#!/usr/bin/env bash
# Takes code.duplication.4 to trial on this runner's checkout, by the command file held to its sum. It writes
# the book and pushes nothing. Run from the repository's root, after .github/ci/prepare.sh.
set -euo pipefail

[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }

git checkout -q -- .
git clean -fdqx
[ -z "$(git status --porcelain)" ]
echo '971cd2167917ae2ef0d62aefa1553b73557f64d6bc328d05ecfe586d800a2771  .github/ci/hosted/commands-duplication.sh' | sha256sum -c -
bash .github/ci/hosted/commands-duplication.sh
echo '=== gragas validate, with the promote'
gragas validate
