#!/usr/bin/env bash
# gragas prove over the two pairs of tests.admission.15 (ast-grep), and no other rule. Run from the repository's
# root by hosted-admission.sh.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# In place of prove.sh's own two: this one rule.
provable() {
  case $1 in
  ast-grep) echo tests.admission.15 ;;
  esac
}
deal() { provable "$1"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"

# ast-grep as prove-ast-grep.sh takes it: the platform package's binary, from its own lock file.
mkdir "$work/sg"
cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$work/sg/"
npm ci --prefix "$work/sg" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
mkdir -p node_modules/@ast-grep
cp -R "$work/sg/node_modules/@ast-grep/cli" node_modules/@ast-grep/
bin=$work/sg/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
read -r _ version < <("$bin" --version)
echo "ast-grep $version"
name_tool ast-grep "$version" "$bin"
rm -f rulebook/proof/grid.json
prove_tool ast-grep
