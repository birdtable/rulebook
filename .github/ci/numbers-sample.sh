#!/usr/bin/env bash
# Whether a project can hold size limits of its own: a made-up React app, which also follows the part code, whose pin
# changes the numbers of max-lines, max-lines-per-function and max-params and raises code.size.2 and code.size.3 to
# error; max-depth's number is ESLint's own, so the level alone holds it. Each limit has a bad file just over the
# number and a good one at it, first without the project's lines and then with them. Then a component held to 150
# lines; code.comments.3 raised to error, which ast-grep holds; code.duplication.4 raised to error, which knip holds;
# and the two pairs of code.deadcode.1 that need two files. It approves plugins, so it runs on a hosted runner alone.
#
# No part stops the next one: what cannot be judged is named, and every fault is listed at the end.
#
# usage, from the repository's root, after .github/ci/prepare.sh: bash .github/ci/numbers-sample.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard numbers-sample.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

# ended <exit code> <eslint's json> <entry>: "<exit code> <the entry's highest severity, or - where it says nothing>".
ended() {
	echo "$1 $(jq -r --arg rule "$3" '[.[].messages[] | select(.ruleId == $rule) | .severity] | max // "-"' "$2")"
}
# The plants: another rule's error is not the entry's, and the higher of two is taken.
planted='[{"messages":[{"ruleId":"a/b","severity":1},{"ruleId":"a/c","severity":2}]},{"messages":[{"ruleId":"a/c","severity":1}]}]'
[ "$(ended 1 <(echo "$planted") a/b),$(ended 1 <(echo "$planted") a/c),$(ended 0 <(echo "$planted") a/d)" = "1 1,1 2,0 -" ] ||
	{ echo "::error::the planted findings were misread: wanted '1 1,1 2,0 -', got '$(ended 1 <(echo "$planted") a/b),$(ended 1 <(echo "$planted") a/c),$(ended 0 <(echo "$planted") a/d)'"; exit 1; }

# The examples, each written to stdout.
# long_file <n> [all]: n lines of code, with a blank line and a comment line besides, which count only under `all`.
long_file() {
	printf '// The counters.\n\n'
	local i
	for ((i = 1; i <= $1; i++)); do echo "export const v$i = $i;"; done
}
# flat_file <n>: n lines in all, a blank and a comment among them.
flat_file() {
	long_file "$(($1 - 2))"
}
# long_function <n>: one function of n lines of code, and a blank and a comment inside it.
long_function() {
	printf 'export function sum(): number {\n\tlet total = 0;\n\n\t// Each step adds one.\n'
	local i
	for ((i = 1; i <= $1 - 4; i++)); do printf '\ttotal += 1;\n'; done
	printf '\treturn total;\n}\n'
}
# parameters <n>
parameters() {
	local names=(a b c d e) i list="" total=""
	for ((i = 0; i < $1; i++)); do
		list+="${list:+, }${names[i]}: number"
		total+="${total:+ + }${names[i]}"
	done
	printf 'export function add(%s): number {\n\treturn %s;\n}\n' "$list" "$total"
}
# nested <n>: ifs n deep.
nested() {
	printf 'export function dig(value: number): number {\n\tlet total = 0;\n'
	local i
	for ((i = 1; i <= $1; i++)); do printf 'if (value > %s) {\ntotal += %s;\n' "$i" "$i"; done
	for ((i = 1; i <= $1; i++)); do printf '}\n'; done
	printf '\treturn total;\n}\n'
}
# component <n> <function|arrow>: one component of n lines, from its first line to its closing brace.
component() {
	printf "import type { JSX } from 'react';\n\n"
	if [ "$2" = arrow ]; then
		echo 'export const Page = (): JSX.Element => {'
	else
		echo 'export function Page(): JSX.Element {'
	fi
	printf '\treturn (\n\t\t<ul>\n'
	local i
	for ((i = 1; i <= $1 - 6; i++)); do printf '\t\t\t<li>item</li>\n'; done
	printf '\t\t</ul>\n\t);\n}\n'
}
[ "$(component 151 function | sed -n '3,$p' | wc -l | tr -d ' '),$(component 150 arrow | sed -n '3,$p' | wc -l | tr -d ' ')" = "151,150" ] ||
	{ echo "::error::a component is not the size it says"; exit 1; }
