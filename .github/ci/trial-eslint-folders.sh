#!/usr/bin/env bash
# gragas prove for every rule with an eslint binding and a pair, one shard of them a run: all in one takes
# close to an hour. ESLint and its plugins come from the lock file in pairs-tools/ with no install script run.
# Run from the repository's root by ci.yml as the validate command of its own call, after prepare.sh, on the
# node tools.yaml pins. Nothing from the event reaches this script.
#
# usage: prove-eslint.sh <shard> <shards>, or: prove-eslint.sh whole <shards> <the shards' result>
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
# The trial's first wave: the rules whose pair is a folder, and no other.
provable() { bound "$1" '.status == "active" or .status == "trial"' | cut -d' ' -f1 | LC_ALL=C sort -u |
  while read -r rule; do if compgen -G "rulebook/pairs/$rule/*/bad/" >/dev/null; then echo "$rule"; fi; done; }
if [ "$1" = whole ]; then
  whole_list eslint "$2" "$3" .github/workflows/ci.yml eslint
  exit
fi
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
node_tools .github/ci/pairs-tools "$work"
version=$(jq -r .version "$work/node_modules/eslint/package.json")
echo "eslint $version"
name_tool eslint "$version" "$work/node_modules/eslint/bin/eslint.js"

prove_tool eslint "$1" "$2"
