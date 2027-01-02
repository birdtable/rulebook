#!/usr/bin/env bash
# The sample's job: writes the command files' rules on this runner alone, promotes them, and runs the sample on that
# commit. Nothing is pushed.
set -euo pipefail
. .github/ci/six.sh
each add
each promote
code=0
bash .github/ci/sample-six/run.sh || code=$?
[ "${#failed[@]}" = 0 ] || { echo "::error::red command files: ${failed[*]}"; exit 1; }
exit "$code"
