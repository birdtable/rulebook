#!/usr/bin/env bash
# gragas prove for every rule with a tsc binding and a pair. typescript comes from the lock file in
# pairs-tools/ with no install script run. Run from the repository's root by pairs.yml, after prepare.sh, on
# the node tools.yaml pins. Nothing from the event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
bin=$work/node_modules/typescript/bin/tsc
read -r _ version < <(node "$bin" --version)
echo "tsc $version"
name_tool tsc "$version" "$bin"
# tsc is a script that runs as node, and gragas leaves out of a run's PATH every folder another account could
# write to, as a hosted runner's tool folders are. So the job's own node is copied into a folder of this run.
mkdir -m 700 "$work/node"
cp "$(command -v node)" "$work/node/node"
chmod 700 "$work/node/node"
export PATH="$work/node:$PATH"

prove_tool tsc
