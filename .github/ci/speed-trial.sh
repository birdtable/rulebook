#!/usr/bin/env bash
# One trial of the timed check alone, never landed. The new TypeScript project of gragas-try-empty.sh is set up by
# the same functions, then checked four times with nothing kept. Each check prints its time, end code, word and the
# not_checked rows that name a cause. One that does not end 0 also prints its not-judged findings, and one gragas
# refuses as a whole prints how it ended and gragas's sentence of why. Nothing else of what a timed check says is
# printed.
#
# usage, from the repository's root: bash .github/ci/speed-trial.sh <full gragas sha>
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard speed-trial.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/speed-trial.XXXXXX")
root=$PWD
build_gragas "${1:?the full sha of gragas}"
source=$work/build/source
rulebook_source
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
stamped "$work/stamped/gragas" ""
gragas=$work/stamped/gragas
fetch_tools
locked="$locked dependency-cruiser"
more_programs
set_up "$work/speed" ts all

# timed <what>: one check of that project, timed; prints what it said of itself and sets code.
timed() {
	local began rows
	code=0
	began=$(date +%s%N)
	gg "$work/speed" check --json >"$work/timed.json" 2>"$work/timed.err" || code=$?
	echo "TRIAL $1: $((($(date +%s%N) - began) / 1000000)) ms, ended $code"
	echo "TRIAL word: $(jq -r '.word // .ended // "none"' "$work/timed.json" || echo "no JSON")"
	rows=$(jq -c --argjson code "$code" '(.not_checked[]? | select(.cause != null)),
		(select($code != 0) | .findings[]? | select(.kind == "not-judged")),
		(select(.error != null) | {ended, msg: .error.msg})' "$work/timed.json") || rows=""
	if [ -n "$rows" ]; then
		printf '%s\n' "$rows" | sed 's/^/TRIAL row: /'
	else
		echo "TRIAL no such row; lines on stderr: $(wc -l <"$work/timed.err")"
	fi
}

red=0
for n in 1 2 3 4; do
	echo "kept answers taken out: $(forget_answers "$work/home-speed")"
	echo "other kept folders taken out: $(forget_kept "$work/home-speed")"
	timed "cold check $n"
	[ "$code" = 0 ] || red=1
done
exit "$red"
