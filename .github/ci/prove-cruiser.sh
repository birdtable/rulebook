#!/usr/bin/env bash
# gragas prove for every rule with a dependency-cruiser binding and a pair, on the version the plugin's wiring
# names, from the lock file in prove-cruiser/ with no lifecycle script. Run from the repository's root by
# pairs.yml. It calls prepare.sh itself, since it is an extra check, where nothing else does. Nothing from the
# event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
bash .github/ci/prepare.sh now
PATH="${RUNNER_TEMP:?}/gragas:$PATH"

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"
cp .github/ci/prove-cruiser/package.json .github/ci/prove-cruiser/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
# The plugin reads the package below the checkout's node_modules, so it stands there too. The program still runs
# from outside the checkout, as a pinned find asks.
mkdir -p node_modules
cp -R "$work/node_modules/." node_modules/
bin=$work/node_modules/dependency-cruiser/bin/dependency-cruiser.mjs
version=$(node "$bin" --version)
echo "dependency-cruiser $version"
name_tool dependency-cruiser "$version" "$bin"
# The program runs on node, and the PATH that gragas hands to a run does not reach the folder setup-node
# installs into.
mkdir "$work/bin"
install -m 755 "$(command -v node)" "$work/bin/node"
PATH="$work/bin:$PATH"

prove_tool dependency-cruiser
