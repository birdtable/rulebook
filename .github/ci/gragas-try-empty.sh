#!/usr/bin/env bash
# A gragas build about to be released, tried in empty projects as a user sets one up, with the rulebook this
# commit releases, built here. Speed first: a whole check of the new TypeScript project takes at most 60 s.
# Its slowest plugin call is printed and not judged: its number is set from a later run. A build with a time limit
# of 1ms has to come out red. Both of those builds start with no kept answer, or they would ask no plugin. Then a
# TypeScript, a Go and an ast-grep project: the good state ends 0, bad states end 1, and the ESLint page's steps once
# more, then with a folder ignored in four ways and on a React project.
# check runs no linter, so what it is held to is a new ignore comment with no waiver, or a tool config that turns a
# bound rule off; each bad line without its comment is judged by the tool itself. A second .golangci.yml is refused
# as a finding of the kind tool-config that cites no rule; the same line in the preset's project.yml ends 1 naming go.errors.1.
# That line with no record of weaker lines ends 1, and 0 once gragas upgrade has written it into the record. A Go
# project whose workflow is the one init prints ends 0 at check --ci. A gragas that can't do one of these two says
# so in its row, which is then not tried, and the table ends 1.
# A must rule whose own check could not run ends 4, with the reason as the key: a TypeScript project whose packages
# are not installed, and a Go project that also follows the parts gates and supply, with no check_folders named, and
# with a file past the size check reads beside a list of names. Beside the last two stands the state without the reason.
# Every end code and key is printed in one table; a step that did not run is red.
# Each project is set up as the samples are, by the functions of samples-lib.sh. A row that is to end 4 for its own
# cause is red where check says that a program is not there.
#
# usage, from the repository's root: bash .github/ci/gragas-try-empty.sh <full gragas sha>
#        or: bash .github/ci/gragas-try-empty.sh <gragas binary> <its source checkout>
# A binary is tried as it is; the source is for the two builds that time the calls and plant the limit.
# TRY_STOP_WHEN_SLOW=1 ends the run after the speed rows when speed-check is red: the run is red either way.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard gragas-try-empty.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/try-empty.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"

step speed-check ok - "whole check of the new TypeScript project, at most 60 s"
step speed-call any printed "slowest plugin call of that check, printed and not judged"
step planted 4 "limit of time" "a build with a time limit of 1ms"
step ts-good 0 - "TypeScript, good state"
step ts-bad 1 ts.type-safety.1 "TypeScript, a new ignore comment (eslint)"
step ts-config 1 ts.compiler.1 "TypeScript, tsconfig turns a must rule off (tsc)"
step ts-tool 1 @typescript-eslint/no-explicit-any "TypeScript, bad line, eslint's own run"
step ts-packages 4 "install the project's packages; not judged" "TypeScript, good state with its packages not installed, as in a CI job that runs check before its install step: the row names the step and the must rules"
step go-good 0 - "Go, good state"
step go-record "1 then 0" errcheck "Go, a weaker line of a must rule with no record, then upgrade (no should rule has a golangci-lint line, so that case is not tried)"
step go-steps 0 - "Go, the workflow as init's screen prints it, check --ci"
step go-bad 1 go.errors.1 "Go, a new ignore comment (golangci-lint)"
step go-tool 1 "(errcheck)" "Go, bad line, golangci-lint's own run"
step go-config 1 tool-config "Go, a second .golangci.yml turns a must rule off"
step go-project 1 go.errors.1 "Go, project.yml turns a must rule off"
step folders-open 4 "not judged: gates.shared.8" "Go with the parts gates and supply, no check_folders named: the row names the must rule"
step folders-named any asked "that project with check_folders named: no row says that no script was asked for a caller"
step file-no-list any listed "that project with a tracked file past 8 MiB and no list of names: the file is only listed"
step file-list 4 "not judged: supply.secrets.4" "that project and file with a list of names: the row names the must rule"
step grep-bad 1 ts.gates.1 "TypeScript, a new ignore comment (ast-grep)"
step grep-tool 1 ts-gates-1-process-exit "TypeScript, bad line, ast-grep's own run"
step page 0 - "ESLint page, every plugin of its parts"
step page-made 0 - "ESLint page, a folder of the project's own ignored by ESLint and by git"
step page-src 1 src "ESLint page, src ignored by ESLint with a tracked source file in it"
step page-docs 0 - "ESLint page, docs ignored by ESLint with Markdown alone in it"
step page-pattern any judged "ESLint page, {src,lib}/** ignored: what check says of ESLint"
step page-react 0 - "ESLint page as written, a web-app of parts ts and react, a test file with && in its JSX, the places views and routes named as init says"
step page-react-bad 1 react.lint.3 "that React project, one a11y rule turned off (eslint)"
step page-react-tool 0 test-file-linted "ESLint's own run over that React project"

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
# dependency-cruiser's rules are bound in every TypeScript project here; add_plugins installs it by its plugin's line.
locked="$locked dependency-cruiser"
more_programs

