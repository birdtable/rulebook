#!/usr/bin/env bash
# The pairs of rulebook-checks, which gragas proves none of, since the plugin gives it no findings. pairs.yml runs
# this as an extra check, so that node is the one tools.yaml pins; any other node is red. From the repository's root.
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
node checkers/rulebook-checks/test/pairs-run.mjs
