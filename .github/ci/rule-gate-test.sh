#!/usr/bin/env bash
# Tries rules_held of release-checks.sh with input it must accept and input it must refuse. It needs bash,
# jq, git and no network, and writes only below its own temporary folder. release-checks-test.sh starts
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

# says <text>: the last case printed it.
says() { grep -q -F -- "$1" "$work/said" || { cat "$work/said"; echo "::error::rule-gate: did not say '$1'"; exit 1; }; }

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
held_case 1 report "x.a.1: its check has no pair" "a release with a rule held before and not now" standing '.rules[0].pairs = "none"'
edit "$before/standing.json" '.rules[0].pairs = "none"'
held_case 0 report "unheld: x.a.1: its check has no pair" "report prints and passes" standing '.rules[0].pairs = "none"'
cp "$work/said" "$work/report"
# ends_with <file> <line>: the file's last line is that one.
ends_with() { [ "$(tail -n 1 "$1")" = "$2" ]; }
expect 0 "the report ends with the number unheld" ends_with "$work/report" \
	"1 unheld of 2 active must rules. The release does not refuse them yet, only what got worse since the previous release."
edit "$before/standing.json" '.rules[0].pairs = "ran"'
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
# The release's refusal, on a repository made here: one must rule an ESLint pair holds, one a person answers.
rel=$work/release
git init -q "$rel"
r() { git -C "$rel" -c user.name=tester -c user.email=tester@example.org "$@"; }
mkdir -p "$rel/.github/ci" "$rel/rulebook"
lay "$rel/rulebook"
mv "$rel/rulebook/list.jsonl" "$rel/.github/ci/unheld-rules.jsonl"
rm "$rel/rulebook/standing.json"
printf '%s\n' \
	'{"id":"x.a.1","status":"active","strength":"must","bindings":[{"tool":"eslint","rung":1,"pair":1}]}' \
	'{"id":"x.a.2","status":"active","strength":"must","bindings":[{"tool":"review","rung":6,"pair":1}],"pairs":[{"number":1}]}' \
	>"$rel/rulebook/base/x/rules/a.jsonl"
mkdir -p "$rel/rulebook/pairs/x.a.1/1" "$rel/rulebook/pairs/x.a.2/1"
: >"$rel/rulebook/pairs/x.a.1/1/bad.ts"
: >"$rel/rulebook/pairs/x.a.2/1/bad.ts"
r add -A
r commit -q -m released
r tag -a -m x v1.0.0 "$(r commit-tree "$(r rev-parse 'HEAD^{tree}')" -p HEAD -m release)"
r commit -q --allow-empty -m next
# released <0 or 1> <what it must say> <case> <tools whose pairs ran>
released() {
	rm -rf "$work/at"
	expect "$1" "$3" rules_at_release "$rel" HEAD "$4" "$work/at" 2026-12-24
	says "$2"
}
released 0 "0 of them unheld" "every must rule held or listed" eslint
released 1 "x.a.1: the record of its pair is missing" "no tool named" ""
released 1 "x.a.1: the record of its pair is missing" "the rule's tool missing from the record" tsc
: >"$rel/.github/ci/unheld-rules.jsonl"
r commit -q -am 'the line goes'
released 1 "x.a.2: reviewed: no check that can fail a run" "a rule that was held and is not" eslint
# A release that leaves x.a.2 unheld is the previous one now, so it stays as it was and only the count says it.
r tag -a -m x v1.1.0 "$(r commit-tree "$(r rev-parse 'HEAD^{tree}')" -p HEAD -m release)"
released 0 "1 unheld of 2 active must rules. The release does not refuse them yet" "as unheld as at the previous release" eslint
new=$rel/rulebook/base/x/rules/a.jsonl
echo '{"id":"x.a.3","status":"active","strength":"must"}' >>"$new"
r commit -q -am 'a new rule'
released 1 "x.a.3: planned: no check" "a new must rule with no check" eslint
grep -v '"x.a.3"' "$new" | grep -v '"x.a.2"' >"$new.kept" && mv "$new.kept" "$new"
r commit -q -am 'an id goes'
released 1 "x.a.2: gone" "a missing id since the previous release" eslint

