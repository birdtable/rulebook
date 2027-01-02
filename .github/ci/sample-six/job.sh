#!/usr/bin/env bash
# The sample's job: writes the command files' rules on this runner alone, promotes them, and runs the sample on that
# commit. Nothing is pushed.
set -euo pipefail
. .github/ci/six.sh
add_all
gragas validate
promote_all
gragas validate
git add -A
git commit -q -m 'the rules, on this runner alone'
bash .github/ci/sample-six/run.sh
