#!/usr/bin/env bash
# gragas prove for every rule with an eslint binding and a pair, one shard of them a run: all in one takes
# close to an hour. ESLint and its plugins come from the lock file in pairs-tools/ with no install script run.
# Run from the repository's root by ci.yml as the validate command of its own call, after prepare.sh, on the
# node tools.yaml pins, which it fetches where the runner's is another. Nothing from the event reaches this script.
#
# usage: prove-eslint.sh <shard> <shards>, or: prove-eslint.sh whole <shards> <the shards' result>
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh
if [ "$1" = whole ]; then
  whole_list eslint "$2" "$3" .github/workflows/ci.yml eslint
  exit
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"
node_tools .github/ci/pairs-tools "$work"
lay_checkers "$work"
version=$(jq -r .version "$work/node_modules/eslint/package.json")
echo "eslint $version"
name_tool eslint "$version" "$work/node_modules/eslint/bin/eslint.js"

prove_tool eslint "$1" "$2"
