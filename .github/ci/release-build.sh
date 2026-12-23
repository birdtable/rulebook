#!/usr/bin/env bash
# Builds this rulebook's release from the newest commit of main under the one checked out, and hands the release tag over as a git bundle.
# It pushes nothing and holds no token that could: a person reads the result and pushes that very tag.
#
# - gragas is the released one tools.yaml's gragas line pins (gragas-release.sh).
# - gragas release, then gragas release tag, in a clone of the commit; then both again in a second clone,
#   and the two releases are compared file by file, their tags' trees and messages too.
# - The release names the engine release-checks.sh names, and the tag's commit has one parent, this commit.
# - A second plan, against the release just built, has to find nothing to release.
# - The source commit is the newest commit of main under the one checked out, which may add only files
#   under .github (source_of). It and gragas's commit are each to be on their main. OFF_MAIN=report, a
#   trial, only says so in the job's summary; anything else refuses.
# - --previous is the folder of the release before, from its pinned tag (previous_folder). gragas computes the
#   number from it, and another number than release-checks.sh expects stops the build (version_ok).
# - No --package, --checker or --go-analyzers: it ships no checker code.
#
# usage: bash .github/ci/release-build.sh <folder for the result>, from the repository's root
set -euo pipefail
# gragas reads no settings file below a folder its group can write, so what this makes is the owner's alone.
umask 022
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
gversion=$(bash .github/ci/gragas-release.sh "$work/build") || fail "no released gragas to build with"
git=$(command -v git)

summary() { echo "$1" | tee -a "${GITHUB_STEP_SUMMARY:?}"; }

git init -q --bare "$work/gragas-main"
git -C "$work/gragas-main" fetch -q --filter=tree:0 https://github.com/birdtable/gragas "refs/tags/v$gversion"
gsha=$(git -C "$work/gragas-main" rev-parse 'FETCH_HEAD^{commit}')
git -C "$work/gragas-main" fetch -q --filter=tree:0 https://github.com/birdtable/gragas main
source_on=$(on_main "$src" "$sha" refs/remotes/origin/main)
gragas_on=$(on_main "$work/gragas-main" "$gsha" FETCH_HEAD)
summary "- the rulebook's source $sha is on main: $source_on"
summary "- gragas $gsha is on main: $gragas_on"
main_ok "${OFF_MAIN:-refuse}" "the rulebook's source $sha" "$source_on"
main_ok "${OFF_MAIN:-refuse}" "gragas $gsha" "$gragas_on"
previous_folder "$src" "$work/previous" || fail "no previous release to compute the number from"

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
	# This run takes the records of a release whose tag is already out, and gragas makes no tag that is there:
	# the copy of it in this throwaway clone goes. Nothing is pushed, and the bundle made here is never taken.
	if git -C "$work/clone$n" rev-parse -q --verify "refs/tags/v$next_version" >/dev/null; then
		git -C "$work/clone$n" tag -d "v$next_version"
	fi
	# gragas release opens every plugin of the lock, and this home has approved none: exactly those are approved
	# here, each by version and digest, once tools.yaml is seen to pin every one of them.
	local pins ref digest
	pins=$(lock_pins "$work/clone$n") || fail "the plugin lock and tools.yaml do not agree"
	while read -r ref digest; do
		echo "--- approve $ref $digest"
		gragas "$n" plugin approve "$ref" --digest "$digest" --apply </dev/null
	done <<<"$pins"
	gragas "$n" plugin list
	echo "--- the plan"
	# Without --apply the run ends "declined"; what it prints names what stops a release.
	gragas "$n" release --previous ../previous --releases "../releases$n" || true
	echo "--- the release"
	# gragas writes the command as typed into its history line, so the folders are given from the clone, and
	# the line holds no path of the build machine.
	gragas "$n" release --previous ../previous --releases "../releases$n" --apply 2>&1 | tee "$work/made$n"
	local made=("$work/releases$n"/*)
	[ "${#made[@]}" = 1 ] && [ -f "${made[0]}/bundle.json" ] || fail "release wrote no one folder with a bundle.json"
	version=${made[0]##*/}
	version_ok "$version"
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

# What release --apply wrote into the rulebook itself, as a patch of the source commit: the version row and
# the history line, to be laid down on main as it is. It is a folder of its own beside the release's, so the
# files of the release's artifact stay as they were.
records=$out-records
mkdir "$records"
git -C "$work/clone1" add -A
git -C "$work/clone1" diff --cached --binary "$sha" >"$records/records.patch"
git -C "$work/clone1" diff --cached --stat "$sha"
for f in rulebook/rulebook.jsonl rulebook/history.jsonl; do
	git -C "$work/clone1" diff --cached --quiet "$sha" -- "$f" && fail "release left $f as it was"
done
(cd "$records" && sha256sum records.patch)

git -C "$work/clone1" bundle create "$out/v$version.bundle" "refs/tags/v$version" "^$sha"
git -C "$work/clone1" bundle verify "$out/v$version.bundle"
{
	echo "source $sha"
	echo "t2 $t2"
	echo "tag v$version $(git -C "$work/clone1" rev-parse "refs/tags/v$version")"
	"$work/build/gragas" version
	cat "$work/tag1"
} >"$out/release.txt"
(cd "$out" && sha256sum "v$version.bundle" release.txt >SHA256SUMS)
cat "$out/release.txt" "$out/SHA256SUMS"

# The artifact is public and no scan of CI's reads it, so what goes into it is read here, before the run ends
# green: the tagged tree, the tag's messages and the two text files, for the build machine's paths and for
# secrets. The names list is not on a hosted runner; a person reads that before the tag.
echo "--- reading what was built"
mkdir "$work/read"
git -C "$work/clone1" archive "v$version" | tar -x -C "$work/read"
tag_facts "$work/clone1" "$out/v$version.bundle" >"$work/read/TAG_FACTS"
cp "$out/release.txt" "$out/SHA256SUMS" "$records/records.patch" "$work/read/"
clean_of "$work/read" "$src" "$RUNNER_TEMP" "${HOME:?}"
# The release archive content.yml scans with, as checkers-node.sh fetches it.
gitleaks_version=8.30.1
gitleaks_sha256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
curl -fsSL --retry 3 -o "$work/gitleaks.tar.gz" \
	"https://github.com/gitleaks/gitleaks/releases/download/v$gitleaks_version/gitleaks_${gitleaks_version}_linux_x64.tar.gz"
echo "$gitleaks_sha256  $work/gitleaks.tar.gz" | sha256sum -c -
tar -xzf "$work/gitleaks.tar.gz" -C "$work" gitleaks
(cd "$work/read" && "$work/gitleaks" dir . --config "$src/.gitleaks.toml" --redact --no-banner)
summary "- v$version, $t2"
while read -r sum file; do
	summary "- sha256 $sum $file"
done <"$out/SHA256SUMS"