# absent: the tools of the last answer whose program is not there, "" for none.
absent() {
	jq -r '[.not_checked[] | select(.msg | contains("is not ready on this machine")) | .tool // "?"] | join(" ")' "$work/check.json"
}

# where_time_goes <output of a timed build's check>: the time of each tool's finds and runs and of each plugin's calls.
where_time_goes() {
	echo "time by tool of the timed check, as ms, count, what; calls overlap, so the sum can pass the check's time:"
	sed -n -E -e 's/^gragas: tool (.*) took=([0-9.]+)ms$/\1 \2/p' \
		-e 's/^gragas: plugin call: ([^ ]+) ([^ ]+) .* took=([0-9.]+)ms$/plugin \1 \2 \3/p' "$1" |
		sed -E 's/ (round|step|steps)=[0-9]+//g' |
		awk '{ took = $NF; $NF = ""; sum[$0] += took; n[$0]++ } END { for (k in sum) printf "%9.0f %4d  %s\n", sum[k], n[k], k }' |
		sort -rn
}

# unchecked_rows <end code>: what the timed check, its JSON in speed.out, says it did not check and why, so that a red
# speed-check row names its cause. The log is public, so nothing else of the answer is printed: each not_checked row
# with a cause; where the end isn't 0, the not-judged findings too; and for a check gragas refuses as a whole, how it
# ended and gragas's sentence of why.
unchecked_rows() {
	local rows
	rows=$(jq -c --argjson code "$1" '(.not_checked[]? | select(.cause != null)),
		(select($code != 0) | .findings[]? | select(.kind == "not-judged")),
		(select(.error != null) | {ended, msg: .error.msg})' "$work/speed.out" 2>/dev/null) || rows=""
	if [ -n "$rows" ]; then
		printf '%s\n' "$rows" | sed 's/^/timed check row: /'
	else
		echo "timed check: no such row; lines on stderr: $(wc -l <"$work/speed.err")"
	fi
}

# speed: the released binary's whole check is timed as it is. The product reports no call time, so a second
# build stamped with the report alone, no limit, times the calls for that row, which only records.
speed() (
	set -e
	local began ms code=0 report=$work/call-report.json plugin="" op="" ns="" said=ok
	set_up "$work/speed" ts all
	# setting the project up ran check twice: the timed check asks every plugin and reads every config again.
	echo "kept answers taken out: $(forget_answers "$work/home-speed")"
	echo "other kept folders taken out: $(forget_kept "$work/home-speed")"
	code=0
	began=$(date +%s%N)
	gg "$work/speed" check --json >"$work/speed.out" 2>"$work/speed.err" || code=$?
	ms=$((($(date +%s%N) - began) / 1000000))
	[ "$ms" -le 60000 ] || said=over
	# a check that stops early is fast and says nothing: the time counts only beside the end code 0.
	[ "$code" = 0 ] || said="$said, ended $code"
	got speed-check "$said" - "$ms ms, check ended $code"
	echo "whole check: $ms ms (limit 60000), ended $code"
	unchecked_rows "$code"

	echo "kept answers taken out: $(forget_answers "$work/home-speed")"
	echo "other kept folders taken out: $(forget_kept "$work/home-speed")"
	stamped "$work/timed/gragas" "-X main.callReport=$report"
	gragas=$work/timed/gragas
	code=0
	began=$(date +%s%N)
	gg "$work/speed" check >"$work/timed.out" 2>&1 || code=$?
	echo "timed check: $((($(date +%s%N) - began) / 1000000)) ms, ended $code"
	where_time_goes "$work/timed.out"
	said="none reported"
	if [ -s "$report" ]; then
		read -r plugin op ns <"$report" || [ -n "$ns" ]
		ms=$((ns / 1000000)) said=printed
		got speed-call "$said" printed "$plugin $op $ms ms, check ended $code"
		echo "slowest plugin call: $plugin $op $ms ms (not judged)"
	else
		got speed-call "$said" - "check ended $code"
		echo "slowest plugin call: none reported (not judged)"
	fi

	echo "kept answers taken out: $(forget_answers "$work/home-speed")"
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
if [ "${TRY_STOP_WHEN_SLOW:-}" = 1 ] && ! awk -F '\t' '$1 == "speed-check" && $2 == "ok" { n++ } END { exit n != 1 }' "$work/got"; then
	echo "::error::the speed-check row is red, so the other rows do not run: they would not end within the release's time"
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
		'{"extends":"./.gragas/presets/tsc/tsconfig.json","compilerOptions":{"strict":false},"include":["src"]}'
	bad grep-bad "$work/ts" ts.gates.1 gates/names.ts \
		$'// ast-grep-ignore: ts-gates-1-process-exit\nif (process.argv.length > 2) process.exit(1);'
	linted ts-tool "$work/ts" "$work/home-ts" src/held.ts 'export const held: any = 1;' \
		@typescript-eslint/no-explicit-any npx --no-install eslint src/held.ts
	linted grep-tool "$work/ts" "$work/home-ts" gates/names.ts 'if (process.argv.length > 2) process.exit(1);' \
		ts-gates-1-process-exit ast-grep scan gates/names.ts
	row ts-packages ts_packages
)
# The packages are put aside and back, so that the project is as it was. eslint is the tool that is not checked here,
# so the words of red are only noted.
ts_packages() {
	local code red took
	ends_unjudged || { got ts-packages "not tried" - "this gragas gives no cause for a check that could not run"; return 0; }
	mv "$work/ts/node_modules" "$work/ts-packages"
	judged "$work/ts"
	mv "$work/ts-packages" "$work/ts/node_modules"
	left
	[ -z "$(absent)" ] || code="$code, no program of $(absent)"
	got ts-packages "$code" "$(ended_by eslint installed-build "install the project's packages; not judged")" "$red"
}

# A project an older gragas set up has no record of weaker lines, so the record is taken out.
go_record() {
	local folder=$work/go-plain code red took before key=-
	records_weaker || { got go-record "not tried" - "this gragas keeps no record of weaker lines"; return 0; }
	rm "$folder/.gragas/baseline.jsonl"
	printf 'linters:\n  disable:\n    - errcheck\n' >"$folder/.gragas/presets/golangci-lint/project.yml"
	committed "$folder" go-record
	git -C "$folder" branch -f base
	judged "$folder"
	before=$code${red:+, not judged}
	gg "$folder" upgrade --apply || echo "upgrade ended $?"
	committed "$folder" recorded
	judged "$folder"
	! grep -q -F errcheck "$folder/.gragas/baseline.jsonl" || key=errcheck
	got go-record "$before then $code${red:+, not judged}" "$key" "$red"
}

# init prints a whole workflow only where the project has a workflow already, so this one has one of its own.
go_steps() {
	# shellcheck disable=SC2034 # judged reads ci.
	local folder=$work/go-steps ci=--ci
	checks_ci || { got go-steps "not tried" - "this gragas has no check --ci and prints no whole workflow"; return 0; }
	mkdir -p "$folder/.github/workflows"
	printf 'on:\n  pull_request:\npermissions:\n  contents: read\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: go build ./...\n' \
		>"$folder/.github/workflows/build.yml"
	set_up "$folder" go all
	rm "$folder/.github/workflows/ci.yml"
	local yml=$folder/.github/workflows/gragas.yml how="init's whole workflow"
	screen_workflow "$work/init.screen" >"$yml"
	if [ ! -s "$yml" ]; then
		table_workflow "$work/init.screen" >"$yml"
		how="init printed no whole workflow for a table's digest: written from its ci lines"
	fi
	[ -s "$yml" ] || { got go-steps "no workflow" - "init printed no whole workflow"; return 0; }
	committed "$folder" good
	git -C "$folder" branch -f base
	case $how in
	*"its ci lines"*)
		judged "$folder"
		# the steps check still names, as its screen's last line says it will.
		steps_wanted >"$work/steps-wanted"
		if [ -s "$work/steps-wanted" ]; then
			table_workflow "$work/init.screen" "$work/steps-wanted" >"$yml"
			how="$how and the steps check names ($(paste -s -d ';' "$work/steps-wanted"))"
			committed "$folder" steps
			git -C "$folder" branch -f base
		fi
		;;
	esac
	cat "$yml"
	good go-steps "$folder" "" "$how"
}

