#!/usr/bin/env bash
# gragas prove over the knip pairs of one rule, and no other. Run from the repository's root by numbers-book.sh.
# usage: bash .github/ci/numbers-prove.sh <rule>
set -eo pipefail
umask 022
rule=${1:?the rule to prove}
. .github/ci/pins.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# In place of prove.sh's own two: this one rule.
provable() {
	case $1 in
	knip) echo "$rule" ;;
	esac
}
deal() { provable "$1"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"
# node stands first on the PATH in a folder only this account and root can write.
mkdir "$work/node"
install -m 755 "$(node -p process.execPath)" "$work/node/node"
export PATH="$work/node:$PATH"
mkdir "$work/npm"
node_tools .github/ci/other-tools "$work/npm"
dir=$work/npm/node_modules/knip
script=$(jq -er '.bin | if type == "string" then . else .knip end' "$dir/package.json")
version=$(jq -er .version "$dir/package.json")
echo "knip $version"
name_tool knip "$version" "$dir/${script#./}"
rm -f rulebook/proof/grid.json dist/grid/grid.json
prove_tool knip
