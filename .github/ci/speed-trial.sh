#!/usr/bin/env bash
# One trial of the timed check, never landed, to see where its time goes. The new TypeScript project of
# gragas-try-empty.sh is set up by the same functions, then checked twice with nothing kept: once with the released
# build, once with the build stamped main.callReport, as speed() of that script does it. Of the second, each line of
# a tool's run and of a plugin call is printed as it comes, after the time since the check began, and then the sums.
# Each check prints its time and end code; one that does not end 0 also prints its not_checked rows that name a
# cause, its not-judged findings and, where gragas refused it as a whole, how it ended and gragas's sentence of why.
# The machine's processors are printed. Nothing else of what a timed check says is printed.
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

echo "TRIAL processors: $(nproc), $(sed -n 's/^model name[[:space:]]*: //p' /proc/cpuinfo | head -1)"

# rows <end code>: of a check that did not end 0, what it said of why.
rows() {
	[ "$1" != 0 ] || return 0
	jq -c '(.not_checked[]? | select(.cause != null)), (.findings[]? | select(.kind == "not-judged")),
		(select(.error != null) | {ended, msg: .error.msg})' "$work/timed.json" | sed 's/^/TRIAL row: /' ||
		echo "TRIAL row: no JSON"
}

# where_time_goes <output of a timed build's check>: as in gragas-try-empty.sh, which cannot be sourced.
where_time_goes() {
	echo "time by tool of the timed check, as ms, count, what; calls overlap, so the sum can pass the check's time:"
	sed -n -E -e 's/^gragas: tool (.*) took=([0-9.]+)ms$/\1 \2/p' \
		-e 's/^gragas: plugin call: ([^ ]+) ([^ ]+) .* took=([0-9.]+)ms$/plugin \1 \2 \3/p' "$1" |
		sed -E 's/ (round|step|steps)=[0-9]+//g' |
		awk '{ took = $NF; $NF = ""; sum[$0] += took; n[$0]++ } END { for (k in sum) printf "%9.0f %4d  %s\n", sum[k], n[k], k }' |
		sort -rn
}

# timed <what>: one check of that project with nothing kept; prints its time and end code and sets code. Each line
# of a tool's run or of a plugin call, which only a timed build prints, is printed with the milliseconds since the
# check began, and kept in $work/timed.lines. Times are bash's own clock, in microseconds.
timed() {
	local began line
	echo "kept answers taken out: $(forget_answers "$work/home-speed")"
	echo "other kept folders taken out: $(forget_kept "$work/home-speed")"
	: >"$work/timed.lines"
	began=${EPOCHREALTIME//[!0-9]/}
	{
		code=0
		gg "$work/speed" check --json >"$work/timed.json" || code=$?
		echo "$code ${EPOCHREALTIME//[!0-9]/}" >"$work/timed.end"
	} 2>&1 | while IFS= read -r line; do
		case $line in
		'gragas: tool '*' took='*ms | 'gragas: plugin call: '*' took='*ms)
			echo "TRIAL at $(((${EPOCHREALTIME//[!0-9]/} - began) / 1000)) ms: $line"
			printf '%s\n' "$line" >>"$work/timed.lines"
			;;
		esac
	done
	read -r code line <"$work/timed.end"
	echo "TRIAL $1: $(((line - began) / 1000)) ms, ended $code"
	rows "$code"
}

red=0
timed "released build, cold check"
[ "$code" = 0 ] || red=1
stamped "$work/timed/gragas" "-X main.callReport=$work/call-report.json"
gragas=$work/timed/gragas
timed "timed build, cold check"
[ "$code" = 0 ] || red=1
where_time_goes "$work/timed.lines"
exit "$red"
