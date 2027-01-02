#!/usr/bin/env bash
# gragas prove over the pairs of the nine rules that have just entered trial or, for the may rule ts.lint.8, come
# into force, and no other rule. By a push of one trial branch alone, never landed. Green only when every pair is
# proven. Run from the repository's root after .github/ci/prepare.sh. Nothing from the event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# In place of prove.sh's own two: the nine rules, by tool. Its deal reads the book itself for eslint, so it is
# replaced too.
provable() {
  case $1 in
  stylelint) printf '%s\n' web.tokens.3 web.tokens.6 ;;
  html-validate) echo web.tokens.3 ;;
  eslint) printf '%s\n' ts.lint.8 web.testing.18 web.testing.19 web.testing.20 web.tokens.16 web.tokens.3 web.tokens.6 ;;
  ast-grep) printf '%s\n' tests.isolation.6 web.content.2 ;;
  esac
}
deal() { provable "$1"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"

failed=0
lines=()
prove() {
  local tool=$1 code
  # A grid of the tool before this one must not be counted for it.
  rm -f rulebook/proof/grid.json
  set +e
  (set -e; prove_tool "$tool")
  code=$?
  set -e
  [ "$code" = 0 ] || failed=1
  lines+=("$tool: exit $code")
}

# stylelint and html-validate, from the lock file the other tools come from. They are proven before eslint's
# packages are laid over these.
mkdir "$work/other"
node_tools .github/ci/other-tools "$work/other"
for tool in stylelint html-validate; do
  dir=$work/other/node_modules/$tool
  script=$(jq -er --arg t "$tool" '.bin | if type == "string" then . else .[$t] end' "$dir/package.json")
  version=$(jq -er .version "$dir/package.json")
  echo "$tool $version"
  name_tool "$tool" "$version" "$dir/${script#./}"
done
prove stylelint
prove html-validate

# eslint as prove-eslint.sh takes it.
mkdir "$work/es"
node_tools .github/ci/pairs-tools "$work/es"
lay_checkers "$work/es"
version=$(jq -r .version "$work/es/node_modules/eslint/package.json")
echo "eslint $version"
name_tool eslint "$version" "$work/es/node_modules/eslint/bin/eslint.js"
prove eslint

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
prove ast-grep

printf '%s\n' "${lines[@]}"
exit "$failed"
