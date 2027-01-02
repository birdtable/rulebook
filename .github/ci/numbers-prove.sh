#!/usr/bin/env bash
# gragas prove over the knip pairs of three rules, and no other. Run from the repository's root by
# numbers-book.sh.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# In place of prove.sh's own two: these three rules.
provable() {
	case $1 in
	knip) printf '%s\n' code.deadcode.1 code.duplication.4 supply.install.8 ;;
	esac
}
deal() { provable "$1"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"
mkdir "$work/npm"
node_tools .github/ci/other-tools "$work/npm"
dir=$work/npm/node_modules/knip
script=$(jq -er '.bin | if type == "string" then . else .knip end' "$dir/package.json")
version=$(jq -er .version "$dir/package.json")
echo "knip $version"
name_tool knip "$version" "$dir/${script#./}"
rm -f rulebook/proof/grid.json
prove_tool knip
