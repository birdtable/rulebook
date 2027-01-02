#!/usr/bin/env bash
# Whether a project can hold size limits of its own: a made-up React app whose pin changes the numbers of max-lines,
# max-lines-per-function and max-params and raises code.size.2 and code.size.3 to error; max-depth's number is ESLint's
# own, so the level alone holds it. Each limit has a bad file just over the number and a good one at it, first without
# the project's lines and then with them. Then code.comments.3 raised to error, which ast-grep holds, and
# react.components.3 raised to error, its raw HTML handed to a component and spread onto an element. It approves
# plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/numbers-sample.sh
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
	{ echo "::error::the planted findings were misread"; exit 1; }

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
# The plants: each maker gives the count it says.
[ "$(long_file 300 | grep -vcE '^(//.*)?$'),$(flat_file 400 | wc -l | tr -d ' '),$(long_function 50 | grep -vcE '^[[:space:]]*(//.*)?$'),$(parameters 4 | grep -o ': number' | wc -l | tr -d ' '),$(nested 5 | grep -c '^if ')" = "300,400,50,5,5" ] ||
	{ echo "::error::an example is not the size it says"; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:?}/numbers.XXXXXX")
root=$PWD
pinned_node "$work"
samples_setup

folder=$work/react
set_up "$folder" react "eslint ast-grep"
home=$work/home-react
failed=0

# lint <when> <entry> <wanted> <maker> [arg...]: the example at src/index.tsx, ESLint's own exit code and findings,
# held to what ended says of it.
lint() {
	local when=$1 entry=$2 wanted=$3 code=0 out=$work/lint.json is
	shift 3
	"$@" >"$folder/src/index.tsx"
	in_project "$folder" "$home" node_modules/.bin/eslint --format json src/index.tsx >"$out" || code=$?
	rm "$folder/src/index.tsx"
	echo "$when, $entry, $*: eslint ended $code: $(jq -r '[.[].messages[] | "\(.ruleId) severity \(.severity): \(.message)"] | join(" | ")' "$out")"
	is=$(ended "$code" "$out" "$entry") || is="$code unread"
	# shellcheck disable=SC2053 # wanted is a pattern: "* 1" holds the entry alone, at whatever exit code.
	[[ $is == $wanted ]] || { echo "::error::$when, $entry, $*: ended as '$is', wanted '$wanted'"; failed=1; }
}

# built <when>: each limit's entry as ESLint works it out for src/index.tsx, level and number.
built() {
	echo 'export const answer = 42;' >"$folder/src/index.tsx"
	in_project "$folder" "$home" node_modules/.bin/eslint --print-config src/index.tsx >"$work/config.json"
	rm "$folder/src/index.tsx"
	echo "the built config, $1 (1 warns, 2 errors):"
	jq -r '.rules as $r | "max-lines", "max-lines-per-function", "max-params", "max-depth" | "  \(.) \($r[.] | tojson)"' "$work/config.json"
}

pin=$folder/.gragas/pin.json
cp "$pin" "$work/pin.before"

echo "== without the project's lines"
built "without the lines"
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
gg "$folder" preset --apply
built "with the lines"
lint with max-lines "1 2" long_file 301
lint with max-lines "0 -" long_file 300
lint with max-lines-per-function "1 2" long_function 51
lint with max-lines-per-function "0 -" long_function 50
lint with max-params "1 2" parameters 4
lint with max-params "0 -" parameters 3
lint with max-depth "1 2" nested 5
lint with max-depth "0 -" nested 4

echo "== a file of at most 400 lines, blank lines and comments counted"
jq '.change = [{"rule":"code.size.1","tool":"eslint","key":"max-lines","value":{"max":400},"reason":"our limit"}]' \
	"$work/pin.before" >"$pin"
jq -c '{change}' "$pin"
gg "$folder" preset --apply
built "with max-lines 400"
lint "with 400" max-lines "1 2" flat_file 401
lint "with 400" max-lines "0 -" flat_file 400

echo "== code.comments.3: commented-out code, without a level line and with one"
# scan <when> <bad|good> <wanted>: the rulebook's pair at src/index.ts, ast-grep's exit code and findings.
scan() {
	local code=0 is
	cp "$root/rulebook/pairs/code.comments.3/2/$2.ts" "$folder/src/index.ts"
	in_project "$folder" "$home" ast-grep scan --json=stream src/index.ts >"$work/scan.json" || code=$?
	rm "$folder/src/index.ts"
	is="$code $(jq -rs '[.[] | select(.ruleId == "code-comments-3-commented-code-ts") | .severity] | unique | join("+") | if . == "" then "-" else . end' "$work/scan.json")"
	echo "$1, $2: ast-grep ended $code: $(jq -rs '[.[] | "\(.ruleId) \(.severity)"] | join(" | ")' "$work/scan.json")"
	[ "$is" = "$3" ] || { echo "::error::$1, $2: ended as '$is', wanted '$3'"; failed=1; }
}
cp "$work/pin.before" "$pin"
gg "$folder" preset --apply
scan without bad "0 warning"
scan without good "0 -"
jq '.level = [{"for":"rule:code.comments.3","is":"error"}]' "$work/pin.before" >"$pin"
jq -c '{level}' "$pin"
gg "$folder" preset --apply
scan with bad "1 error"
scan with good "0 -"

echo "== react.components.3: raw HTML, without a level line and with one"
html=@eslint-react/dom-no-dangerously-set-innerhtml
component_prop() {
	cat <<'TSX'
import type { JSX } from 'react';

function App(props: { dangerouslySetInnerHTML: { __html: string } }): JSX.Element {
	return <p>{props.dangerouslySetInnerHTML.__html}</p>;
}

export function Page({ html }: { html: string }): JSX.Element {
	return <App dangerouslySetInnerHTML={{ __html: html }} />;
}
TSX
}
spread_prop() {
	cat <<'TSX'
import type { JSX } from 'react';

export function Note({ html }: { html: string }): JSX.Element {
	const props = { dangerouslySetInnerHTML: { __html: html } };
	return <div {...props} />;
}
TSX
}
pair_good() {
	cat "$root/rulebook/pairs/react.components.3/2/good.tsx"
}
# html_level <when>: the entry's level in the built config.
html_level() {
	echo 'export const answer = 42;' >"$folder/src/index.tsx"
	in_project "$folder" "$home" node_modules/.bin/eslint --print-config src/index.tsx >"$work/config.json"
	rm "$folder/src/index.tsx"
	echo "$1 the line, $html in the built config: $(jq -c --arg rule "$html" '.rules[$rule]' "$work/config.json")"
}
cp "$work/pin.before" "$pin"
gg "$folder" preset --apply
html_level without
lint "without the line" "$html" "* 1" component_prop
lint "without the line" "$html" "* 1" spread_prop
lint "without the line" "$html" "* -" pair_good
jq '.level = [{"for":"rule:react.components.3","is":"error"}]' "$work/pin.before" >"$pin"
jq -c '{level}' "$pin"
gg "$folder" preset --apply
html_level with
lint "with the line" "$html" "1 2" component_prop
lint "with the line" "$html" "1 2" spread_prop
lint "with the line" "$html" "* -" pair_good

exit "$failed"
