#!/usr/bin/env bash
# A gragas build about to be released, tried in empty projects as a user sets one up, with the rulebook this
# commit releases, built here. Speed first: a whole check of the new TypeScript project takes at most 20 s,
# and its slowest plugin call at most 3 s, both by the product's own limit; a build with the limit planted at
# 1ms has to come out red. Then a TypeScript, a Go and an ast-grep project: the good state ends 0, bad states
# end 1, and the ESLint page's steps once more. check runs no linter, so what it is held to is a new ignore
# comment with no waiver, or a tool config that turns a bound rule off; each bad line without its comment is
# judged by the tool itself. A second .golangci.yml is refused as a finding of the kind tool-config that cites
# no rule; the same line in the preset's project.yml is only recorded.
# Every end code and key is printed in one table; a step that did not run is red.
#
# usage, from the repository's root: bash .github/ci/gragas-try-empty.sh <full gragas sha>
#        or: bash .github/ci/gragas-try-empty.sh <gragas binary> <its source checkout>
# A binary is tried as it is; the source is for the two builds that time the calls and plant the limit.
# TRY_STOP_WHEN_SLOW=1 ends the run after the speed rows when one is red: the run is red either way.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard gragas-try-empty.sh
. .github/ci/gragas-project.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/try-empty.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"

step speed-check ok - "whole check of the new TypeScript project, at most 20 s"
step speed-call ok - "slowest plugin call of that check, at most 3 s"
step planted 4 "limit of time" "a build with a call limit of 1ms"
step ts-good 0 - "TypeScript, good state"
step ts-bad 1 ts.type-safety.1 "TypeScript, a new ignore comment (eslint)"
step ts-config 1 ts.compiler.1 "TypeScript, tsconfig turns a must rule off (tsc)"
step ts-tool 1 @typescript-eslint/no-explicit-any "TypeScript, bad line, eslint's own run"
step go-good 0 - "Go, good state"
step go-bad 1 go.errors.1 "Go, a new ignore comment (golangci-lint)"
step go-tool 1 "(errcheck)" "Go, bad line, golangci-lint's own run"
step go-config 1 tool-config "Go, a second .golangci.yml turns a must rule off"
step go-project any - "Go, project.yml turns errcheck off: what check says"
step grep-bad 1 ts.gates.1 "TypeScript, a new ignore comment (ast-grep)"
step grep-tool 1 ts-gates-1-process-exit "TypeScript, bad line, ast-grep's own run"
step page-alone 4 - "ESLint page, the ESLint plugin alone"
step page-all 0 - "ESLint page, every plugin of its parts"

trap 'echo "whole try: ${SECONDS}s"; table || exit 1' EXIT
if [ -x "${1:?the full sha of gragas, or a gragas binary}" ] && [ -f "$1" ]; then
	gragas=$(realpath "$1")
	source=$(realpath "${2:?the source checkout of that binary}")
else
	build_gragas "$1"
	gragas=$work/build/gragas
	source=$work/build/source
fi
rulebook_source

# stamped <out> <linker flags>: gragas of the same source, with those stamps, the commit's and the version's.
stamped() {
	local commit
	commit=$(git -C "$source" rev-parse HEAD)
	(cd "$source" && GOTOOLCHAIN="go$(cd "$root" && . .github/ci/pins.sh && pin go)" GOWORK=off GOFLAGS=-mod=readonly CGO_ENABLED=1 \
		go build -trimpath -ldflags "-X main.version=${engine:?} -X main.commit=$commit $2" -o "$1" ./cmd/gragas)
}

# A build with no version stamp calls itself older than the release asks for, and every step ends "not ready".
# A binary keeps its own version; one built here from a sha takes the lowest the release accepts.
if [ "$gragas" = "$work/build/gragas" ]; then
	engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
	echo "built from the sha and stamped $engine, the rulebook's min_engine"
	stamped "$work/stamped/gragas" ""
	gragas=$work/stamped/gragas
