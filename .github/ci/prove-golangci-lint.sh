#!/usr/bin/env bash
# gragas prove for every rule with a golangci-lint binding and a pair, one shard of them a run. golangci-lint comes from its release,
# checked against the sha256 tools.yaml pins. Run from the repository's root by ci.yml, and by pairs.yml with
# no argument for the whole list, as the validate command of its call, after prepare.sh. That job sets up no go: the runner's go fetches the toolchain
# tools.yaml pins and checks it against Go's checksum database. Nothing from the event reaches this script.
#
# usage: prove-golangci-lint.sh [<shard> <shards>], or: prove-golangci-lint.sh whole <shards> <the shards' result>
set -eo pipefail
if [ "${1:-}" = whole ]; then
  bash .github/ci/prove-test.sh
  . .github/ci/prove.sh
  whole_list golangci-lint "$2" "$3" .github/workflows/ci.yml golangci
  exit
fi
. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
. .github/ci/prove.sh
want=$(pin go)
root=$(GOTOOLCHAIN="go$want" go env GOROOT)
export PATH="$root/bin:$PATH" GOTOOLCHAIN=local GOWORK=off
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
golangci_lint "$work"
echo "golangci-lint $lint_version"
name_tool golangci-lint "$lint_version" "$work/golangci-lint"

prove_tool golangci-lint "${1:-1}" "${2:-1}"