try_go() (
	set -e
	local made
	# not $work/go: more_programs puts the Go toolchain there.
	set_up "$work/go-plain" go all
	good go-good "$work/go-plain"
	made=$(git -C "$work/go-plain" rev-parse base)
	row go-record go_record
	git -C "$work/go-plain" reset -q --hard "$made"
	git -C "$work/go-plain" clean -q -f -d
	git -C "$work/go-plain" branch -f base
	row go-steps go_steps
	bad go-bad "$work/go-plain" go.errors.1 internal/ledger/ledger.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path) //nolint:errcheck\n}'
	linted go-tool "$work/go-plain" "$work/home-go-plain" internal/ledger/ledger.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path)\n}' \
		'(errcheck)' golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml
	bad go-config "$work/go-plain" tool-config .golangci.yml \
		"$(yq '.linters.disable += ["errcheck"]' "$work/go-plain/.gragas/presets/golangci-lint/.golangci.yml")"
	bad go-project "$work/go-plain" go.errors.1 .gragas/presets/golangci-lint/project.yml \
		$'linters:\n  disable:\n    - errcheck'
)

# can_try <step>: whether the row can be tried: the gragas under test ends such a check not ready, and the
# project stands.
can_try() {
	ends_unjudged || { got "$1" "not tried" - "this gragas gives no cause for a check that could not run"; return 1; }
	[ "$1" = folders-open ] || [ -f "$work/gates-ready" ] || { got "$1" "not set up" - "the project of gates and supply was not set up"; return 1; }
}

