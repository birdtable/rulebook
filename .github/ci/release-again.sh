#!/usr/bin/env bash
# The dry run's second build, as a script of its own: an extra check's "run" takes no argument.
set -euo pipefail
exec bash .github/ci/release.sh again
