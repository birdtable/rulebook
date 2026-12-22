#!/usr/bin/env bash
# gragas prove for every rule with an ESLint binding and a pair. ESLint and its plugins come from the lock
# file in pairs-tools/, which holds the ESLint plugin's install line, with no install script run. gragas
# takes no program from below the project, so ESLint runs from a folder outside the checkout. The config
# gragas writes imports its plugins from the project's node_modules, which gragas holds to the plugin's
# pins, so the checkout gets a copy. That config is code: with no --level gragas leaves ESLint's cells
# unrun, and prove_tool names one. Run from the repository's root by ci.yml, after prepare.sh, on the node
# tools.yaml pins. Nothing from the event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
if [ -e node_modules ]; then
  echo "::error::the checkout already holds node_modules, which this job would prove over"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove-eslint.XXXXXX")
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
cp -R -P "$work/node_modules" node_modules
# gragas leaves out of a run's PATH every folder another account could write to, silently, and a hosted
# runner's tool folders are such folders: ESLint's node is a copy of the pinned one, in a folder of this
# run's own.
mkdir -m 700 "$work/node"
cp "$(command -v node)" "$work/node/node"
chmod 700 "$work/node/node"
PATH=$work/node:$PATH
bin=$work/node_modules/eslint/bin/eslint.js
version=$(node "$bin" --version)
version=${version#v}
echo "eslint $version"
name_tool eslint "$version" "$bin"

prove_tool eslint
