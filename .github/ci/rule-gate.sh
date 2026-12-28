#!/usr/bin/env bash
# The rule gate on a pull request: no active must rule may be unheld that was held in the branch it goes into.
# Run from the repository's root by ci.yml as the validate command of its own call, after prepare.sh and only
# when proof-whole passed: that job has then run every ast-grep pair of the rules provable ast-grep names.
#
# usage: .github/ci/rule-gate.sh
set -euo pipefail
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# A gragas that marks no warning would read a check below error as held.
grep -q -F 'MarkWarns    Mark = "warns"' "${RUNNER_TEMP:?}/gragas/source/internal/model/standing.go" ||
	{ echo "::error::the pinned gragas does not mark a check below error"; exit 1; }

work=$(mktemp -d "$RUNNER_TEMP/rule-gate.XXXXXX")
git clone -q . "$work/base"
git -C "$work/base" checkout -q --detach "$(git rev-parse "origin/${GITHUB_BASE_REF:-main}")"

# must_ids <folder of a checkout>: its active must rules.
must_ids() {
	jq -r 'select(.status == "active" and .strength == "must") | .id' "$1"/rulebook/*/*/rules/*.jsonl | LC_ALL=C sort
}
# standing <folder of a checkout> <out>: the standing file of the tree checked out there, for the rules on stdin.
standing() {
	(
		cd "$1"
		ids=$(cat)
		: >"$work/answers"
		if [ -n "$ids" ]; then
			explained "$work/answers" gragas <<<"$ids"
		fi
		provable ast-grep >"$work/proven"
		standing_of "$(git rev-parse 'HEAD^{tree}')" rulebook/pairs "$work/answers" "$work/proven"
	) >"$2"
}
today=$(date -u +%F)
tree=$(git rev-parse 'HEAD^{tree}')
must_ids . >"$work/must"
standing . "$work/now.json" <"$work/must"
# The base is asked only about the rules unheld here: compare reads its answer for no other.
book_of rulebook "$work/book"
unheld "$work/book" "$work/now.json" .github/ci/unheld-rules.jsonl "$today" "$tree" compare |
	cut -d: -f1 | LC_ALL=C sort >"$work/unheld"
must_ids "$work/base" >"$work/base-must"
# The branch's tree passed this gate or its release on its own way in, so its pairs are read as run.
# The base is that branch's tip: a head without its newest commits can be red for a rule they have just made held.
LC_ALL=C comm -12 "$work/unheld" "$work/base-must" >"$work/asked"
standing "$work/base" "$work/before.json" <"$work/asked"

rules_held compare "$today" "$tree" \
	rulebook "$work/now.json" .github/ci/unheld-rules.jsonl \
	"$work/base/rulebook" "$work/before.json" "$work/base/.github/ci/unheld-rules.jsonl"