# The plants: each maker gives the count it says.
[ "$(long_file 300 | grep -vcE '^(//.*)?$'),$(flat_file 400 | wc -l | tr -d ' '),$(long_function 50 | grep -vcE '^[[:space:]]*(//.*)?$'),$(parameters 4 | grep -o ': number' | wc -l | tr -d ' '),$(nested 5 | grep -c '^if ')" = "300,400,50,5,5" ] ||
	{ echo "::error::an example is not the size it says"; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:?}/numbers.XXXXXX")
faults=$work/faults
: >"$faults"
fault() {
	echo "::error::$1"
	echo "$1" >>"$faults"
}
skipped() {
	echo "not judged: $1"
	echo "not judged: $1" >>"$faults"
}
finished=0
# summary: every fault of the run, at its end, and where it ended early that the rest was not run.
summary() {
	local code=$?
	[ "$finished" = 1 ] || fault "the script ended early, exit $code: every case not printed above is not run"
	if [ -s "$faults" ]; then
		echo "== the faults of this run:"
		cat "$faults"
		exit 1
	fi
	echo "== no fault"
}
trap summary EXIT
root=$PWD
pinned_node "$work"
# The release below is built from this checkout, so code.duplication.4 is taken to trial and committed first.
promoted=1
if bash .github/ci/numbers-promote.sh; then
	git add -A
	git commit -q -m 'the promote, on this runner alone'
else
	promoted=0
	fault "the promote of code.duplication.4"
	git checkout -q -- .
fi
samples_setup

folder=$work/react
react_parts=code,ts,react
set_up "$folder" react "eslint ast-grep"
home=$work/home-react
# knip is added by itself, so that a fault of its plugin leaves the other cases.
set +e
(set -e; add_plugins "$folder" knip; gg "$folder" preset --apply)
code=$?
set -e
[ "$code" = 0 ] || fault "the knip plugin was not added, exit $code"
missing=" "
# lacks <entry>: whether the app's config lacks it.
lacks() { [[ $missing == *" $1 "* ]]; }
# applied <label>: preset --apply with the pin as it is; a failure is a fault.
applied() {
	gg "$folder" preset --apply || { fault "preset --apply failed, $1"; return 1; }
}

# lint <when> <entry> <wanted> <maker> [arg...]: the example at src/index.tsx, ESLint's own exit code and findings,
# held to what ended says of it.
lint() {
	local when=$1 entry=$2 wanted=$3 code=0 out=$work/lint.json is
	shift 3
	if lacks "eslint:$entry"; then skipped "$when, $entry, $*"; return; fi
	"$@" >"$folder/src/index.tsx"
	in_project "$folder" "$home" node_modules/.bin/eslint --format json src/index.tsx >"$out" || code=$?
	rm "$folder/src/index.tsx"
	echo "$when, $entry, $*: eslint ended $code: $(jq -r '[.[].messages[] | "\(.ruleId) severity \(.severity): \(.message)"] | join(" | ")' "$out")"
	is=$(ended "$code" "$out" "$entry") || is="$code unread"
	# shellcheck disable=SC2053 # wanted is a pattern: "* 1" holds the entry alone, at whatever exit code.
	[[ $is == $wanted ]] || fault "$when, $entry, $*: ended as '$is', wanted '$wanted'"
}

# built <when>: each limit's entry as ESLint works it out for src/index.tsx, level and number.
built() {
	echo 'export const answer = 42;' >"$folder/src/index.tsx"
	in_project "$folder" "$home" node_modules/.bin/eslint --print-config src/index.tsx >"$work/config.json"
	rm "$folder/src/index.tsx"
	echo "the built config, $1 (1 warns, 2 errors):"
	jq -r '.rules as $r | "max-lines", "max-lines-per-function", "max-params", "max-depth" | "  \(.) \($r[.] | tojson)"' "$work/config.json"
}

# Before any case: which of the entries the cases judge the app's config lacks.
echo 'export const answer = 42;' >"$folder/src/index.tsx"
in_project "$folder" "$home" node_modules/.bin/eslint --print-config src/index.tsx >"$work/config.json" ||
	fault "eslint --print-config failed"
rm "$folder/src/index.tsx"
for entry in max-lines max-lines-per-function max-params max-depth; do
	jq -e --arg rule "$entry" '.rules[$rule] != null' "$work/config.json" >/dev/null || missing+="eslint:$entry "
