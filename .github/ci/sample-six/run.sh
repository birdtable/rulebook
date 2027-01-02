#!/usr/bin/env bash
# One sample for the rules this branch edits. Run from the repository's root on a hosted runner, after the command files'
# "add" and "promote" steps, with this folder copied to .github/ci/sample-six. It sets up three of the book's own
# sample projects and lays this folder's files over them. Every step is declared first and the table prints them
# all, so that one run shows all faults.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard sample-six
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
here=$PWD/.github/ci/sample-six
work=$(mktemp -d "${RUNNER_TEMP:?}/sample-six.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
. .github/ci/pins.sh
pinned_node "$work"

names_rule=$(jq -r 'select(.statement | startswith("Give no two TypeScript files")) | .id' rulebook/base/gates/rules/tracked.jsonl)

step lint-built 0 - "lint: the built file holds the tag, both caps at 0 and uniq-by-line false"
step lint-tagged 0 1 "lint: a fault behind //go:build server is reported"
step lint-untagged 0 0 "lint: without the tag in project.yml it is not"
step lint-same 0 4 "lint: four equal findings are all printed"
step lint-line 0 2 "lint: two findings on one line are both printed"
step lint-test 0 1 "lint: a fault in a test file is reported"
step lint-cap 1 max-same-issues "lint: max-same-issues 3 in project.yml ends check red, and says so"
step put-named 0 1 "put: a put with no attribute_not_exists in the named place fails"
step put-clean 0 0 "put: the guarded put and the put outside the place do not"
step folder-line 0 - "folder: src/__test__ is clean under the project's change line"
step folder-domain 1 check-file/folder-naming-convention "folder: a PascalCase domain folder is still refused"
step dom-exempt 0 0 "dom: the skip line holds at error, manifest and lock"
step dom-else 0 2 "dom: the same two files elsewhere fail"
step names-declared 1 "$names_rule" "names: the mark declared, twins end red"
step names-undeclared 0 - "names: the mark not declared, twins end green"

trap 'table || exit 1' EXIT
samples_setup
every_place=1
more_programs

# lines <sample> <jq filter>: the pin gets those of pin-lines.json, and the preset is built again.
lines() {
	jq -cS --slurpfile add "$here/pin-lines.json" '$add[0] as $a | '"$2" "$work/$1/.gragas/pin.json" >"$work/$1.pin"
	cp "$work/$1.pin" "$work/$1/.gragas/pin.json"
	gg "$work/$1" preset --apply
	committed "$work/$1" pin-lines
	git -C "$work/$1" branch -f base
}

# golint <sample> <file>: how many errcheck findings golangci-lint prints for that file, or - where it gave none at all.
golint() {
	local code=0
	in_project "$work/$1" "$work/home-$1" golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml \
		./internal/lint/... >"$work/lint.out" 2>&1 || code=$?
	cat "$work/lint.out" >&2
	# 0 is clean and 1 is findings; any other code is a run that judged nothing.
	if [ "$code" -le 1 ]; then grep -c -E "lint/$2:.*\(errcheck\)" "$work/lint.out" || true; else echo -; fi
}

lint() (
	set -e
	sample go-cli go code,tests,go,cli,gates,supply cli
	local own=$work/go-cli/.gragas/presets/golangci-lint/project.yml built=$work/go-cli/.gragas/presets/golangci-lint/.golangci.yml ok=0
	mkdir -p "$work/go-cli/internal/lint"
	cp "$here"/go-lint/*.go "$work/go-cli/internal/lint/"
	cp "$here/go-lint.project.yml" "$own"
	gg "$work/go-cli" preset --apply
	cat "$built"
	for want in 'server' 'max-issues-per-linter: 0' 'max-same-issues: 0' 'uniq-by-line: false'; do
		grep -q -F -- "$want" "$built" || { echo "built file lacks: $want"; ok=1; }
	done
	got lint-built "$ok" -
	got lint-tagged 0 "$(golint go-cli 'server\.go')"
	got lint-same 0 "$(golint go-cli 'main\.go')"
	got lint-line 0 "$(golint go-cli 'line\.go')"
	got lint-test 0 "$(golint go-cli 'main_test\.go')"
	rm "$own"
	gg "$work/go-cli" preset --apply
	got lint-untagged 0 "$(golint go-cli 'server\.go')"
	cat "$here/go-lint.project.yml" "$here/go-lint.cap.yml" >"$own"
	gg "$work/go-cli" preset --apply
	committed "$work/go-cli" cap
	judged "$work/go-cli" eslint
	local key=-
	! grep -q max-same-issues "$work/check.json" "$work/check.err" || key=max-same-issues
	got lint-cap "$code" "$key"
)

# scanned <sample> <entry regex> <file regex>: how many matches ast-grep prints, or - where it did not answer.
scanned() {
	in_project "$work/$1" "$work/home-$1" node_modules/.bin/ast-grep scan --no-ignore hidden --json >"$work/scan.json" 2>"$work/scan.err" || true
	cat "$work/scan.err" >&2
	jq -r --arg e "$2" --arg f "$3" '[.[] | select(.severity == "error" and (.ruleId | test($e)) and (.file | test($f)))] | length' "$work/scan.json" 2>/dev/null || echo -
}

put() (
	set -e
	sample ts-server ts code,tests,ts,service,gates,supply,dynamodb service
	lines ts-server '.rulebooks[0].places += $a.places'
	mkdir -p "$work/ts-server/src/sign-ins" "$work/ts-server/src/profile"
	cp "$here/web/src/sign-ins/append.ts" "$work/ts-server/src/sign-ins/"
	cp "$here/web/src/profile/save.ts" "$work/ts-server/src/profile/"
	got put-clean 0 "$(scanned ts-server '^dynamodb-writes-4-append-put' '.')"
	sed '/ConditionExpression/d' "$here/web/src/sign-ins/append.ts" >"$work/ts-server/src/sign-ins/append.ts"
	got put-named 0 "$(scanned ts-server '^dynamodb-writes-4-append-put' 'sign-ins/')"
)

# The three web cases share one sample project and nothing else: each is a shell of its own, starts from the
# project as set up, and adds its own pin line.
web_sample() (
	set -e
	sample react-web ts code,tests,ts,web,react,gates,supply web-app
	git -C "$work/react-web" tag clean
)

fresh() {
	git -C "$work/react-web" reset -q --hard clean
	git -C "$work/react-web" clean -q -fd
	git -C "$work/react-web" branch -f base
}

folder() (
	set -e
	fresh
	lines react-web '.change += $a.change'
	local file
	for file in src/__test__/held.ts:folder-line src/domains/PriceList/index.ts:folder-domain; do
		linted "${file#*:}" "$work/react-web" "$work/home-react-web" "${file%:*}" 'export const held = 1;' \
			check-file/folder-naming-convention npx --no-install eslint "${file%:*}"
	done
)

dom() (
	set -e
	fresh
	lines react-web '.skip += $a.skip'
	mkdir -p "$work/react-web/frontend" "$work/react-web/other"
	cp "$here"/web/frontend/* "$work/react-web/frontend/"
	got dom-exempt 0 "$(scanned react-web '^web-testing-15-dom-shim' '^frontend/')"
	cp "$here"/web/frontend/* "$work/react-web/other/"
	got dom-else 0 "$(scanned react-web '^web-testing-15-dom-shim' '^other/')"
)

names() (
	set -e
	fresh
	twins names-undeclared
	lines react-web '.tags += $a.tags'
	twins names-declared
)

# twins <step>: src/Price-list.ts beside the sample's src/price-list.tsx, judged by the project's own conftest line,
# since check runs no tool. Without the script nothing is judged, and the step is red as not run.
twins() {
	local code=0 key=- run=.gragas/presets/conftest/run.sh
	echo 'export const other = 1;' >"$work/react-web/src/Price-list.ts"
	committed "$work/react-web" "$1"
	if [ -f "$work/react-web/$run" ]; then
		in_project "$work/react-web" "$work/home-react-web" sh "$run" >"$work/names.out" 2>&1 || code=$?
		cat "$work/names.out"
		echo "$1: ran $run, exit $code"
		! grep -q -F -- "$names_rule" "$work/names.out" || key=$names_rule
	else
		code=not-run
		echo "::error::$1: not run, the project has no $run"
	fi
	got "$1" "$code" "$key"
	rm -f "$work/names.out"
	git -C "$work/react-web" reset -q --hard base
}

# Each block is a shell of its own, so that a red one hides none of the others.
# Not "block || ...", which would switch set -e off inside the block.
set +e
run() {
	"$1"
	local code=$?
	[ "$code" = 0 ] || echo "::error::sample-six: $1 stopped"
	return "$code"
}
run lint
run put
run web_sample
if [ $? = 0 ]; then
	run folder
	run dom
	run names
else
	echo "::error::sample-six: not run: folder, dom and names, because the web sample was not set up"
fi