folders_open() {
	local code red took
	can_try folders-open || return 0
	set_up "$work/gates" gates all
	: >"$work/gates-ready"
	judged "$work/gates"
	left
	[ -z "$(absent)" ] || code="$code, no program of $(absent)"
	got folders-open "$code" "$(ended_by "gragas uncalled-scripts" check-folders "not judged: gates.shared.8")" "$red"
}

# The project may have findings of its other rules, so the end code is printed and the row alone is judged.
folders_named() {
	local code red took key
	can_try folders-named || return 0
	echo '{"check_folders":["scripts"],"checks":[],"format":1}' >"$work/gates/.gragas/checks.json"
	mkdir -p "$work/gates/scripts"
	echo 'go build ./...' >"$work/gates/scripts/build.sh"
	committed "$work/gates" folders-named
	git -C "$work/gates" branch -f base
	judged "$work/gates"
	key=$(jq -r 'if any(.not_checked[]; .cause == "check-folders") then "-" else "asked" end' "$work/check.json" 2>/dev/null) || key=-
	got folders-named "$code" "${key:--}" "$red"
}

file_no_list() {
	local code red took key
	can_try file-no-list || return 0
	head -c 8388609 /dev/zero | tr '\0' a >"$work/gates/notes.txt"
	committed "$work/gates" file
	judged "$work/gates"
	key=$(jq -r 'first(.not_checked[] | select((.tool // "") == "" and (.msg | contains("notes.txt is larger than 8 MiB"))) | "listed") // "-"' "$work/check.json" 2>/dev/null) || key=-
	got file-no-list "$code" "${key:--}" "$red"
}

