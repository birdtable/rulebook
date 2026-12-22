#!/usr/bin/env bash
# For whoever tags: takes the release's artifact from the green release-build run of a push to the release
# branch at the commit named, and from no other run (pick_run); holds that commit to main (take_ok); then
# builds the release again here and holds the two to the same source, t2 fingerprint and tagged tree, parent
# and messages. That rebuild decides; the run's origin is only the door. It pushes nothing, and reads GitHub
# with gh's own login.
#
# usage: bash .github/ci/bundle-take.sh <run's commit> <commit of main> <folder for the result>, from the root
# of a clean checkout of the run's commit, with origin/main just fetched. Only a folder this ends green over
# is one to tag from, and the tag stands on main's commit.
set -euo pipefail
. .github/ci/release-checks.sh

fail() {
	echo "::error::$1" >&2
	exit 1
}

commit=${1:?the commit the run built at}
source=${2:?the commit of main that is released}
out=${3:?the folder for the result}
for c in "$commit" "$source"; do
	[[ $c =~ ^[0-9a-f]{40}$ ]] || fail "name each commit by its 40 hex digits"
done
[ "$(git rev-parse HEAD)" = "$commit" ] || fail "the checkout is not at $commit, so a rebuild here would not be of it"
take_ok . "$commit" "$source" refs/remotes/origin/main

work=$(mktemp -d "${TMPDIR:-/tmp}/bundle-take.XXXXXX")
api=repos/birdtable/rulebook/actions
gh api "$api/runs?head_sha=$commit&event=push&branch=$release_branch&per_page=100" >"$work/runs.json"
run=$(pick_run "$work/runs.json" "$commit")
artifact=$(gh api "$api/runs/$run/artifacts" --jq '.artifacts[] | select(.name == "release-'"$commit"'" and (.expired | not)) | .id')
[[ $artifact =~ ^[0-9]+$ ]] || fail "run $run holds no one live artifact of the bundle"
gh api "$api/artifacts/$artifact/zip" >"$work/artifact.zip"
mkdir "$out"
unzip -q "$work/artifact.zip" -d "$out"
(cd "$out" && sha256sum -c SHA256SUMS)

RUNNER_TEMP=$work GITHUB_STEP_SUMMARY=$work/summary OFF_MAIN=refuse bash .github/ci/release-build.sh "$work/rebuilt"
git clone -q . "$work/clone"
git clone -q . "$work/clone2"
tag_facts "$work/clone" "$(cd "$out" && pwd)"/v*.bundle >"$work/taken"
tag_facts "$work/clone2" "$work"/rebuilt/v*.bundle >"$work/again"
diff "$work/taken" "$work/again" || fail "the artifact of run $run releases other than a rebuild of $source does"
grep -q -x -F -- "parents $source" "$work/taken" || fail "the tag does not stand on $source alone"
for said in source t2; do
	taken=$(grep "^$said " "$out/release.txt") || fail "the artifact's release.txt names no $said"
	again=$(grep "^$said " "$work/rebuilt/release.txt") || fail "the rebuild's release.txt names no $said"
	[ "$taken" = "$again" ] || fail "the artifact says '$taken', the rebuild '$again'"
done
grep -q -x -F -- "source $source" "$out/release.txt" || fail "the artifact was not built from $source"
echo "run $run: the artifact in $out releases $source as a rebuild does"
