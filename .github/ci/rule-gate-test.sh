#!/usr/bin/env bash
# Tries rules_held of release-checks.sh with input it must accept and input it must refuse. It needs bash,
# jq, no git and no network, and writes only below its own temporary folder. release-checks-test.sh starts
# it. Run from the repository's root.
set -euo pipefail
. .github/ci/release-checks.sh

work=$(mktemp -d "${TMPDIR:-/tmp}/rule-gate.XXXXXX")

# expect <0 or 1> <case> <command...>
expect() {
	local want=$1 name=$2 got=0
	shift 2
	"$@" >"$work/said" 2>&1 || got=1
	if [ "$got" != "$want" ]; then
		cat "$work/said"
		echo "::error::rule-gate: case '$name' returned $got instead of $want"
		exit 1
	fi
	echo "rule-gate: ok: $name"
}

# A book of two rules: one held by a check, one a person answers and the list excuses.
tree=aaaa
# lay <folder>: the book, its standing and its list, all good.
lay() {
	mkdir -p "$1/base/x/rules"
	printf '%s\n' \
		'{"id":"x.a.1","status":"active","strength":"must","files":["**/*.go"],"bindings":[{"misses":"generated files"}]}' \
		'{"id":"x.a.2","status":"active","strength":"must","files":["**/*.md"]}' >"$1/base/x/rules/a.jsonl"
	printf '%s\n' '{"decision_id":"d-2","cited_rules":["x.a.2"]}' >"$1/decisions.jsonl"
	echo '{"review_days":90}' >"$1/rulebook.json"
	echo '{"tree":"aaaa","knows_warns":true,"rules":[{"id":"x.a.1","standing":"enforced","pairs":"ran"},{"id":"x.a.2","standing":"reviewed","question":true}]}' >"$1/standing.json"
	echo '{"rule":"x.a.2","kind":"person","why":"only a reader can tell","decision":"d-2","signed_by":"a made-up name","signed_on":"2026-12-01","again_by":"2027-01-30"}' >"$1/list.jsonl"
}
before=$work/before
lay "$before"
cases=0
# held_case <0 or 1> <mode> <what rules_held must say> <name> <command that spoils the book, run in it>
held_case() {
	local want=$1 mode=$2 says=$3 name=$4 now
	cases=$((cases + 1))
	now=$work/now-$cases
	shift 4
	lay "$now"
	(cd "$now" && "$@")
	expect "$want" "$name" rules_held "$mode" 2026-12-24 "$tree" "$now" "$now/standing.json" "$now/list.jsonl" \
		"$before" "$before/standing.json" "$before/list.jsonl"
	if ! grep -q -F -- "$says" "$work/said"; then
		cat "$work/said"
		echo "::error::rule-gate: case '$name' did not say '$says'"
		exit 1
	fi
}
# edit <file> <jq filter>
edit() { jq -c "$2" "$1" >"$1.new" && mv "$1.new" "$1"; }
rule() { edit base/x/rules/a.jsonl "if .id == \"$1\" then $2 else . end"; }
standing() { edit standing.json "$1"; }
line() { edit list.jsonl "$1"; }
no_line() { : >list.jsonl; }
# redecided <filter>: the line changed, under a new decision, as a change of the list must be.
redecided() {
	echo '{"decision_id":"d-new","cited_rules":["x.a.2"]}' >>decisions.jsonl
	line ".decision = \"d-new\" | $1"
}
retired_well() {
	rule x.a.1 '.status = "retired" | .replaced_by = "x.a.2"'
	echo '{"decision_id":"d-new","cited_rules":["x.a.1"]}' >>decisions.jsonl
}