# The list holds one made-up word, which no file of the project holds.
file_list() {
	# shellcheck disable=SC2034 # gg reads names_file.
	local code red took names_file=$work/made-up-names
	can_try file-list || return 0
	[ -f "$work/gates/notes.txt" ] || { echo "the file past 8 MiB was not written"; return 1; }
	(umask 077 && echo quillfeather >"$names_file")
	judged "$work/gates"
	left
	[ -z "$(absent)" ] || code="$code, no program of $(absent)"
	got file-list "$code" "$(ended_by "gragas names" file "not judged: supply.secrets.4")" "$red"
}

try_unjudged() (
	set -e
	row folders-open folders_open
	row folders-named folders_named
	row file-no-list file_no_list
	row file-list file_list
)

# row <step> <function>: one row in a shell of its own, so that a red one hides none after it. One that stops
# before its answer is red, with the last line it printed.
row() {
	local status
	set +e
	(
		set -e
		"$2"
	) >"$work/row.out" 2>&1
	status=$?
	set -e
	echo "--- $1"
	cat "$work/row.out"
	awk -F '\t' -v step="$1" '$1 == step { found = 1 } END { exit !found }' "$work/got" ||
		got "$1" "stopped" - "ended $status: $(tail -n 1 "$work/row.out" | tr '\t|' '  ' | cut -c 1-200)"
}

# timed <step> <folder>: a good state, judged, with the time of its check beside the end code and no limit on it.
timed() {
	local code red took said
	judged "$2"
	said="$took ms, check ended $code; a check after others of this project, not a cold one"
	if [ -n "$red" ]; then code="$code, not judged" said="$said; $red"; fi
	got "$1" "$code" - "$said"
}

# put_back: the page project at base again. git leaves a folder it ignores, so that one goes by its name.
put_back() {
	[ -f "$work/page-ready" ] || { echo "the page project was not set up"; return 1; }
	git -C "$work/page" reset -q --hard base
	rm -rf "${work:?}/page/handmade"
}

# ignoring <glob>: the page's own config with that glob ignored too.
ignoring() {
	sed -i "s|{ ignores: \[|{ ignores: [\"$1\", |" "$work/page/eslint.config.js"
	grep -q -F -- "{ ignores: [\"$1\", " "$work/page/eslint.config.js" ||
		{ echo "the page's config has no ignores list to add $1 to"; return 1; }
}

page_as_is() {
	set_up "$work/page" ts eslint
	add_plugins "$work/page" ast-grep dependency-cruiser golangci-lint jscpd knip markdownlint-cli2 syncpack tsc
	committed "$work/page" plugins
	git -C "$work/page" branch -f base
	wire "$work/page"
	: >"$work/page-ready"
	timed page "$work/page"
}

page_made() {
	put_back
	ignoring 'handmade/**'
	echo 'handmade/' >>"$work/page/.gitignore"
	mkdir -p "$work/page/handmade"
	echo 'export const made = 1;' >"$work/page/handmade/made.ts"
	committed "$work/page" page-made
	timed page-made "$work/page"
}

# The key is src only where a finding that fails holds the exception's glob for that folder.
page_src() {
	local code red took key
	put_back
	ignoring 'src/**'
	committed "$work/page" page-src
	judged "$work/page"
	jq -c '.findings[]?' "$work/check.json" 2>/dev/null || true
	key=$(jq -r 'first(.findings[] | select(.fails == true and .kind == "tool-config" and (tostring | contains("**/src/**") or contains("src/answer.ts"))) | "src") // "-"' "$work/check.json" 2>/dev/null) || key=-
	if [ -n "$red" ]; then code="$code, not judged"; fi
	got page-src "$code" "$key" "$red"
}

