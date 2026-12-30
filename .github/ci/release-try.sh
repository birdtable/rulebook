#!/usr/bin/env bash
# The dry run's try of this commit in empty projects, with the gragas tools.yaml pins and the rulebook this commit
# releases. A script of its own: an extra check's "run" takes no argument.
set -euo pipefail
exec bash .github/ci/gragas-try-empty.sh "$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)"