# The record of the pairs: the newest run of pairs.yml dispatched on main at the commit has to be green, and it
# names the tools that ran.
a_run() { # <conclusion> [<sha> <event> <branch> <repository>]
	printf '{"id":7,"head_sha":"%s","event":"%s","head_branch":"%s","head_repository":{"full_name":"%s"},"conclusion":%s}' \
		"${2:-abc}" "${3:-workflow_dispatch}" "${4:-main}" "${5:-birdtable/rulebook}" "$1"
}
runs() { pairs_record abc <<<"{\"workflow_runs\":[$1]}"; }
expect 0 "a green pairs run at the commit" runs "$(a_run '"success"')"
expect 1 "a red pairs run" runs "$(a_run '"failure"')"
expect 1 "a red run newer than a green one" runs "$(a_run '"failure"'),$(a_run '"success"')"
expect 1 "a pairs run that has not ended" runs "$(a_run null)"
expect 1 "a green pairs run at another commit" runs "$(a_run '"success"' def)"
expect 1 "a run that was not dispatched" runs "$(a_run '"success"' abc push)"
expect 1 "a dispatch on another branch at the same commit" runs "$(a_run '"success"' abc workflow_dispatch other)"
expect 1 "a fork's run" runs "$(a_run '"success"' abc workflow_dispatch main someone/rulebook)"
expect 1 "no pairs run" runs ''
# names <what it must print> <artifact name>...
names() {
	local want=$1 got
	shift
	got=$(printf '%s\n' "$@" | jq -R '{name: ., expired: false}' | jq -s '{artifacts: .}' | pairs_names) && [ "$got" = "$want" ]
}
expect 0 "the record names its tools, and other artifacts are passed over" names "eslint tsc" pairs-ran-tsc release-out pairs-ran-eslint
expect 0 "a record of nothing names none" names "" release-out
named() { pairs_names <<<"{\"artifacts\":[{\"name\":\"$1\",\"expired\":false}]}"; }
expect 1 "an unknown tool name" named pairs-ran-vale
expect 1 "two names in one artifact" named "pairs-ran-eslint tsc"


# The standing file, made from the rule lines: one small rule for each branch of the derivation.
made=$work/made
mkdir -p "$made/book/base/x/rules" "$made/pairs"
# a_rule <number> <bindings> [<pairs>]: an active must rule x.b.<number>, with a pair folder.
a_rule() {
	mkdir -p "$made/pairs/x.b.$1/1"
	printf '{"id":"x.b.%s","status":"active","strength":"must","bindings":%s,"pairs":%s}\n' "$1" "$2" "${3:-[]}" \
		>>"$made/book/base/x/rules/a.jsonl"
}
grep_at() { printf '{"tool":"ast-grep","rung":1,"pair":1,"severity":"%s"}' "$1"; }
a_rule 1 "[$(grep_at error)]"
a_rule 2 '[{"tool":"ast-grep","rung":2,"pair":1}]'
a_rule 3 "[$(grep_at off)]"
a_rule 4 "[$(grep_at warning)]"
a_rule 5 "[$(grep_at info)]"
a_rule 6 '[{"tool":"ast-grep","rung":1,"severity":"error"}]'
a_rule 7 '[{"tool":"review","rung":6,"pair":1,"severity":"error"}]' '[{"number":1}]'
a_rule 8 '[{"tool":"review","rung":6,"pair":2,"severity":"error"}]' '[{"number":1}]'
a_rule 9 '[]'
a_rule 10 "[$(grep_at warning),$(grep_at error)]"
a_rule 11 '[{"tool":"eslint","rung":1,"pair":1,"severity":"error"}]'
a_rule 12 "[$(grep_at error)]"
a_rule 13 "[$(grep_at error)]"
rmdir "$made/pairs/x.b.13/1" "$made/pairs/x.b.13"
a_rule 15 '[{"tool":"review","rung":6,"pair":1,"severity":"off"}]' '[{"number":1}]'
echo '{"id":"x.b.14","status":"active","strength":"should"}' >>"$made/book/base/x/rules/a.jsonl"
printf 'x.b.%s\n' 1 2 10 >"$made/proven"
standing_of aaaa "$made/pairs" "$made/proven" "$made/book" >"$made/out.json"
# reads <number> <case> <filter of that rule's row>
reads() { expect 0 "$2" jq -e --arg id "x.b.$1" ".rules[] | select(.id == \$id) | $3" "$made/out.json"; }
reads 1 "an error check with a pair is enforced and ran" '.standing == "enforced" and .pairs == "ran"'
reads 2 "no severity counts as error" '.standing == "enforced"'
reads 3 "a binding that is off counts for nothing" '.standing == "planned" and .marks == []'
reads 4 "a warning alone is planned, warns" '.standing == "planned" and .marks == ["warns"]'
reads 5 "info alone is planned, warns" '.standing == "planned" and .marks == ["warns"]'
reads 6 "a check with no pair is planned" '.standing == "planned"'
reads 7 "a review binding with its pair is reviewed" '.standing == "reviewed" and .question'
reads 8 "a review binding whose pair the rule lacks is planned" '.standing == "planned"'
reads 9 "no binding is planned" '.standing == "planned" and .question == false'
reads 10 "a warning beside an error is enforced" '.standing == "enforced" and .marks == null'
reads 11 "another tool is left for later, by name" '.pairs == "later" and .tools == ["eslint"]'
reads 12 "an ast-grep rule not proven did not run" '.pairs == "skipped"'
reads 13 "a rule with no pair folder has no pair" '.pairs == "none"'
reads 15 "a review binding that is off gives no review and no question" '.standing == "planned" and .question == false'
expect 0 "a should rule has no row" jq -e '[.rules[].id] | index("x.b.14") == null' "$made/out.json"
# A tool the record of the pairs names has run.
standing_of aaaa "$made/pairs" "$made/proven" "$made/book" "eslint" >"$made/told.json"
told() { expect 0 "$2" jq -e --arg id "x.b.$1" ".rules[] | select(.id == \$id) | $3" "$made/told.json"; }
told 11 "a named tool's pair ran" '.pairs == "ran"'
told 12 "ast-grep not named and not proven did not run" '.pairs == "skipped"'
standing_of aaaa "$made/pairs" "$made/proven" "$made/book" "ast-grep eslint" >"$made/told.json"
told 12 "ast-grep named by the record ran" '.pairs == "ran"'

