#!/usr/bin/env bash
# Trial only, never merged: gragas prove with no pair number taken out of any rule, so a run names its
# rules and leaves the rule files as committed. The answers are read from the log: whether golangci-lint's
# examples that are folders are proven with the pinned Go in a folder of the run's own, whether the tsc
# casing pair passes with gragas's cache on a disk that folds case, and what prove says of five named rules.
# Nothing is uploaded.
#
# usage: trial-prove.sh disk|ast-grep-four|golangci|golangci-folders|eslint-one|tsc
# disk is a step of its own, before the plugins are approved: it moves gragas's cache for the later steps.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh

# No rule file is changed for a run.
elsewhere() { :; }
eval "whole_$(declare -f provable)"

if [ "$1" = disk ]; then
  if [ "${CI:-}" != true ] || [ "${GITHUB_ACTIONS:-}" != true ]; then
    echo "disk mounts a file system and moves gragas's cache, so it runs on a CI runner alone" >&2
    exit 2
  fi
  # As prove-tsc.sh makes it: tsc asks whether its own file answers to its path with the case swapped, so
  # every folder above the one that folds is digits alone.
  truncate -s 2G "${RUNNER_TEMP:?}/casefold.img"
  mkfs.ext4 -q -O casefold "$RUNNER_TEMP/casefold.img"
  sudo mkdir /0
  sudo mount -o loop "$RUNNER_TEMP/casefold.img" /0
  sudo mkdir /0/1
  sudo chattr +F /0/1
  sudo chown "$(id -u):$(id -g)" /0/1
  chmod 700 /0/1
  mkdir -m 700 /0/1/9
  : >/0/1/case
  [ -e /0/1/CASE ] || { echo "/0/1 tells case apart" >&2; exit 1; }
  # Go's build cache stays where it was: it follows XDG_CACHE_HOME when not named.
  {
    echo "GOCACHE=$(go env GOCACHE)"
    echo "XDG_CACHE_HOME=/0/1/9"
  } >>"${GITHUB_ENV:?}"
  exit 0
fi

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
# node_tools <lock folder>: its packages in $work, and in the checkout's node_modules, where a proof is keyed.
node_tools() {
  cp "$1/package.json" "$1/package-lock.json" "$work/"
  npm ci --prefix "$work" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
  mkdir -p node_modules
  cp -R "$work/node_modules/." node_modules/
  mkdir "$work/bin"
  install -m 755 "$(command -v node)" "$work/bin/node"
  PATH="$work/bin:$PATH"
}
# run <tool>: prove_tool over what provable names, with its wall time.
run() {
  local code=0 start=$SECONDS
  set +e
  (set -e; prove_tool "$1")
  code=$?
  set -e
  echo "TRIAL $1: exit $code after $((SECONDS - start)) s"
  echo "TRIAL rule files changed: $(git status --porcelain -- rulebook/*/*/rules | wc -l)"
  return "$code"
}

case $1 in
ast-grep-four)
  # Four rules by name.
  provable() { printf '%s\n' arch.shared.8 react.testing.4 service.authz.10 tests.isolation.6; }
  node_tools .github/ci/prove-tools
  bin=$work/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
  read -r _ version < <("$bin" --version)
  name_tool ast-grep "$version" "$bin"
  run ast-grep
  ;;
golangci | golangci-folders)
  . .github/ci/golangci-lint.sh
  want=$(pin go)
  root=$(GOTOOLCHAIN="go$want" go env GOROOT)
  # The modes of every folder from setup-go's go to the top.
  folder=$(dirname "$(command -v go)")
  while :; do
    ls -ld "$folder"
    [ "$folder" != / ] || break
    folder=$(dirname "$folder")
  done
  cp -R "$root" "$work/go"
  chmod -R go-w "$work/go"
  unset GOROOT
  export PATH="$work/go/bin:$PATH" GOTOOLCHAIN=local GOWORK=off
  echo "TRIAL go: $(command -v go), $(go version)"
  golangci_lint "$work"
  name_tool golangci-lint "$lint_version" "$work/golangci-lint"
  if [ "$1" = golangci ]; then
    # The first of three parts of the rules.
    provable() { whole_provable "$1" | shard_of 1 3; }
  else
    # Every rule with an example that is a folder.
    provable() {
      jq -r 'select(.status == "active" or .status == "trial") | .id as $id | .bindings[]?
        | select(.tool == "golangci-lint" and .pair != null) | "\($id) \(.pair)"' rulebook/*/*/rules/*.jsonl |
        while read -r id pair; do
          [ ! -d "rulebook/pairs/$id/$pair/bad" ] || echo "$id"
        done | LC_ALL=C sort -u
    }
  fi
  run golangci-lint
  ;;
eslint-one)
  # One rule by name; its first pair is a folder that holds a manifest and an installed package.
  provable() { echo supply.install.8; }
  node_tools .github/ci/pairs-tools
  bin=$work/node_modules/eslint/bin/eslint.js
  version=$(jq -r .version "$work/node_modules/eslint/package.json")
  name_tool eslint "$version" "$bin"
  run eslint
  ;;
tsc)
  [ "${XDG_CACHE_HOME:-}" = /0/1/9 ] || { echo "the disk step has not run" >&2; exit 2; }
  node_tools .github/ci/pairs-tools
  cp -R "$work/node_modules" /0/1/
  bin=/0/1/node_modules/typescript/bin/tsc
  read -r _ version < <(node "$bin" --version)
  name_tool tsc "$version" "$bin"
  trap 'echo "TRIAL in gragas'"'"'s cache: $(ls -m /0/1/9/gragas)"' EXIT
  run tsc
  ;;
*)
  echo "usage: trial-prove.sh disk|ast-grep-four|golangci|golangci-folders|eslint-one|tsc" >&2
  exit 2
  ;;
esac
