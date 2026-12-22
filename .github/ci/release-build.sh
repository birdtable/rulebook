#!/usr/bin/env bash
# Builds this rulebook's release from the newest commit of main under the one checked out, and hands the release tag over as a git bundle.
# It pushes nothing and holds no token that could: a person reads the result and pushes that very tag.
#
# - gragas is built from the commit of its main that tools.yaml pins (gragas-build.sh).
# - gragas release, then gragas release tag, in a clone of the commit; then both again in a second clone,
#   and the two releases are compared file by file, their tags' trees and messages too.
# - The release names the engine release-checks.sh names, and the tag's commit has one parent, this commit.
# - A second plan, against the release just built, has to find nothing to release.
# - The source commit is the newest commit of main under the one checked out, which may add only files
#   under .github (source_of). It and gragas's commit are each to be on their main. OFF_MAIN=report, a
#   trial, only says so in the job's summary; anything else refuses.
# - No --previous: it is the first built release. No --package, --checker or --go-analyzers: it ships no
#   checker code.
#
# usage: bash .github/ci/release-build.sh <folder for the result>, from the repository's root
set -euo pipefail
. .github/ci/release-checks.sh

fail() {
	echo "::error::$1"
	exit 1
}

out=${1:?the folder for the result}
bash .github/ci/release-checks-test.sh

src=$PWD
sha=$(source_of "$src" refs/remotes/origin/main "${OFF_MAIN:-refuse}") || fail "no commit to build the release from"
[ -z "$(git status --porcelain)" ] || fail "the checkout holds changes, so its build files are not the ones committed"
mkdir "$out"
out=$(cd "$out" && pwd)
work=$(mktemp -d "${RUNNER_TEMP:?}/release.XXXXXX")
bash .github/ci/gragas-build.sh "$work/build"
git=$(command -v git)

summary() { echo "$1" | tee -a "${GITHUB_STEP_SUMMARY:?}"; }

gsha=$(git -C "$work/build/source" rev-parse HEAD)
git init -q --bare "$work/gragas-main"
git -C "$work/gragas-main" fetch -q --filter=tree:0 https://github.com/birdtable/gragas main
source_on=$(on_main "$src" "$sha" refs/remotes/origin/main)
gragas_on=$(on_main "$work/gragas-main" "$gsha" FETCH_HEAD)
summary "- the rulebook's source $sha is on main: $source_on"
summary "- gragas $gsha is on main: $gragas_on"
main_ok "${OFF_MAIN:-refuse}" "the rulebook's source $sha" "$source_on"
main_ok "${OFF_MAIN:-refuse}" "gragas $gsha" "$gragas_on"

# gragas <clone number> <arguments>: in that clone, with no settings but the git it is given.
gragas() {
	local n=$1
	shift
	(cd "$work/clone$n" && env -i HOME="$work/home$n" PATH=/usr/bin:/bin GRAGAS_GIT="$git" "$work/build/gragas" "$@")
}

# build <clone number>: sets version.
build() {
	local n=$1
	git clone -q "$src" "$work/clone$n"
	git -C "$work/clone$n" checkout -q --detach "$sha"
	git -C "$work/clone$n" config user.name 'github-actions[bot]'
	git -C "$work/clone$n" config user.email '41898282+github-actions[bot]@users.noreply.github.com'
	mkdir "$work/home$n" "$work/releases$n"
	echo "--- the plan"
	# Without --apply the run ends "declined"; what it prints names what stops a release.
	gragas "$n" release --releases "$work/releases$n" || true
	echo "--- the release"
	gragas "$n" release --releases "$work/releases$n" --apply 2>&1 | tee "$work/made$n"
	local made=("$work/releases$n"/*)
	[ "${#made[@]}" = 1 ] && [ -f "${made[0]}/bundle.json" ] || fail "release wrote no one folder with a bundle.json"
	version=${made[0]##*/}
	engine_ok "${made[0]}/bundle.json"
	gragas "$n" release tag "${made[0]}" --apply
	one_parent "$work/clone$n" "v$version" "$sha"
	echo "--- the plan again"
	local again
	again=$(gragas "$n" release --previous "$work/releases$n/$version" --releases "$work/releases$n" 2>&1) || true
	echo "$again"
	no_change "$again" "$version"
}

build 1
first=$version
build 2
[ "$first" = "$version" ] || fail "the two runs made $first and $version"

diff -r "$work/releases1/$version" "$work/releases2/$version" || fail "the two runs' release folders differ"
for n in 1 2; do
	git -C "$work/clone$n" rev-parse "refs/tags/v$version^{tree}" >"$work/tag$n"
	git -C "$work/clone$n" for-each-ref --format='%(contents)' "refs/tags/v$version" >>"$work/tag$n"
done
cmp "$work/tag1" "$work/tag2" || fail "the two runs' tags differ"

t2=$(sed -n -E 's/.*wrote .* at (t2:[0-9a-f]{64}).*/\1/p' "$work/made1")
[ -n "$t2" ] || fail "release printed no t2 fingerprint of the folder it wrote"

git -C "$work/clone1" bundle create "$out/v$version.bundle" "refs/tags/v$version" "^$sha"
git -C "$work/clone1" bundle verify "$out/v$version.bundle"
{
	echo "source $sha"
	echo "tag v$version $(git -C "$work/clone1" rev-parse "refs/tags/v$version")"
	"$work/build/gragas" version
	cat "$work/tag1"
} >"$out/release.txt"
(cd "$out" && sha256sum "v$version.bundle" release.txt >SHA256SUMS)
cat "$out/release.txt" "$out/SHA256SUMS"
summary "- v$version, $t2"
while read -r sum file; do
	summary "- sha256 $sum $file"
done <"$out/SHA256SUMS"
