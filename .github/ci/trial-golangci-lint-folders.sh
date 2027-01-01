#!/usr/bin/env bash
# gragas prove for every rule with a golangci-lint binding and a pair. golangci-lint comes from its release,
# checked against the sha256 tools.yaml pins. Run from the repository's root by ci.yml, one shard of the
# rules a job, and by pairs.yml, all of them, as the validate command of its call, after prepare.sh. That job sets up no go: the runner's go fetches the toolchain
# tools.yaml pins and checks it against Go's checksum database. Nothing from the event reaches this script.
#
# usage: prove-golangci-lint.sh [<shard> <shards>], or: prove-golangci-lint.sh whole <shards> <the shards' result>
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
. .github/ci/prove.sh
# The trial's first wave: the rules whose pair is a folder, and no other.
provable() { bound "$1" '.status == "active" or .status == "trial"' | cut -d' ' -f1 | LC_ALL=C sort -u |
  while read -r rule; do if compgen -G "rulebook/pairs/$rule/*/bad/" >/dev/null; then echo "$rule"; fi; done; }
if [ "$1" = whole ]; then
  whole_list golangci-lint "$2" "$3" .github/workflows/ci.yml golangci
  exit
fi
want=$(pin go)
root=$(GOTOOLCHAIN="go$want" go env GOROOT)
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
# gragas hands a run no folder of PATH that others may write, and setup-go's are such: a copy of that Go,
# with their write bit off, goes first.
cp -R "$root" "$work/go"
chmod -R go-w "$work/go"
unset GOROOT
export PATH="$work/go/bin:$PATH" GOTOOLCHAIN=local GOWORK=off
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
golangci_lint "$work"
echo "golangci-lint $lint_version"
name_tool golangci-lint "$lint_version" "$work/golangci-lint"

prove_tool golangci-lint "$@"
