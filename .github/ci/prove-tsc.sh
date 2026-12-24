#!/usr/bin/env bash
# gragas prove for every rule with a tsc binding and a pair. typescript comes from the lock file in
# pairs-tools/ with no install script run. Run from the repository's root by pairs.yml, on
# the node tools.yaml pins. Nothing from the event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
bash .github/ci/prepare.sh now
PATH="${RUNNER_TEMP:?}/gragas:$PATH"
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
# The plugin keys a proof by the packages it pins, read below the checkout's node_modules, so they stand there
# too. tsc still runs from outside the checkout, as a pinned find asks.
mkdir -p node_modules
cp -R "$work/node_modules/." node_modules/
bin=$work/node_modules/typescript/bin/tsc
read -r _ version < <(node "$bin" --version)
echo "tsc $version"
name_tool tsc "$version" "$bin"
# The tsc command runs on node, and the PATH that gragas hands to a run does not reach the folder that
# setup-node installs into. Copy node into the work folder and put that first.
mkdir "$work/bin"
install -m 755 "$(command -v node)" "$work/bin/node"
PATH="$work/bin:$PATH"

prove_tool tsc