held_case 0 refuse "read 2 active must rules, 0 of them unheld" "held, and a person line" true
held_case 0 refuse 'listed: "x.a.2" ("outside")' "an outside line" redecided '.kind = "outside" | .ends = "tool 2.0"'
held_case 0 refuse "read 1 active must rules" "retired with replaced_by and its decision" retired_well
held_case 0 refuse 'due: "x.a.2", again_by 2027-01-05' "printed from 14 days before" redecided '.again_by = "2027-01-05"'
held_case 1 refuse "x.a.1: planned, warns: no check" "a check below error" standing '.rules[0] = {id: "x.a.1", standing: "planned", marks: ["warns"]}'
held_case 1 refuse "x.a.1: its check has no pair" "no pair" standing '.rules[0].pairs = "none"'
held_case 1 refuse "x.a.1: its pair did not run" "a pair that did not run" standing '.rules[0].pairs = "skipped"'
held_case 1 refuse "another tree" "a pairs run of another tree" standing '.tree = "bbbb"'
held_case 1 refuse "too old" "an engine too old" standing 'del(.knows_warns)'
held_case 1 refuse "x.a.1: the engine gave no standing" "a rule the engine skipped" standing '.rules |= .[1:]'
held_case 1 refuse "x.a.2: reviewed: no check" "no line" no_line
held_case 1 refuse "x.a.2: its line has no decision" "a line without its decision" line '.decision = "d-9"'
later='.rules[0] |= (.pairs = "later" | .tools = ["golangci-lint"])'
held_case 0 compare 'not judged here, their pairs did not run: "golangci-lint", 1 rules' "a pair left for later" standing "$later"
held_case 1 compare "a pair left for later names no tool" "left for later with no tool" standing '.rules[0].pairs = "later"'
held_case 1 report "x.a.1: the record of its pair is missing" "no pair record at a release" standing "$later"
held_case 1 refuse "x.a.1: the record of its pair is missing" "no pair record where the count refuses" standing "$later"
held_case 1 compare "x.a.1: its check has no pair" "a pair taken away" standing '.rules[0].pairs = "none"'
held_case 1 refuse "x.a.2: its line is past again_by" "a line past its date" line '.again_by = "2026-12-23"'
held_case 1 refuse "further than review_days" "a date too far ahead" line '.again_by = "2027-12-30"'
held_case 1 refuse "has no review question" "a person line without a question" standing 'del(.rules[1].question)'
held_case 1 refuse "without ends" "an outside line without ends" line '.kind = "outside"'
held_case 1 refuse "neither person nor outside" "a part line" line '.kind = "part"'
held_case 1 refuse "lacks why or signed_by" "a line without signed_by" line 'del(.signed_by)'
held_case 1 refuse "a date that is not YYYY-MM-DD" "a line without signed_on" line 'del(.signed_on)'
held_case 1 refuse "lacks why or signed_by" "a signed_by of blanks" line '.signed_by = " "'
held_case 1 refuse "lacks why or signed_by" "a signed_by that is no text" line '.signed_by = true'
held_case 1 refuse "lacks why or signed_by" "a why of blanks" line '.why = " "'
held_case 1 refuse "without ends" "an ends of blanks" line '.kind = "outside" | .ends = " "'
held_case 1 refuse "signed on a day to come" "signed after today" line '.signed_on = "2026-12-25"'
held_case 1 refuse "not after signed_on" "again_by before the signature" line '.signed_on = "2026-12-20" | .again_by = "2026-12-20"'
held_case 1 refuse "further than review_days" "an old signature under a new date" line '.signed_on = "2023-12-01"'
long_book() {
	edit rulebook.json '.review_days = 3650'
	line '.again_by = "2036-01-01"'
}
held_case 1 refuse "further than review_days" "a book that asks for more than 90 days" long_book
text_cites() { edit decisions.jsonl '.cited_rules = "x.a.21 x.a.2"'; }
held_case 1 refuse "has no decision that cites it" "cited_rules as a text" text_cites
held_case 0 refuse 'until "2027-01-30": "a\n::stop-commands::x"' "a why with a line break stays on its line" redecided '.why = "a\n::stop-commands::x"'
cp "$work/said" "$work/broken-why"
# no_command <file>: no line of it starts a workflow command of the log.
no_command() { ! grep -q '^[[:space:]]*::stop-commands' "$1"; }
expect 0 "no line of it starts a workflow command" no_command "$work/broken-why"
mkdir -p "$work/rules/book" "$work/rules/before"
lay "$work/rules/book"
lay "$work/rules/before"
expect 0 "checkouts under a folder named rules" rules_held refuse 2026-12-24 "$tree" "$work/rules/book" \
	"$work/rules/book/standing.json" "$work/rules/book/list.jsonl" \
	"$work/rules/before" "$work/rules/before/standing.json" "$work/rules/before/list.jsonl"
held_case 1 refuse "read 0 active must rules" "a book read as 0 rules" edit base/x/rules/a.jsonl '.status = "proposed"'
held_case 1 refuse "read no rule" "a book with no rule file" mv base/x/rules base/x/kept

