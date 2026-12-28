#!/usr/bin/env bash
# A trial, read by a person: how long gragas takes to explain one rule of this rulebook, and every active rule
# in one call. It approves plugins, so it runs on a hosted runner alone.
set -euo pipefail
if [ "${GITHUB_ACTIONS:-}" != true ] || [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
	echo "walk/explain.sh approves plugins, so it runs on a GitHub-hosted runner of GitHub Actions alone" >&2
	exit 1
fi
bash .github/ci/prepare.sh now
gragas=$RUNNER_TEMP/gragas/gragas
work=$(mktemp -d "${RUNNER_TEMP:?}/explain.XXXXXX")

ids=$(find rulebook -path '*/rules/*.jsonl' -exec cat {} + | jq -r 'select(.status == "active") | .id' | sort)
mapfile -t all <<<"$ids"
one=${all[0]}
echo "active rules: ${#all[@]}; the one: $one" | tee -a "${GITHUB_STEP_SUMMARY:?}"

red=0
# timed <what> <ids>...: the call's end code and its milliseconds.
timed() {
	local what=$1 code=0 began
	shift
	began=$(date +%s%N)
	"$gragas" explain "$@" --json >"$work/out.json" 2>"$work/err" || code=$?
	echo "STEP $what | end $code | $((($(date +%s%N) - began) / 1000000)) ms | $(wc -c <"$work/out.json") bytes" |
		tee -a "$GITHUB_STEP_SUMMARY"
	[ "$code" = 0 ] || { head -c 2000 "$work/err" "$work/out.json"; red=1; }
}
for run in 1 2 3; do
	timed "one id, run $run" "$one"
	timed "all ids, run $run" "${all[@]}"
	rows=$(jq '.rules | length' "$work/out.json" || echo none)
	echo "STEP rows of the last call: $rows of ${#all[@]}" | tee -a "$GITHUB_STEP_SUMMARY"
	[ "$rows" = "${#all[@]}" ] || red=1
done
exit "$red"
