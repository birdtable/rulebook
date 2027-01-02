#!/usr/bin/env bash
# Proves the example pairs of ts.lint.5 and ts.lint.7, then promotes both to active with the pinned gragas and
# prints what changed as one patch. A red pair ends the job before anything is promoted. By a push of one trial
# branch alone, never landed; it pushes nothing.
# usage: bash .github/ci/hosted-active.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
. .github/ci/hosted-book.sh
. .github/ci/pins.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# The proof of the repository's own scripts, over these two rules alone. It judges by the cells of the grid, so
# an entry with no pair judges nothing.
promoted=(ts.lint.5 ts.lint.7)
provable() { printf '%s\n' "${promoted[@]}"; }
deal() { provable "$1"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
(
  pinned_node "$work"
  node_tools .github/ci/pairs-tools "$work"
  lay_checkers "$work"
  name_tool eslint "$(jq -r .version "$work/node_modules/eslint/package.json")" "$work/node_modules/eslint/bin/eslint.js"
  prove_tool eslint
)

git checkout -q -- .
git clean -fdqx
RUN=$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID sh .github/ci/hosted-active/ts-lint.sh
for rule in "${promoted[@]}"; do
  status=$(jq -r --arg id "$rule" 'select(.id == $id) | .status' rulebook/*/*/rules/*.jsonl)
  [ "$status" = active ] || { echo "::error::$rule is '$status', not active"; exit 1; }
done
print_patch