# A pull request.
held_case 1 compare "without a new decision" "a changed line" line '.why = "another reason"'
held_case 1 compare "x.a.1: planned: no check" "a check lost" standing '.rules[0] = {id: "x.a.1", standing: "planned"}'
held_case 1 compare "x.a.1: planned, warns: no check" "a check lowered" standing '.rules[0] = {id: "x.a.1", standing: "planned", marks: ["warns"]}'
held_case 1 compare "x.a.1: lowered without a new decision" "a lowered rule" rule x.a.1 '.strength = "should"'
held_case 1 compare "x.a.1: gone" "a missing id" rule x.a.1 '.id = "x.a.3"'
held_case 0 compare "x.a.1: was" "files that reach less" rule x.a.1 '.files = ["cmd/**"]'
held_case 0 compare "x.a.1: was" "exemptions that reach less" rule x.a.1 '.exemptions = [{scope: "s-1"}]'
held_case 0 compare "x.a.1: was" "misses that grew" rule x.a.1 '.bindings[0].misses = "generated files and tests"'
held_case 0 report "unheld: x.a.1: its check has no pair" "report prints and passes" standing '.rules[0].pairs = "none"'
cp "$work/said" "$work/report"
# ends_with <file> <line>: the file's last line is that one.
ends_with() { [ "$(tail -n 1 "$1")" = "$2" ]; }
expect 0 "the report ends with the number unheld" ends_with "$work/report" "1 unheld of 2 active must rules"
held_case 0 compare "x.a.1: was" "a binding's files narrowed" rule x.a.1 '.bindings[0].options.files = ["cmd/**"]'
new_rule() {
	echo '{"id":"x.a.3","status":"active","strength":"must"}' >>base/x/rules/a.jsonl
	standing '.rules += [{id: "x.a.3", standing: "planned"}]'
}
held_case 1 compare "x.a.3: planned: no check" "a new rule without a check" new_rule
held_case 1 refuse "a date that is not YYYY-MM-DD" "a date without its zero" line '.again_by = "2026-9-01"'
held_case 1 refuse "a date that is not YYYY-MM-DD" "a day that does not exist" line '.again_by = "2027-02-30"'
held_case 1 refuse "a date that is not YYYY-MM-DD" "signed_on that is no date" line '.signed_on = "last week"'
held_case 1 refuse "read no rule" "a rule file that cannot be read" eval 'cp base/x/rules/a.jsonl base/x/rules/b.jsonl; chmod 000 base/x/rules/b.jsonl'
mv "$before/list.jsonl" "$before/list.kept"
held_case 1 refuse "the list before is absent or cannot be read" "no list before" true
: >"$before/list.jsonl"
held_case 1 refuse "without a new decision" "an empty list before has no lines" true
held_case 0 refuse "read 2 active must rules, 0 of them unheld" "an empty list before, and a line under a new decision" redecided .
mv "$before/list.kept" "$before/list.jsonl"

# A rule that no line excused before: a new line for it still needs a real decision of its own.
before=$work/unlisted
lay "$before"
: >"$before/list.jsonl"
held_case 1 compare "without a new decision" "a line naming no decision of the book" line '.decision = "d-99"'
other_rule() {
	echo '{"decision_id":"d-new","cited_rules":["x.a.1"]}' >>decisions.jsonl
	line '.decision = "d-new"'
}
held_case 1 compare "without a new decision" "a new decision that cites another rule" other_rule
# Every new or changed line is judged, though its rule was unheld before.
held_case 0 compare "read 2 active must rules, 0 of them unheld" "a good new line" redecided .
held_case 1 compare "x.a.2: its line lacks why or signed_by" "a new line with a blank signed_by" redecided '.signed_by = " "'
held_case 1 compare "x.a.2: its line lacks why or signed_by" "a new line with no signature" redecided 'del(.signed_by, .signed_on)'
held_case 1 compare "x.a.2: its line is signed on a day to come" "a new line signed in the future" redecided '.signed_on = "2027-06-01"'
held_case 1 compare "x.a.2: its line reaches further" "a new line until 2036" redecided '.again_by = "2036-01-01"'
# line_for <id>: one more line, for that rule, under a new decision that cites it.
line_for() {
	echo "{\"decision_id\":\"d-for\",\"cited_rules\":[\"$1\"]}" >>decisions.jsonl
	jq -c --arg rule "$1" 'select(.rule == "x.a.2") | .rule = $rule | .decision = "d-for"' list.jsonl >more
	cat more >>list.jsonl
}
held_case 1 compare "x.a.1: needs no line" "a new line for an enforced rule" line_for x.a.1
held_case 1 compare "x.z.9: needs no line" "a new line for an id not in the book" line_for x.z.9
second_line() {
	redecided .
	line_for x.a.2
}
held_case 1 compare "::error::x.a.2: it has two lines in the list" "a second line for one rule" second_line
twice() {
	redecided .
	cp list.jsonl more
	cat more >>list.jsonl
}
held_case 1 compare "::error::x.a.2: it has two lines in the list" "a line written twice" twice