done
grep -r -q -F code-comments-3-commented-code-ts "$folder/.gragas/presets" || missing+="ast-grep:code-comments-3-commented-code-ts "
[ -f "$folder/.gragas/presets/knip/knip.json" ] && [ -x "$work/bin/npm/bin/knip" ] || missing+="knip "
if [ "$missing" = " " ]; then
	echo "every judged entry is in the app's config"
else
	fault "the made-up app's built config lacks:$missing"
fi

pin=$folder/.gragas/pin.json
cp "$pin" "$work/pin.before"

echo "== without the project's lines"
built "without the lines" || fault "no built config without the lines"
lint without max-lines "0 -" long_file 301
lint without max-lines "0 -" long_file 300
lint without max-lines-per-function "0 1" long_function 51
# The book's entry counts the blank line and the comment too; the project's line does not.
lint without max-lines-per-function "0 1" long_function 50
lint without max-params "0 -" parameters 4
lint without max-params "0 -" parameters 3
lint without max-depth "0 1" nested 5
lint without max-depth "0 -" nested 4

echo "== with the project's lines"
jq '.change = [
	{"rule":"code.size.1","tool":"eslint","key":"max-lines","value":{"max":300,"skipBlankLines":true,"skipComments":true},"reason":"our limit"},
	{"rule":"code.size.2","tool":"eslint","key":"max-lines-per-function","value":{"max":50,"skipBlankLines":true,"skipComments":true},"reason":"our limit"},
	{"rule":"code.size.4","tool":"eslint","key":"max-params","value":{"max":3},"reason":"our limit"}
] | .level = [{"for":"rule:code.size.2","is":"error"},{"for":"rule:code.size.3","is":"error"}]' "$work/pin.before" >"$pin"
jq -c '{change, level}' "$pin"
if applied "with the lines"; then
	built "with the lines" || fault "no built config with the lines"
	lint with max-lines "1 2" long_file 301
	lint with max-lines "0 -" long_file 300
	lint with max-lines-per-function "1 2" long_function 51
	lint with max-lines-per-function "0 -" long_function 50
	lint with max-params "1 2" parameters 4
	lint with max-params "0 -" parameters 3
	lint with max-depth "1 2" nested 5
	lint with max-depth "0 -" nested 4
else
	skipped "every case with the lines"
fi

echo "== a file of at most 400 lines, blank lines and comments counted"
jq '.change = [{"rule":"code.size.1","tool":"eslint","key":"max-lines","value":{"max":400},"reason":"our limit"}]' \
	"$work/pin.before" >"$pin"
jq -c '{change}' "$pin"
if applied "with max-lines 400"; then
	built "with max-lines 400" || fault "no built config with max-lines 400"
	lint "with 400" max-lines "1 2" flat_file 401
	lint "with 400" max-lines "0 -" flat_file 400
else
	skipped "every case with max-lines 400"
fi

echo "== code.comments.3: commented-out code, without a level line and with one"
# scan <when> <bad|good> <wanted>: the rulebook's pair at src/index.ts, ast-grep's exit code and findings.
scan() {
	local code=0 is
	if lacks ast-grep:code-comments-3-commented-code-ts; then skipped "$1, code.comments.3, $2"; return; fi
	cp "$root/rulebook/pairs/code.comments.3/2/$2.ts" "$folder/src/index.ts"
	in_project "$folder" "$home" ast-grep scan --json=stream src/index.ts >"$work/scan.json" || code=$?
	rm "$folder/src/index.ts"
	is="$code $(jq -rs '[.[] | select(.ruleId == "code-comments-3-commented-code-ts") | .severity] | unique | join("+") | if . == "" then "-" else . end' "$work/scan.json")"
	echo "$1, $2: ast-grep ended $code: $(jq -rs '[.[] | "\(.ruleId) \(.severity)"] | join(" | ")' "$work/scan.json")"
	[ "$is" = "$3" ] || fault "$1, $2: ended as '$is', wanted '$3'"
}
cp "$work/pin.before" "$pin"
if applied "code.comments.3 without the line"; then
	scan without bad "0 warning"
	scan without good "0 -"
else
	skipped "code.comments.3 without the line"
