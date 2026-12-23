#!/usr/bin/env bash
# A release folder installs by its tag (.github/ci/npm-install/proof.mjs says what is held). Run from the
# repository's root by ci.yml, with no argument: the folder is then made from this tree's presets.
# usage: bash .github/ci/npm-install.sh [release folder]
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
# It installs from the registry: a hosted runner's to do.
if [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
  echo "::error title=npm-install::this script installs packages, so it runs on a GitHub-hosted runner alone"; exit 1
fi
export npm_config_registry=https://registry.npmjs.org/
# The pinned pnpm is the one the pnpm preset's test runs.
(cd presets/pnpm && npm ci --ignore-scripts --no-audit --no-fund)
node .github/ci/npm-install/proof.mjs "${1:--}" "$PWD/presets/pnpm/node_modules/@pnpm/exe.linux-x64/pnpm"