else
	# in the emptied environment gg runs it in; its answer goes into linker flags, so it has to be a version.
	engine=$(in_project "$work" "$work/home-version" "$gragas" version </dev/null | awk 'NR == 1 { print $2 }')
	[[ $engine =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "::error::the binary's version is not vX.Y.Z"; exit 1; }
fi
fetch_tools

# speed: the released binary's whole check is timed as it is. The product reports no call time, so a second
# build stamped with the report alone, no limit, times the calls, and judges that row only.
speed() (
	set -e
	local began ms code=0 report=$work/call-report.json plugin="" op="" ns="" said=ok
	set_up "$work/speed" ts all
	began=$(date +%s%N)
	gg "$work/speed" check >"$work/speed.out" 2>&1 || code=$?
	ms=$((($(date +%s%N) - began) / 1000000))
	[ "$ms" -le 20000 ] || said=over
	# a check that stops early is fast and says nothing: the time counts only beside the end code 0.
	[ "$code" = 0 ] || said="$said, ended $code"
	got speed-check "$said" - "$ms ms, check ended $code"
	echo "whole check: $ms ms (limit 20000), ended $code"

	stamped "$work/timed/gragas" "-X main.callReport=$report"
	gragas=$work/timed/gragas
	code=0
	gg "$work/speed" check >"$work/timed.out" 2>&1 || code=$?
	said="none reported"
	if [ -s "$report" ]; then
		read -r plugin op ns <"$report" || [ -n "$ns" ]
		ms=$((ns / 1000000)) said=ok
		[ "$ms" -le 3000 ] || said=over
		got speed-call "$said" - "$plugin $op $ms ms, check ended $code"
		echo "slowest plugin call: $plugin $op $ms ms (limit 3000)"
	else
		got speed-call "$said" - "check ended $code"
		echo "slowest plugin call: none reported (limit 3000 ms)"
	fi

	stamped "$work/planted/gragas" "-X main.callLimit=1ms"
	gragas=$work/planted/gragas
	code=0
	gg "$work/speed" check >"$work/planted.out" 2>&1 || code=$?
	local key=-
	! grep -q 'limit of time' "$work/planted.out" || key="limit of time"
	got planted "$code" "$key"
)

echo "--- speed"
set +e
speed
echo "speed ended $?"
set -e
if [ "${TRY_STOP_WHEN_SLOW:-}" = 1 ] && ! awk -F '\t' '$1 ~ /^speed-/ && $2 == "ok" { n++ } END { exit n != 2 }' "$work/got"; then
	echo "::error::the speed rows are red, so the other rows do not run: they would not end within the release's time"
	exit 1
fi

# Each block is a shell of its own, so that a red one hides none of the others.
try_ts() (
	set -e
	set_up "$work/ts" ts all
	good ts-good "$work/ts"
	bad ts-bad "$work/ts" ts.type-safety.1 src/held.ts \
		$'// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const held: any = 1;'
	bad ts-config "$work/ts" ts.compiler.1 tsconfig.json \
		'{"extends":"gragas-rules/presets/tsc/tsconfig.json","compilerOptions":{"strict":false},"include":["src"]}'
	bad grep-bad "$work/ts" ts.gates.1 gates/names.ts \
		$'// ast-grep-ignore: ts-gates-1-process-exit\nif (process.argv.length > 2) process.exit(1);'
	linted ts-tool "$work/ts" "$work/home-ts" src/held.ts 'export const held: any = 1;' \
		@typescript-eslint/no-explicit-any npx --no-install eslint src/held.ts
	linted grep-tool "$work/ts" "$work/home-ts" gates/names.ts 'if (process.argv.length > 2) process.exit(1);' \
		ts-gates-1-process-exit ast-grep scan gates/names.ts
)
try_go() (
	set -e
	set_up "$work/go" go all
	good go-good "$work/go"
	bad go-bad "$work/go" go.errors.1 internal/ledger/ledger.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path) //nolint:errcheck\n}'
	linted go-tool "$work/go" "$work/home-go" internal/ledger/ledger.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path)\n}' \
		'(errcheck)' golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml
	bad go-config "$work/go" tool-config .golangci.yml \
		"$(yq '.linters.disable += ["errcheck"]' "$work/go/.gragas/presets/golangci-lint/.golangci.yml")"
	bad go-project "$work/go" go.errors.1 .gragas/presets/golangci-lint/project.yml \
		$'linters:\n  disable:\n    - errcheck'
)
try_page() (
	set -e
	set_up "$work/page" ts eslint
	good page-alone "$work/page"
	add_plugins "$work/page" ast-grep golangci-lint markdownlint-cli2 tsc
	committed "$work/page" plugins
	good page-all "$work/page"
)

for block in try_ts try_go try_page; do
	echo "--- $block"
	set +e
	"$block"
	echo "$block ended $?"
	set -e
done