expect 0 "the count of a book with held rules" held_count "$made/out.json" "made"
says 'made: 14 active must rules: 4 held, 7 planned, 1 reviewed, 2 with a check whose pair is missing or did not run' "$work/said"
jq '.rules |= map(select(.standing != "enforced"))' "$made/out.json" >"$made/none-held.json"
expect 1 "a book in which no rule reads as held" held_count "$made/none-held.json" "made"
says "no active must rule reads as held"

# The real book: one rule that reads as held, then its check taken away, then only warning.
# book_copy <folder>: what the gate reads of this tree's book.
book_copy() {
	mkdir -p "$1"
	cp -R rulebook "$1/rulebook"
}
# real <folder> <out>: its standing, with what provable ast-grep names taken as proven, as in ci.yml.
real() {
	(cd "$1" && . "$OLDPWD/.github/ci/prove.sh" && provable ast-grep >proven &&
		standing_of aaaa rulebook/pairs proven rulebook) >"$2"
}
book_copy "$work/real"
real "$work/real" "$work/real.json"
# A rule that one ast-grep binding alone holds.
held=$(cat rulebook/*/*/rules/*.jsonl | jq -r --slurpfile s "$work/real.json" '
	(INDEX($s[0].rules[]; .id)) as $st
	| select($st[.id].pairs == "ran" and ([.bindings[] | select(.rung < 6)] | length) == 1) | .id' | head -n 1)
echo "rule-gate: a rule of the real book that reads as held: ${held:?}"
# spoiled <name> <jq filter of that rule>: compare against this tree, with the rule spoiled in a copy.
spoiled() {
	local now=$work/real-$1 file
	book_copy "$now"
	for file in "$now"/rulebook/*/*/rules/*.jsonl; do
		edit "$file" "if .id == \"$held\" then $2 else . end"
	done
	real "$now" "$now.json"
	rules_held compare 2026-12-24 aaaa "$now/rulebook" "$now.json" .github/ci/unheld-rules.jsonl \
		rulebook "$work/real.json" .github/ci/unheld-rules.jsonl
}
expect 0 "the real book against itself" spoiled same .
expect 1 "a real check taken away" spoiled taken '.bindings |= map(select(.rung == 6))'
says "::error::$held:"
expect 1 "a real check lowered to warning" spoiled lowered '.bindings |= map(if .rung < 6 then .severity = "warning" else . end)'
says "$held: planned, warns"

before=$work/empty
mkdir "$before"
held_case 1 refuse "cannot read the rules of" "a previous release that cannot be read" true
