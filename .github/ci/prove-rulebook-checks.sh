#!/usr/bin/env bash
# The pairs of rulebook-checks, which gragas proves none of, since the plugin gives it no findings. ci.yml and
# proofs.yml run this as their call's command and pairs.yml as an extra check, on the node tools.yaml pins. From the
# repository's root.
set -eo pipefail
. .github/ci/pins.sh
pinned_node "$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/node.XXXXXX")"
node checkers/rulebook-checks/test/pairs-run.mjs
