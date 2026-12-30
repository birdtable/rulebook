#!/usr/bin/env bash
# The rule gate on a pull request: no active must rule may be unheld that was held in the branch it goes into.
# What holds a rule is read from the rule lines of both trees (standing_of), not from gragas explain: that takes
# it from a proof grid, which this job has not.
# Run from the repository's root by ci.yml as the validate command of its own call, and only when proof-whole
# passed: that job has then run every ast-grep pair of the rules provable ast-grep names.
#
# usage: .github/ci/rule-gate.sh
set -euo pipefail
. .github/ci/prove.sh
. .github/ci/release-checks.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/rule-gate.XXXXXX")
list=.github/ci/unheld-rules.jsonl
git clone -q . "$work/base"
git -C "$work/base" checkout -q --detach "$(git rev-parse "origin/${GITHUB_BASE_REF:-main}")"

# standing <folder of a checkout> <out>: the standing file of the tree checked out there.
standing() {
	(
		cd "$1"
		provable ast-grep >"$work/proven"
		standing_of "$(git rev-parse 'HEAD^{tree}')" rulebook/pairs "$work/proven" rulebook
	) >"$2"
}
standing . "$work/now.json"
# The branch's tree passed this gate or its release on its own way in, so its pairs are read as run.
# The base is that branch's tip: a head without its newest commits can be red for a rule they have just made held.
standing "$work/base" "$work/before.json"
held_count "$work/now.json" "this tree"
held_count "$work/before.json" "the branch it goes into"

rules_held compare "$(date -u +%F)" "$(git rev-parse 'HEAD^{tree}')" \
	rulebook "$work/now.json" "$list" \
	"$work/base/rulebook" "$work/before.json" "$work/base/$list"
