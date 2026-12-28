#!/usr/bin/env bash
# Every tsc pair through tsc itself (tsc-pairs.sh) on a disk that folds case, which alone tells
# forceConsistentCasingInFileNames apart (prove.sh, casing_pairs). The preset is the one gragas writes here, and
# typescript comes from the lock file in pairs-tools/ with no install script run. Run from the repository's root
# by pairs.yml on macOS, on the node tools.yaml pins. Nothing from the event reaches this script.
set -eo pipefail
work=$(mktemp -d "${RUNNER_TEMP:?}/casing.XXXXXX")
: >"$work/case"
if [ ! -e "$work/CASE" ]; then
  echo "::error::this disk tells case apart, so it cannot show a casing pair"; exit 1
fi
bash .github/ci/prepare.sh now
PATH="${RUNNER_TEMP:?}/gragas:$PATH"
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
# This rulebook keeps no generated preset, so this thrown-away checkout is told to keep them.
jq '.presets_in_tree = true' rulebook/rulebook.json >"$work/rulebook.json"
cp "$work/rulebook.json" rulebook/rulebook.json
gragas preset --apply
bash .github/ci/tsc-pairs.sh "$work/node_modules/typescript/bin/tsc"