fi
jq '.level = [{"for":"rule:code.comments.3","is":"error"}]' "$work/pin.before" >"$pin"
jq -c '{level}' "$pin"
if applied "code.comments.3 with the line"; then
	scan with bad "1 error"
	scan with good "0 -"
else
	skipped "code.comments.3 with the line"
fi

echo "== a component of at most 150 lines, as a function and as an arrow"
jq '.change = [{"rule":"code.size.2","tool":"eslint","key":"max-lines-per-function","value":{"max":150},"reason":"our limit"}]
	| .level = [{"for":"rule:code.size.2","is":"error"}]' "$work/pin.before" >"$pin"
jq -c '{change, level}' "$pin"
if applied "with 150 lines a function"; then
	built "with 150 lines a function" || fault "no built config with 150 lines a function"
	for form in function arrow; do
		lint "with 150" max-lines-per-function "1 2" component 151 "$form"
		lint "with 150" max-lines-per-function "* -" component 150 "$form"
	done
else
	skipped "the component of 150 lines"
fi

echo "== code.duplication.4: one value exported under two names, without a level line and with one"
# doubled <when> <bad|good> <wanted exit code>: the rulebook's pair at src/index.ts, knip run as its plugin wires
# it, narrowed to duplicates.
doubled() {
	local code=0
	if lacks knip || [ "$promoted" = 0 ]; then skipped "$1, code.duplication.4, $2: it needs knip and the promote"; return; fi
	cp "$root/rulebook/pairs/code.duplication.4/1/$2.ts" "$folder/src/index.ts"
	in_project "$folder" "$home" "$work/bin/npm/bin/knip" --config .gragas/presets/knip/knip.json --include duplicates --no-progress >"$work/knip.out" 2>&1 || code=$?
	rm "$folder/src/index.ts"
	echo "$1, $2: knip ended $code:"
	cat "$work/knip.out"
	[ "$code" = "$3" ] || fault "$1, $2: knip ended $code, wanted $3"
}
cp "$work/pin.before" "$pin"
if applied "code.duplication.4 without the line"; then
	echo "knip's built config, without the line: $(jq -c . "$folder/.gragas/presets/knip/knip.json")"
	doubled without bad 0
	doubled without good 0
else
	skipped "code.duplication.4 without the line"
fi
jq '.level = [{"for":"rule:code.duplication.4","is":"error"}]' "$work/pin.before" >"$pin"
jq -c '{level}' "$pin"
if applied "code.duplication.4 with the line"; then
	echo "knip's built config, with the line: $(jq -c . "$folder/.gragas/presets/knip/knip.json")"
	doubled with bad 1
	doubled with good 0
else
	skipped "code.duplication.4 with the line"
fi

echo "== code.deadcode.1: an enum member and a namespace member that nothing reads"
# member <pair> <type> <bad|good> <wanted exit code> <name>: the rulebook's pair of two files in src, knip run as its
# plugin wires it, narrowed to the type. The bad side has to name the member, the good one nothing.
member() {
	local code=0 side=$root/rulebook/pairs/code.deadcode.1/$1/$3
	if lacks knip; then skipped "code.deadcode.1, $2, $3: it needs knip"; return; fi
	cp "$side/src/index.ts" "$side/src/total.ts" "$folder/src/"
	in_project "$folder" "$home" "$work/bin/npm/bin/knip" --config .gragas/presets/knip/knip.json --include "$2" --no-progress >"$work/knip.out" 2>&1 || code=$?
	rm "$folder/src/index.ts" "$folder/src/total.ts"
	echo "code.deadcode.1, $2, $3: knip ended $code:"
	cat "$work/knip.out"
	[ "$code" = "$4" ] || fault "code.deadcode.1, $2, $3: knip ended $code, wanted $4"
	if [ "$3" = bad ]; then
		grep -q -w -e "$5" "$work/knip.out" || fault "code.deadcode.1, $2, $3: $5 is not named"
	fi
}
cp "$work/pin.before" "$pin"
if applied "the members of code.deadcode.1"; then
	member 7 enumMembers bad 1 Right
	member 7 enumMembers good 0 Right
	member 8 namespaceMembers bad 1 unit
	member 8 namespaceMembers good 0 unit
else
	skipped "the members of code.deadcode.1"
fi

finished=1
