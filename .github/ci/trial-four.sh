#!/usr/bin/env bash
# gragas prove over the pairs of four rules that have just entered trial, and no other rule: postgres.migrations.2
# (squawk), service.contract.26 (spectral), service.authz.10 and lambda.runtime.2 (ast-grep). By a push of one
# trial branch alone, never landed. Green only when all 11 pairs are proven. Run from the repository's root after
# .github/ci/prepare.sh. Nothing from the event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh

# In place of prove.sh's own: the four rules, by tool.
provable() {
  case $1 in
  squawk) echo postgres.migrations.2 ;;
  spectral) echo service.contract.26 ;;
  ast-grep) printf '%s\n' lambda.runtime.2 service.authz.10 ;;
  esac
}

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"

mkdir "$work/npm"
node_tools .github/ci/other-tools "$work/npm"
for pair in 'spectral @stoplight/spectral-cli' 'squawk squawk-cli'; do
  read -r tool package <<<"$pair"
  dir=$work/npm/node_modules/$package
  script=$(jq -er --arg t "$tool" '.bin | if type == "string" then . else .[$t] end' "$dir/package.json")
  version=$(jq -er .version "$dir/package.json")
  echo "$tool $version"
  name_tool "$tool" "$version" "$dir/${script#./}"
done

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

failed=0
lines=()
for tool in squawk spectral ast-grep; do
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
