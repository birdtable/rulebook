#!/usr/bin/env bash
# The version row of rulebook/rulebook.json names the newest release: the highest v<x.y.z> tag of origin.
# gragas release writes that row and a line of history.jsonl into the book it releases from, and a pull
# request lays them on main. This is red until it has: between a tag and that pull request every other run
# is red here, and that pull request, whose own tree holds the new row, is not.
#
# usage: bash .github/ci/version-row.sh, from the repository's root
set -euo pipefail
. .github/ci/release-checks.sh

# row_is_newest <rulebook.json> <file of ls-remote lines>: the row's version is the highest released tag's.
# A tag of another shape, a plugin's or a pre-release, is not a release of the rulebook.
row_is_newest() {
	local row newest
	row=$(jq -r '.version // ""' "$1")
	newest=$(sed -n -E 's#^[0-9a-f]{40}\trefs/tags/v((0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))$#\1#p' "$2" |
		sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)
	if [ -z "$newest" ]; then
		echo "::error::no released v* tag was read, so the version row is held to nothing"
		return 1
	fi
	if [ "$row" != "$newest" ]; then
		echo "::error file=rulebook/rulebook.json::the version row says '$row' and the newest release is v$newest: lay what gragas release wrote for it, the version row and its history line, on main"
		return 1
	fi
}

# The plants: the check has to be red over each of these, with its own words, before its green over the book
# counts.
plant=$(mktemp -d "${TMPDIR:-/tmp}/version-row.XXXXXX")
tag() { printf '%040d\trefs/tags/%s\n' 0 "$1"; }
{
	tag v1.9.0
	tag v1.10.0
	tag 'v1.10.0^{}'
	tag v2.0.0-rc.1
	tag plugin/v9.0.0
} >"$plant/tags"
: >"$plant/none"
echo '{"version":"1.10.0"}' >"$plant/newest"
echo '{"version":"1.9.0"}' >"$plant/behind"

tag v2.0.0 >"$plant/two"
for version in 2.1.0 3.0.0 4.0.0; do
	echo "{\"version\":\"$version\"}" >"$plant/$version"
done

# held <words> <rulebook.json> <tags>: red, saying those words.
held() {
	local said
	if said=$(row_is_newest "$2" "$3" 2>&1); then
		echo "::error::the plant passed: $1"
		exit 1
	fi
	grep -q -F -- "$1" <<<"$said" || {
		echo "::error::the plant is red without '$1': $said"
		exit 1
	}
}
row_is_newest "$plant/newest" "$plant/tags"
held "says '1.9.0' and the newest release is v1.10.0" "$plant/behind" "$plant/tags"
held "no released v* tag was read" "$plant/newest" "$plant/none"
held "says '2.1.0' and the newest release is v2.0.0" "$plant/2.1.0" "$plant/two"
held "says '4.0.0' and the newest release is v2.0.0" "$plant/4.0.0" "$plant/two"
held "says '3.0.0' and the newest release is v2.0.0" "$plant/3.0.0" "$plant/two"

git ls-remote --tags origin 'v*' >"$plant/origin"
row_is_newest rulebook/rulebook.json "$plant/origin"
