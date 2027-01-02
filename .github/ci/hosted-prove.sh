#!/usr/bin/env bash
# gragas prove over the pairs of the four rules that the hosted job then takes from trial to active: web.parts.22
# (eslint), tests.generated.3 and web.speed.4 (ast-grep) and docs.glossary.1 (spectral), and no other rule. Green
# only when every pair is proven. Run from the repository's root by hosted-book.sh, after .github/ci/prepare.sh.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# In place of prove.sh's own two: the four rules, by tool. Its deal reads the book itself for eslint, so it is
# replaced too.
provable() {
  case $1 in
  eslint) echo web.parts.22 ;;
  ast-grep) printf '%s\n' tests.generated.3 web.speed.4 ;;
  spectral) echo docs.glossary.1 ;;
  esac
}
deal() { provable "$1"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"

# spectral, from the lock file the other tools come from.
mkdir "$work/other"
node_tools .github/ci/other-tools "$work/other"
dir=$work/other/node_modules/@stoplight/spectral-cli
script=$(jq -er '.bin | if type == "string" then . else .spectral end' "$dir/package.json")
version=$(jq -er .version "$dir/package.json")
echo "spectral $version"
name_tool spectral "$version" "$dir/${script#./}"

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

# eslint as prove-eslint.sh takes it.
mkdir "$work/es"
node_tools .github/ci/pairs-tools "$work/es"
lay_checkers "$work/es"
version=$(jq -r .version "$work/es/node_modules/eslint/package.json")
echo "eslint $version"
name_tool eslint "$version" "$work/es/node_modules/eslint/bin/eslint.js"

failed=0
lines=()
for tool in eslint ast-grep spectral; do
  # A grid of the tool before this one must not be counted for it.
  rm -f rulebook/proof/grid.json
  set +e
  (set -e; prove_tool "$tool")
  code=$?
  set -e
  [ "$code" = 0 ] || failed=1
  lines+=("$tool: exit $code")
done
printf '%s\n' "${lines[@]}"
exit "$failed"