# A rule unheld before may stay as it was, and may not get worse.
before=$work/warns
lay "$before"
edit "$before/standing.json" '.rules[0] = {id: "x.a.1", standing: "planned", marks: ["warns"]}'
held_case 0 compare "x.a.1: planned, warns: no check" "as unheld as before" \
	standing '.rules[0] = {id: "x.a.1", standing: "planned", marks: ["warns"]}'
held_case 1 compare "x.a.1: worse than before" "an unheld rule that lost its warning" \
	standing '.rules[0] = {id: "x.a.1", standing: "planned"}'

# The book before: one already unheld, then one that cannot be read.
before=$work/past
lay "$before"
(cd "$before" && line '.again_by = "2026-12-23"')
held_case 0 compare "unheld: x.a.2: its line is past again_by" "past its date before and now is not red" line '.again_by = "2026-12-23"'
# The standing file, made from what the engine answers and what was proven.
made=$work/made
mkdir -p "$made/pairs/x.a.1/1" "$made/pairs/x.a.3/1" "$made/pairs/x.a.4/1"
said() { printf '{"rules":[{"rule":"%s","standing":"enforced","marks":[],"bindings":%s}]}\n' "$@"; }
said x.a.1 '[{"tool":"ast-grep"},{"tool":"review"}]' x.a.2 '[{"tool":"ast-grep"}]' \
	x.a.3 '[{"tool":"golangci-lint"}]' x.a.4 '[{"tool":"ast-grep"},{"tool":"eslint"}]' >"$made/said.json"
printf 'x.a.1\nx.a.4\n' >"$made/proven"
: >"$made/none"
# made_case <case> <rule's place> <what stands there> <proven ids>
made_case() {
	standing_of aaaa "$made/pairs" "$made/said.json" "$4" >"$made/out.json"
	expect 0 "$1" jq -e ".rules[$2] | $3" "$made/out.json"
}
made_case "a proven rule ran" 0 '.pairs == "ran"' "$made/proven"
made_case "a rule with no pair folder" 1 '.pairs == "none"' "$made/proven"
made_case "another tool's pair waits, under its name" 2 '.pairs == "later" and .tools == ["golangci-lint"]' "$made/proven"
made_case "a proven rule's other tool still waits" 3 '.pairs == "later" and .tools == ["eslint"]' "$made/proven"
made_case "a rule not proven did not run" 0 '.pairs == "skipped"' "$made/none"

printf '{"rules":[{"rule":"x.a.%s","standing":"%s","marks":[]}]}\n' 1 enforced 2 planned 3 reviewed >"$made/counted"
expect 0 "the release's count" unchecked_line "$made/counted"
if ! grep -q -x -F '2 of 3 active must rules are held by no failing check; the release does not refuse them yet' "$work/said"; then
	echo "::error::rule-gate: the release's count is wrong"
	exit 1
fi
expect 1 "a count of no rule" unchecked_line "$made/none"

# explained with a command that answers for itself: the later an id, the sooner its answer.
answering() {
	case $2 in
	bad) return 1 ;;
	mute) return 0 ;;
	# Takes the shell that runs the call with it, so nothing marks the failure.
	killed) sh -c 'kill -9 $PPID' ;;
	esac
	sleep "0.$((9 - ${2#x.}))"
	printf '{"id":"%s"}\n' "$2"
}
asked() { printf '%s\n' "$@" | explained "$work/answered" answering; }
expect 0 "every rule asked" asked x.1 x.2 x.3 x.4 x.5 x.6 x.7 x.8 x.9
if [ "$(jq -r .id "$work/answered" | tr '\n' ' ')" != "x.1 x.2 x.3 x.4 x.5 x.6 x.7 x.8 x.9 " ]; then
	echo "::error::rule-gate: the answers are not one for each rule, in the ids' order"
	exit 1
fi
expect 1 "a call that fails" asked x.1 bad x.2
expect 1 "a call that says nothing" asked x.1 mute
expect 1 "a call whose shell is killed" asked x.1 killed x.2
expect 1 "no rule to ask about" asked ''

before=$work/empty
mkdir "$before"
held_case 1 refuse "cannot read the rules of" "a previous release that cannot be read" true
