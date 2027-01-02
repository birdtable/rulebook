#!/usr/bin/env bash
# gragas prove for every rule with an ast-grep binding and a pair, one shard of them a run. ast-grep comes from the lock file in prove-tools/ with no
# install script run: the package's script only puts the platform package's binary in place, and this takes
# that binary itself, whose package npm checks against the lock's digest. Run from the repository's root by
# ci.yml as the validate command of its own call, after prepare.sh. That job sets up no node: the runner's npm
# only fetches, and checks what it fetched against the lock, and node runs nothing of the proof. Nothing from
# the event reaches this script.
#
# usage: prove-ast-grep.sh <shard> <shards>, or: prove-ast-grep.sh whole <shards> <the shards' result>
set -eo pipefail
. .github/ci/prove.sh
if [ "$1" = whole ]; then
  whole_list ast-grep "$2" "$3" .github/workflows/ci.yml proof
  exit
fi
shard=$1 shards=$2
echo "node $(node --version)"
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
# The plugin keys a proof by the package its install line pins, read below the checkout's node_modules, so the
# package stands there too. The binary still runs from outside the checkout, as a pinned find asks.
mkdir -p node_modules/@ast-grep
cp -R "$work/node_modules/@ast-grep/cli" node_modules/@ast-grep/
bin=$work/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
read -r _ version < <("$bin" --version)
echo "ast-grep $version"
name_tool ast-grep "$version" "$bin"

prove_tool ast-grep "$shard" "$shards"
