#!/usr/bin/env bash
# One trial of the timed check with two gragas builds, never landed. The new TypeScript project of
# gragas-try-empty.sh is set up once, by the same functions, with the build from before. It is then checked with
# nothing kept by the two released builds in the order before, after, after, before, and what the four say as JSON
# is compared by field: the two from before are the control, and a field in which they differ is named and left out.
# Then one such check by each of the two builds stamped main.callReport: each line of a tool's run and of a plugin
# call as it comes, after the time since the check began, the sums, and the longest plugin call.
# Red only where a check ends other than 0 or an output differs. A time turns nothing red. Each check prints its time
# and end code; one that does not end 0 also prints its not_checked rows that name a cause, its not-judged findings
# and, where gragas refused it as a whole, how it ended and gragas's sentence of why. The machine's processors are
# printed. Of what differs, the field names alone are printed. Nothing else of what a check says is printed.
#
# usage, from the repository's root: bash .github/ci/speed-trial.sh <full gragas sha before> <full gragas sha after>
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard speed-trial.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/speed-trial.XXXXXX")
root=$PWD
: "${1:?the full sha of gragas before}" "${2:?the full sha of gragas after}"
build_gragas "$1"
mv "$work/build" "$work/build-before"
rm -rf "${work:?}/pin"
build_gragas "$2"
mv "$work/build" "$work/build-after"
source=$work/build-before/source
rulebook_source
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
# built <before or after> <released or timed> [<linker flags>]: stamps that build and makes it the one under test.
built() {
	source=$work/build-$1/source
	gragas=$work/$2-$1/gragas
	[ -x "$gragas" ] || stamped "$gragas" "${3:-}"
}
built after released
built before released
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

# longest <before or after>: the longest single plugin call of the lines of the last timed check.
longest() {
	sed -n -E 's/^gragas: plugin call: ([^ ]+) ([^ ]+) .* took=([0-9.]+)ms$/\3 \1 \2/p' "$work/timed.lines" |
		sort -rn | awk -v of="$1" 'NR == 1 { printf "TRIAL longest plugin call, %s: tool %s, operation %s, %s ms\n", of, $2, $3, $1 }
			END { if (!NR) print "TRIAL longest plugin call, " of ": none reported" }'
}

red=0
n=0
for of in before after after before; do
	n=$((n + 1))
	built "$of" released
	timed "released build $of, cold check $n"
	[ "$code" = 0 ] || red=1
	cp "$work/timed.json" "$work/said-$n-$of.json"
done

python3 -I - "$work/said-1-before.json" "$work/said-4-before.json" "$work/said-2-after.json" "$work/said-3-after.json" <<'PY' || red=1
import json
import sys


def leaves(value, at, out):
    if isinstance(value, dict) and value:
        for key, inner in value.items():
            leaves(inner, at + "." + key, out)
    elif isinstance(value, list) and value:
        for i, inner in enumerate(value):
            leaves(inner, f"{at}[{i}]", out)
    else:
        out[at] = json.dumps(value)
    return out


def differ(a, b):
    return sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))


try:
    said = []
    for path in sys.argv[1:]:
        with open(path, encoding="utf-8") as f:
            said.append(leaves(json.load(f), "", {}))
except ValueError:
    print("TRIAL output: a check printed no JSON, so nothing is compared")
    sys.exit(1)
one, two, *after = said
loose = differ(one, two)
for field in loose:
    print("TRIAL output: the two from before differ, left out on both sides:", field)
red = 0
for n, other in zip((2, 3), after):
    fields = [k for k in differ(one, other) if k not in loose]
    for field in fields:
        print(f"TRIAL output: check {n}, after, differs from before:", field)
    if fields:
        red = 1
    else:
        print(f"TRIAL output: check {n}, after, equals before in {len(one.keys() - set(loose))} fields")
sys.exit(red)
PY

for of in before after; do
	built "$of" timed "-X main.callReport=$work/call-report.json"
	timed "timed build $of, cold check"
	[ "$code" = 0 ] || red=1
	where_time_goes "$work/timed.lines"
	longest "$of"
done
exit "$red"
