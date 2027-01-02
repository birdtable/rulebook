#!/usr/bin/env bash
# Names the commit a release builds, as release.sh works it out, for birdtable/ci's proof-join.yml to find the run
# that proved it. release.sh works it out again and takes no proofs of another. From the repository's root.
set -euo pipefail
. .github/ci/release-checks.sh
source_of . refs/remotes/origin/main report >"${PROOF_SOURCE_FILE:?}"