page_docs() {
	put_back
	ignoring 'docs/**'
	mkdir -p "$work/page/docs"
	echo '# Notes' >"$work/page/docs/notes.md"
	committed "$work/page" page-docs
	good page-docs "$work/page"
}

# Any end code passes; the key is judged only where every locked plugin was checked.
page_pattern() {
	local code red took said key=judged
	put_back
	ignoring '{src,lib}/**'
	committed "$work/page" page-pattern
	judged "$work/page"
	said=$(jq -r '[(.findings[]?, .not_checked[]?) | select(.tool == "eslint" or ((.msg // "") | test("eslint"; "i"))) | tostring] | join("; ")' "$work/check.json")
	echo "of eslint: ${said:-nothing}"
	said=$(tr '\t\n|' '   ' <<<"${said:-check says nothing of eslint}" | cut -c 1-300)
	if [ -n "$red" ]; then key=- said="$red"; fi
	got page-pattern "$code" "$key" "$said"
}

# A project of its own, so it is approved anew. The config is the page's, word for word.
page_react() {
	set_up "$work/react" react eslint
	add_plugins "$work/react" ast-grep dependency-cruiser golangci-lint jscpd knip markdownlint-cli2 syncpack tsc
	printf '%s\n' 'import type { ReactElement } from "react";' '' \
		'export function View({ count }: { count: number }): ReactElement {' '  return <output>{count}</output>;' '}' \
		>"$work/react/src/view.tsx"
	# check ends not ready where a named place takes in no file.
	mkdir "$work/react/src/views" "$work/react/src/routes"
	printf "export const size = 1;\n" | tee "$work/react/src/views/size.ts" >"$work/react/src/routes/size.ts"
	printf '%s\n' 'import type { ReactElement } from "react";' '' 'import { View } from "./view.js";' '' \
		'export function Shown({ count }: { count: number }): ReactElement {' \
		'  return <section>{count > 0 && <View count={count} />}</section>;' '}' >"$work/react/src/view.test.tsx"
	committed "$work/react" good
	git -C "$work/react" branch -f base
	wire "$work/react"
	: >"$work/react-ready"
	good page-react "$work/react"
}

# check lists no rule it held, so react.lint.3 is shown to be held by turning one of its entries off after the
# rulebook's lines. bad puts the good state back.
page_react_bad() {
	local config
	[ -f "$work/react-ready" ] || { echo "the React project was not set up"; return 1; }
	config=$(awk '$0 == "];" { print "  { rules: { \"jsx-a11y-x/no-noninteractive-element-interactions\": \"off\" } }," } { print }' "$work/react/eslint.config.js")
	grep -q -F '"jsx-a11y-x/no-noninteractive-element-interactions": "off"' <<<"$config" ||
		{ echo "the React project's config has no closing line to add a rule before"; return 1; }
	bad page-react-bad "$work/react" react.lint.3 eslint.config.js "$config"
}

# A run that left the test file out would not have tried it, so the key says the file was linted.
page_react_tool() {
	local code=0 key=-
	[ -f "$work/react-ready" ] || { echo "the React project was not set up"; return 1; }
	in_project "$work/react" "$work/home-react" npx --no-install eslint --format json src >"$work/lint.out" 2>&1 || code=$?
	cat "$work/lint.out"
	! grep -q -E '"filePath":"[^"]*/src/view\.test\.tsx"' "$work/lint.out" || key=test-file-linted
	got page-react-tool "$code" "$key"
}

try_page() (
	set -e
	row page page_as_is
	row page-made page_made
	row page-src page_src
	row page-docs page_docs
	row page-pattern page_pattern
	row page-react page_react
	row page-react-bad page_react_bad
	row page-react-tool page_react_tool
)

# base_ref_rows are no rows of the table, since they say "not run" until they are switched on: a red one ends the
# try red by its own end code.
base_ref=0
for block in try_ts try_go try_unjudged base_ref_rows try_page; do
	echo "--- $block"
	set +e
	"$block"
	ended=$?
	echo "$block ended $ended"
	set -e
	[ "$block" != base_ref_rows ] || base_ref=$ended
done
[ "$base_ref" = 0 ] || exit 1
