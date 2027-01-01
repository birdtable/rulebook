#!/usr/bin/env bash
# Trial only, never merged: gragas prove with no pair number taken out of any rule, so a run names its
# rules and leaves the rule files as committed. The answers are read from the log: how long a part takes,
# whether golangci-lint's examples that are folders are proven, whether ESLint's pairs are, and whether the
# tsc casing pair passes with the temp folder on a disk that folds case. Nothing is uploaded.
#
# usage: trial-prove.sh ast-grep|golangci|golangci-folders|eslint|tsc
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh

# No rule file is changed for a run.
elsewhere() { :; }
eval "whole_$(declare -f provable)"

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
ast-grep)
  # The first of four parts of the rules.
  provable() { whole_provable "$1" | shard_of 1 4; }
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
  export PATH="$root/bin:$PATH" GOTOOLCHAIN=local GOWORK=off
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
eslint)
  node_tools .github/ci/pairs-tools
  bin=$work/node_modules/eslint/bin/eslint.js
  version=$(jq -r .version "$work/node_modules/eslint/package.json")
  name_tool eslint "$version" "$bin"
  run eslint
  ;;
tsc)
  # The disk as prove-tsc.sh makes it, here before prove so that its temp folder is on it.
  truncate -s 1G "$work/casefold.img"
  mkfs.ext4 -q -O casefold "$work/casefold.img"
  sudo mkdir /0
  sudo mount -o loop "$work/casefold.img" /0
  sudo mkdir /0/1
  sudo chattr +F /0/1
  sudo chown "$(id -u):$(id -g)" /0/1
  chmod 700 /0/1
  mkdir /0/1/9
  node_tools .github/ci/pairs-tools
  cp -R "$work/node_modules" /0/1/
  bin=/0/1/node_modules/typescript/bin/tsc
  read -r _ version < <(node "$bin" --version)
  name_tool tsc "$version" "$bin"
  export TMPDIR=/0/1/9
  run tsc
  ;;
*)
  echo "usage: trial-prove.sh ast-grep|golangci|golangci-folders|eslint|tsc" >&2
  exit 2
  ;;
esac
