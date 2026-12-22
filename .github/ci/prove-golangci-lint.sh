#!/usr/bin/env bash
# gragas prove for every rule with a golangci-lint binding and a pair. golangci-lint comes from its release,
# checked against the sha256 tools.yaml pins. Run from the repository's root by ci.yml, after prepare.sh, on
# the go tools.yaml pins. Nothing from the event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
. .github/ci/prove.sh
want=$(pin go)
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
golangci_lint "$work"
"$work/golangci-lint" version
name_tool golangci-lint "$lint_version" "$work/golangci-lint"

prove_tool golangci-lint
