#!/usr/bin/env bash
# Builds this rulebook's release from the commit checked out, and hands the release tag over as a git bundle.
# It pushes nothing and holds no token that could: a person reads the result and pushes that very tag.
#
# - gragas is built from the commit of its main that tools.yaml pins (gragas-build.sh).
# - gragas release, then gragas release tag, in a clone of the commit; then both again in a second clone,
#   and the two releases are compared file by file, their tags' trees and messages too.
# - The release names the engine release-checks.sh names, and the tag's commit has one parent, this commit.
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
sha=$(git rev-parse HEAD)
[ -z "$(git status --porcelain)" ] || fail "the checkout holds changes, so what is built is not $sha"
mkdir "$out"
out=$(cd "$out" && pwd)
work=$(mktemp -d "${RUNNER_TEMP:?}/release.XXXXXX")
bash .github/ci/gragas-build.sh "$work/build"
git=$(command -v git)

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
	gragas "$n" release --releases "$work/releases$n" --apply
	local made=("$work/releases$n"/*)
	[ "${#made[@]}" = 1 ] && [ -f "${made[0]}/bundle.json" ] || fail "release wrote no one folder with a bundle.json"
	version=${made[0]##*/}
	engine_ok "${made[0]}/bundle.json"
	gragas "$n" release tag "${made[0]}" --apply
	one_parent "$work/clone$n" "v$version" "$sha"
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
