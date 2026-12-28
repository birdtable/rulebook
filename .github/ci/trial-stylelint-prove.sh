#!/usr/bin/env bash
# A trial, never landed: gragas prove over every active or trial rule with a paired stylelint binding, on
# stylelint 4.0.1 locked into the rulebook. Run by trial.yml after prepare.sh, which builds the pinned gragas
# and approves the lock, so on a hosted runner alone.
set -eo pipefail
. .github/ci/gragas-tries-lib.sh
guard trial-stylelint-prove.sh
. .github/ci/prove.sh
. .github/ci/pins.sh
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"
npm install --prefix "$work" --save-exact --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ stylelint@18.2.0
# The plugin keys a proof by the package its install line pins, read below the checkout's node_modules, so the
# package stands there too. The program still runs from outside the checkout, as a pinned find asks.
mkdir -p node_modules
cp -R "$work/node_modules/stylelint" node_modules/
# The plugin's README asks for the network block.
echo 'sandbox: netblock' >>"$HOME/.config/gragas/settings.yaml"
version=$("$work/node_modules/.bin/stylelint" --version)
echo "stylelint $version"
name_tool stylelint "$version" "$work/node_modules/.bin/stylelint"
prove_tool stylelint
