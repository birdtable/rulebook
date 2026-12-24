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

# Its own shell, so a red prove still stops at its first failed step and the blinded run comes after it.
set +e
(set -e; prove_tool golangci-lint "${1:-1}" "${2:-1}")
code=$?
set -e

# The first shard then blinds one example on purpose, the good side put where the bad one is, and the check has
# to be red for it. A check that stays green here would let a blind rule through verdict.
if [ "${1:-1}" = 1 ]; then
  # The run above took the other shards' pairs out of the book, so the book is put back first.
  git checkout -q -- rulebook
  mapfile -t left < <(provable golangci-lint)
  for i in "${!left[@]}"; do
    rule=${left[$i]}
    mapfile -t pairs < <(jq -r --arg r "$rule" 'select(.id == $r) | .bindings[]?
      | select(.tool == "golangci-lint" and .pair != null) | .pair' rulebook/*/*/rules/*.jsonl)
    [ -z "$(listed golangci-lint "$rule")" ] && [ -f "rulebook/pairs/$rule/${pairs[0]}/bad.go" ] || continue
    cp "rulebook/pairs/$rule/${pairs[0]}/good.go" "rulebook/pairs/$rule/${pairs[0]}/bad.go"
    echo "--- blinded on purpose: $rule pair ${pairs[0]}"
    if (set -e; prove_tool golangci-lint "$((i + 1))" "${#left[@]}") >"$work/blind.txt" 2>&1; then
      echo "::error::the golangci-lint check stayed green with $rule blinded"; code=1
    elif grep "NOT PROVEN.*$rule" "$work/blind.txt"; then
      echo "red, as it has to be"
    else
      cat "$work/blind.txt"; echo "::error::the blinded run failed for another reason"; code=1
    fi
    break
  done
fi
exit "$code"
