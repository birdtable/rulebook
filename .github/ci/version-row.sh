#!/usr/bin/env bash
# The version row of rulebook/rulebook.json names the newest release: the highest v<x.y.z> tag of origin.
# gragas release writes that row and a line of history.jsonl into the book it releases from, and a pull
# request lays them on main. This is red until it has: between a tag and that pull request every other run
# is red here, and that pull request, whose own tree holds the new row, is not.
#
# One row may stand above the newest release: where that release's tag holds the old form, which gragas cannot
# read, release.sh takes the declared version for a first release, so the row names the tag's next major. A
# release of the new form ends the case.
#
# usage: bash .github/ci/version-row.sh, from the repository's root
set -euo pipefail
. .github/ci/release-checks.sh

# first_after <repository> <newest version> <row>: the newest release's tag, which the repository has to hold, is
# of the old form, and release.sh would take the row for a first release after it.
first_after() {
	local tag folder form
	tag=$(previous_tag "$1") || return 1
	[ "$tag" = "v$2" ] || return 1
	folder=$(mktemp -d "${TMPDIR:-/tmp}/version-row-tag.XXXXXX")/tree
	previous_folder "$1" "$folder" || return 1
	form=$(release_form "$folder" "$tag" "$3") || return 1
	[ "$form" = first ]
}

# row_is_newest <rulebook.json> <file of ls-remote lines> <repository>: the row's version is the highest released
# tag's, or its next major where first_after holds.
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
		if [ "$row" = "$((10#${newest%%.*} + 1)).0.0" ] && first_after "$3" "$newest" "$row"; then
			return 0
		fi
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

# tagged <folder> <file the release's tag holds>: a repository whose one release is v2.0.0.
tagged() {
	git init -q "$1"
	echo '{}' >"$1/$2"
	git -C "$1" add "$2"
	git -C "$1" -c user.name=plant -c user.email=plant@invalid -c commit.gpgsign=false commit -q -m plant
	git -C "$1" -c tag.gpgsign=false tag v2.0.0
}
tagged "$plant/old" bundle.json
tagged "$plant/new" rulebook.json
git init -q "$plant/untagged"
tag v2.0.0 >"$plant/two"
for version in 2.1.0 3.0.0 4.0.0; do
	echo "{\"version\":\"$version\"}" >"$plant/$version"
done

# held <words> <rulebook.json> <tags> [repository]: red, saying those words.
held() {
	local said
	if said=$(row_is_newest "$2" "$3" "${4:-$plant/old}" 2>&1); then
		echo "::error::the plant passed: $1"
		exit 1
	fi
	grep -q -F -- "$1" <<<"$said" || {
		echo "::error::the plant is red without '$1': $said"
		exit 1
	}
}
row_is_newest "$plant/newest" "$plant/tags" "$plant/old"
held "says '1.9.0' and the newest release is v1.10.0" "$plant/behind" "$plant/tags"
held "no released v* tag was read" "$plant/newest" "$plant/none"
row_is_newest "$plant/3.0.0" "$plant/two" "$plant/old"
held "says '2.1.0' and the newest release is v2.0.0" "$plant/2.1.0" "$plant/two"
held "says '4.0.0' and the newest release is v2.0.0" "$plant/4.0.0" "$plant/two"
held "says '3.0.0' and the newest release is v2.0.0" "$plant/3.0.0" "$plant/two" "$plant/new"
held "says '3.0.0' and the newest release is v2.0.0" "$plant/3.0.0" "$plant/two" "$plant/untagged"

git ls-remote --tags origin 'v*' >"$plant/origin"
row_is_newest rulebook/rulebook.json "$plant/origin" .
