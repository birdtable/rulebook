#!/usr/bin/env bash
# The second job of release-build.yml, on a fresh runner: builds the release again from the same commit by the
# same script, and holds the first job's artifact to it: its sha256, and the same source, t2 fingerprint and
# tagged tree, parent and messages. The tag's parent is the source and nothing else.
#
# usage: bash .github/ci/release-again.sh <the first job's artifact> <folder for the rebuild>, from the
# repository's root
set -euo pipefail
. .github/ci/release-checks.sh

fail() {
	echo "::error::$1"
	exit 1
}

taken=$(cd "${1:?the folder of the first artifact}" && pwd)
again=${2:?the folder for the rebuild}
release_files "$taken"
(cd "$taken" && sha256sum -c SHA256SUMS)
bash .github/ci/release-build.sh "$again"
again=$(cd "$again" && pwd)
work=$(mktemp -d "${RUNNER_TEMP:?}/again.XXXXXX")
git clone -q . "$work/taken"
git clone -q . "$work/again"
tag_facts "$work/taken" "$taken"/v*.bundle >"$work/taken.facts"
tag_facts "$work/again" "$again"/v*.bundle >"$work/again.facts"
tag_object "$work/taken" "$taken/release.txt"
diff "$work/taken.facts" "$work/again.facts" || fail "the first job's artifact releases other than this rebuild does"
for said in source t2; do
	a=$(grep "^$said " "$taken/release.txt") || fail "the artifact's release.txt names no $said"
	b=$(grep "^$said " "$again/release.txt") || fail "the rebuild's release.txt names no $said"
	[ "$a" = "$b" ] || fail "the artifact says '$a', the rebuild '$b'"
done
source=$(sed -n -E 's/^source ([0-9a-f]{40})$/\1/p' "$again/release.txt")
grep -q -x -F -- "parents $source" "$work/taken.facts" || fail "the tag does not stand on $source alone"
echo "a second runner releases what the first did, from $source"
