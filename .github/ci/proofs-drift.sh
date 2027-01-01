#!/usr/bin/env bash
# proofs.yml makes by hand the proofs ci.yml makes. Red unless each of its jobs is ci.yml's job of that name
# without the condition, and every job of ci.yml that hands out a grid, or checks the shards of one, is there.
# From the repository's root.
set -euo pipefail
ci=.github/workflows/ci.yml by_hand=.github/workflows/proofs.yml

# ids <file>: the ids of its jobs.
ids() { awk '/^jobs:$/ { on = 1; next } on && /^  [a-z][a-z-]*:$/ { sub(/:$/, ""); print $1 }' "$1"; }
# job <file> <id>: the job's lines, without comments and its condition.
job() {
	awk -v id="  $2:" '$0 == id { on = 1; print; next } on && /^  [^ #]/ { on = 0 }
		on && !/^ *#/ && !/^    if: / { print }' "$1"
}

red=0
for id in $(ids "$by_hand"); do
	if [ "$(job "$by_hand" "$id")" != "$(job "$ci" "$id")" ]; then
		echo "::error file=$by_hand::job $id is not ci.yml's job of that name"; red=1
	fi
done
for id in $(ids "$ci"); do
	if job "$ci" "$id" | grep -q -E 'dist/grid|-whole:$|^  proofs-drift:$' && ! ids "$by_hand" | grep -q -x "$id"; then
		echo "::error file=$by_hand::ci.yml's proving job $id is not here"; red=1
	fi
done
if grep -q -E '^    if:|^  (push|pull_request|merge_group|schedule|workflow_call):|^    inputs:' "$by_hand"; then
	echo "::error file=$by_hand::it runs by hand alone, with no input and no condition"; red=1
fi
[ "$red" = 0 ] && echo "proofs.yml: $(ids "$by_hand" | wc -l | tr -d ' ') jobs, each as in ci.yml"
exit "$red"
