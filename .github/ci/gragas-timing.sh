#!/usr/bin/env bash
# Where the time of one check goes in a new TypeScript project: every program the check starts, when, for how
# long and how many at once, then the same tools started by hand in the same project. A measure, not a gate.
#
# usage, from the repository's root: bash .github/ci/gragas-timing.sh <full gragas sha>
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard gragas-timing.sh
. .github/ci/gragas-project.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/timing.XXXXXX")
root=$PWD

build_gragas "${1:?the full sha of gragas}"
source=$work/build/source
rulebook_source
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
# a long call limit, so that a slow call is measured and not cut off.
(cd "$source" && GOTOOLCHAIN="go$(cd "$root" && . .github/ci/pins.sh && pin go)" GOWORK=off GOFLAGS=-mod=readonly CGO_ENABLED=1 \
	go build -trimpath -ldflags "-X main.version=$engine -X main.commit=$(git rev-parse HEAD) -X main.callLimit=4m" \
	-o "$work/stamped/gragas" ./cmd/gragas)
gragas=$work/stamped/gragas
fetch_tools
command -v strace >/dev/null || sudo apt-get install -y -q strace

now() { date +%s%N; }

# whole <folder>: the check as a user runs it, its time and end code.
whole() {
	local began code=0
	began=$(now)
	gg "$1" check >"$work/check.out" 2>&1 || code=$?
	echo "whole check: $((($(now) - began) / 1000000)) ms, ended $code"
}

# traced <folder>: the same check with every program start and process end written down.
traced() {
	local folder=$1 home code=0
	home=$work/home-$(basename "$folder")
	in_project "$folder" "$home" env GRAGAS_BASE_REF=base \
		strace -f --seccomp-bpf -ttt -s 120 -e trace=execve -o "$work/trace" "$gragas" check </dev/null >"$work/traced.out" 2>&1 || code=$?
	echo "traced check ended $code"
	cat "$work/traced.out"
	# one row per program started: its pid, start and end. A pid that starts another program ends the first.
	awk '
		function close_of(p, t) { if (p in began) { printf "%.6f\t%.6f\t%s\t%s\n", began[p], t, p, what[p]; delete began[p] } }
		/ execve\(/ {
			if ($0 ~ /= -1 /) next
			line = $0
			sub(/^[0-9]+ +[0-9.]+ execve\("[^"]*", \[/, "", line)
			sub(/\], (0x[0-9a-f]+|\[).*$/, "", line)
			gsub(/", "/, " ", line); gsub(/^"|"$/, "", line)
			if ($0 ~ /<unfinished/) { pend[$1] = line; at[$1] = $2; next }
			close_of($1, $2); began[$1] = $2; what[$1] = line; next
		}
		/<\.\.\. execve resumed/ {
			if ($0 !~ /= -1 / && ($1 in pend)) { close_of($1, $2); began[$1] = at[$1]; what[$1] = pend[$1] }
			delete pend[$1]; next
		}
		/\+\+\+ (exited|killed)/ { close_of($1, $2) }
	' "$work/trace" | sort -n >"$work/rows"
	echo "--- every program, in the order started: ms after the check began, ms it ran, others running then, argv"
	awk -F '\t' '
		NR == 1 { zero = $1 }
		{
			n = 0
			for (i = 2; i < NR; i++) if (e[i] > $1) n++
			e[NR] = $2
			printf "%8.0f %8.0f %3d  %s\n", ($1 - zero) * 1000, ($2 - $1) * 1000, n, substr($4, 1, 400)
		}' "$work/rows"
	echo "--- the check, its programs together, and what is left over (row 1 is gragas itself)"
	awk -F '\t' '
		NR == 1 { whole = $2 - $1; next }
		{ if ($1 > to) { busy += to - from; from = $1; to = $2 } else if ($2 > to) to = $2; sum += $2 - $1 }
		END { busy += to - from
			printf "check %.0f ms; a program was running %.0f ms; the programs added up %.0f ms; no program %.0f ms\n",
				whole * 1000, busy * 1000, sum * 1000, (whole - busy) * 1000 }' "$work/rows"
	echo "--- starts and ms by program and first word"
	awk -F '\t' 'NR > 1 {
			n = split($4, a, " "); k = ""
			for (i = 1; i <= n && i <= 4; i++) { w = a[i]; sub(/.*\//, "", w); k = k " " w }
			c[k]++; s[k] += $2 - $1
		}
		END { for (k in c) printf "%4d %8.0f %s\n", c[k], s[k] * 1000, k }' "$work/rows" | sort -k2 -rn
}

# by_hand <folder> <command>...: five starts in the project, each timed.
by_hand() {
	local folder=$1 began code said="" i
	shift
	for i in 1 2 3 4 5; do
		code=0
		began=$(now)
		in_project "$folder" "$work/home-hand" "$@" >/dev/null 2>&1 || code=$?
		said="$said $((($(now) - began) / 1000000))"
	done
	echo "by hand: $* ->$said ms, ended $code"
}

for which in eslint all; do
	echo "=== a new TypeScript project, plugins: $which"
	set_up "$work/ts-$which" ts "$which"
	whole "$work/ts-$which"
	whole "$work/ts-$which"
	traced "$work/ts-$which"
done

p=$work/ts-all
by_hand "$p" node -e 0
by_hand "$p" git ls-files -s
by_hand "$p" npx --no-install eslint --version
by_hand "$p" node node_modules/eslint/bin/eslint.js --version
by_hand "$p" node node_modules/eslint/bin/eslint.js --print-config src/answer.ts
by_hand "$p" "$work/bin/npm/bin/eslint" --version
by_hand "$p" "$work/bin/npm/bin/tsc" --version
by_hand "$p" "$work/bin/npm/bin/tsc" --showConfig
by_hand "$p" "$work/bin/ast-grep" --version
by_hand "$p" "$work/bin/npm/bin/markdownlint-cli2" --help
by_hand "$p" "$work/bin/golangci-lint" version
