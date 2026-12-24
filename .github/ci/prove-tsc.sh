#!/usr/bin/env bash
# gragas prove for every rule with a tsc binding and a pair, then each pair through tsc itself (tsc-pairs.sh).
# Both run and print, and the job is red if either is. typescript comes from the lock file in pairs-tools/ with no
# install script run. Run from the repository's root by pairs.yml, on the node tools.yaml pins. Nothing from the
# event reaches this script.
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

# Its own shell, so a red prove still stops at its first failed step and the pairs run after it.
set +e
(set -e; prove_tool tsc)
code=$?
set -e
# This rulebook keeps no generated preset, so this thrown-away checkout is told to keep them, for tsc-pairs.sh to
# read the one gragas writes. Only now, so that prove reads the rulebook as committed.
jq '.presets_in_tree = true' rulebook/rulebook.json >"$work/rulebook.json"
cp "$work/rulebook.json" rulebook/rulebook.json
gragas preset --apply
bash .github/ci/tsc-pairs.sh "$bin" || code=1

# Then the check is blinded on purpose, every option of the preset switched the other way, and it has to be red.
jq '.compilerOptions |= with_entries(.value |= not)' \
  presets/tsc/tsconfig.json >"$work/blind.json"
cp "$work/blind.json" presets/tsc/tsconfig.json
echo "--- blinded on purpose"
if bash .github/ci/tsc-pairs.sh "$bin" >"$work/blind.txt" 2>&1; then
  echo "::error::the tsc check stayed green with the preset's options switched"; code=1
elif grep "RED, the bad side passes" "$work/blind.txt"; then
  echo "red, as it has to be"
else
  cat "$work/blind.txt"; echo "::error::the blinded run failed for another reason"; code=1
fi
exit "$code"
