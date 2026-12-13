# Task checkers-node's shell: the TypeScript checkers, on the node tools.yaml pins, which .node-version must
# equal. npm ci installs the lockfile's packages by their sha512 integrity with no install script run, and each
# package's own tests hold its installs to rulebook/lang/ts/libraries.yaml (supply.intake.6, supply.age.1)
# before its rules are tested.
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(tr -d '\n' < .node-version)" != "$want" ]; then
  echo "::error file=.node-version::node is $(cat .node-version), not the $want tools.yaml pins"; exit 1
fi
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
cd rulebook/checkers/eslint-plugin
export npm_config_registry=https://registry.npmjs.org/
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm run build
npm test
