#!/usr/bin/env bash
# Tries rules-held.sh over a small repository of its own, with a stand-in for gragas, the installs and ESLint,
# each answering from files the commit holds. It needs bash, git, jq and tar, no network, and writes only below
# its own temporary folder. release-checks-test.sh starts it. Run from the repository's root.
set -euo pipefail
. .github/ci/rules-held.sh

top=$(mktemp -d "${TMPDIR:-/tmp}/rules-held-test.XXXXXX")
export RUNNER_TEMP=$top

build_engine() { :; }
# No proof run yet: every rule stands as planned until prove is asked.
ready() { echo '["none"]' >"$1/ids"; }
preset_of() { [ ! -f "$1/clone/fix/dirties" ] || : >"$1/clone/left-behind"; }
eslint_run() { cp "$1/clone/fix/lines.jsonl" "$2"; }
fix_exit() { if [ -f "$1/clone/fix/$2" ]; then return "$(cat "$1/clone/fix/$2")"; fi; }
# not_ready <side folder> <rule>...: as prove does, ends 4 where no named rule has a binding of a tool it serves.
not_ready() {
	local side=$1
	shift
	[ "$#" = 0 ] || jq -es 'any(.[]; (.id as $id | any($ARGS.positional[]; . == $id))
		and any(.bindings[]; .tool != "eslint"))' "$side/clone/rulebook/x/y/rules/a.jsonl" --args "$@" >/dev/null || return 4
}
# The stand-in's prove --json is built from the engine's type names (gragas internal/core/api: Result, whose
# "data" holds a ProofReport), not kept from a real run.
# gr: the proof keeps the rules it was asked for, and a rule it was not asked for stands as planned, as one
# with no grid does.
gr() {
	local side=$1 fix=$1/clone/fix
	shift
	case "$1 ${*: -1}" in
	prove*--apply)
		shift
		local ids=()
		while [ "$1" != --level ]; do ids+=("$1") && shift; done
		echo "${side##*/}: ${ids[*]:-every rule}" >>"$top/asked"
		not_ready "$side" "${ids[@]}" || return
		jq -n '$ARGS.positional' --args "${ids[@]}" >"$side/ids"
		fix_exit "$side" apply.exit
		;;
	prove*--json)
		jq -n --slurpfile ids "$side/ids" --slurpfile cells "$fix/cells.jsonl" --slurpfile report "$fix/report.json" \
			'{schema: 1, command: "prove", ended: "done",
				data: ($report[0] + {cells: [$cells[] | select($ids[0] == [] or (.rule as $r | any($ids[0][]; . == $r)))]})}' \
			>"$side/answer"
		if [ -f "$fix/shape.jq" ]; then jq -f "$fix/shape.jq" "$side/answer"; else cat "$side/answer"; fi
		fix_exit "$side" json.exit
		;;
	query*)
		# gragas cuts a long answer unless the guard is raised.
		if [[ " $* " != *" --size-guard 1000000 "* ]]; then
			echo '{"word":"done","rows":[],"cut":{"total":1214}}'
			return
		fi
		case ${*: -1} in
		*count*) jq -n --slurpfile rows "$fix/rows.jsonl" '{word: "done", rows: [[$rows | length]]}' ;;
		*bindings*) echo '{"word":"done","rows":[]}' ;;
		*)
			jq -n --slurpfile rows "$fix/rows.jsonl" --slurpfile ids "$side/ids" --slurpfile doc "$fix/doc.json" '
				["rule_id", "status", "strength", "standing", "is_trial", "is_blocked", "is_unproven", "is_warns"] as $c
				| {word: "done", columns: $c, rows: [$rows[] | . as $row
					| (if $ids[0] == [] or any($ids[0][]; . == $row.rule_id) then . else .standing = "planned" end)
					| [.[$c[]]]]} + $doc[0]'
			;;
		esac
		;;
	esac
}

# rule <id> <bindings>: one active must rule of the book.
rule() { printf '{"id":"%s","status":"active","strength":"must","bindings":%s}\n' "$1" "$2"; }
# row <id> <standing> [<warns>]: what the engine says of it.
row() {
	printf '{"rule_id":"%s","status":"active","strength":"must","standing":"%s","is_trial":0,"is_blocked":0,"is_unproven":0,"is_warns":%s}\n' \
		"$1" "$2" "${3:-0}"
}
lint='{"tool":"golangci-lint","target":"source","entry":"forbidigo","severity":"error","rung":2,"pair":1}'
es='{"tool":"eslint","target":"source","entry":"no-var","severity":"error","rung":2,"pair":1}'
named='{"tool":"eslint","target":"source","entry":"check-file/filename-naming-convention","severity":"error","rung":2}'
cell='{"rule":"x.a.1","tool":"golangci-lint","entry":"golangci-lint source: forbidigo","result":"pass"}'
line='{"rule":"x.a.2","entry":"no-var","pair":1,"result":"pass"}'
case_line='{"rule":"code.naming.2","entry":"check-file/filename-naming-convention","pair":"case","result":"pass"}'
cases_line='{"cases":[{"rule":"code.naming.2","entry":"check-file/filename-naming-convention"}]}'

# lay: the base commit. x.a.1 is held by prove, x.a.2 by an ESLint pair, code.naming.2 by a case by name, and
# x.a.3 by nothing, before and after.
lay() {
	mkdir -p .github/ci fix rulebook/x/y/rules
	: >.github/ci/unheld-rules.jsonl
	{
		rule x.a.1 "[$lint]"
		rule x.a.2 "[$es]"
		rule code.naming.2 "[$named]"
		rule x.a.3 '[]'
	} >rulebook/x/y/rules/a.jsonl
	: >rulebook/decisions.jsonl
	echo '{"review_days":90}' >rulebook/rulebook.json
	{
		row x.a.1 enforced
		row x.a.2 planned
		row code.naming.2 planned
		row x.a.3 planned
	} >fix/rows.jsonl
	echo "$cell" >fix/cells.jsonl
	printf '%s\n' "$cases_line" "$line" "$case_line" >fix/lines.jsonl
	echo '{"planned":null,"unserved":["eslint"]}' >fix/report.json
	echo '{}' >fix/doc.json
}

cases=0
# held_case <0 or 1> <what it must say> <name> <command that changes HEAD, run in the repository>
# base_too, set for one case, is a command that changes the base as well.
base_too=
held_case() {
	local want=$1 says=$2 name=$3 repo got=0
	cases=$((cases + 1))
	repo=$top/repo-$cases
	shift 3
	git init -q -b main "$repo"
	(
		cd "$repo"
		git config user.name test
		git config user.email test@example.invalid
		git config commit.gpgsign false
		lay
		${base_too:-true}
		git add -A
		git commit -q -m base
		git switch -q --create change
		"$@"
		git add -A
		git commit -q --allow-empty -m change
	)
	: >"$top/asked"
	(cd "$repo" && held compare main) >"$top/said" 2>&1 || got=1
	base_too=
	if [ "$got" != "$want" ] || ! grep -q -F -- "$says" "$top/said"; then
		cat "$top/said"
		echo "::error::rules-held: case '$name' returned $got, wanted $want and '$says'"
		exit 1
	fi
	echo "rules-held: ok: $name"
}
# asked <line>: what the last case asked gragas to prove.
asked() {
	if ! grep -q -x -F -- "$1" "$top/asked"; then
		cat "$top/asked"
		echo "::error::rules-held: the proof was not asked as '$1'"
		exit 1
	fi
	echo "rules-held: ok: asked $1"
}
# edit <file> <jq filter>
edit() { jq -c "$2" "$1" >"$1.new" && mv "$1.new" "$1"; }
report() { edit fix/report.json "$1"; }
bindings() { edit rulebook/x/y/rules/a.jsonl "if .id == \"$1\" then .bindings = $2 else . end"; }
says_line() { echo "$1" >>fix/lines.jsonl; }
put() { echo "$2" >"$1"; }
warned_only() {
	bindings x.a.1 "[$lint | .severity = \"warning\"]"
	edit fix/rows.jsonl 'if .rule_id == "x.a.1" then .is_warns = 1 else . end'
}

held_case 0 "read at the head: 1 cells of prove, 2 lines of ESLint" "nothing changed" true
asked "head: every rule"
[ "$(wc -l <"$top/asked")" = 1 ] || { echo "::error::rules-held: a base with nothing to prove was proven"; exit 1; }
held_case 1 "x.a.1: its pair did not run" "a pair that fails at HEAD" edit fix/cells.jsonl '.result = "fail"'
asked "base: x.a.1"
gone='at the head, did not run: x.a.1: golangci-lint forbidigo'
held_case 1 "$gone, its tool is not served" "a tool that is not served" report '.unserved += ["golangci-lint"]'
held_case 1 "$gone" "a tool that was not run" report '.not_run = [{tool: "golangci-lint", reason: "r"}]'
held_case 1 "$gone" "a cell that was not run" edit fix/cells.jsonl '.result = "not_run"'
unserved_both() { report '.unserved += ["golangci-lint"]'; }
base_too=unserved_both
held_case 1 "$gone" "a tool that ran on neither side" true
base_too=unserved_both
held_case 1 "at the base, did not run: x.a.1: golangci-lint" "a tool that did not run at the base alone" \
	eval 'report ".unserved -= [\"golangci-lint\"]" && edit fix/cells.jsonl ".result = \"fail\""'
base_too=unserved_both
held_case 0 "read at the head" "a change that mends a rule the base could not run" report '.unserved -= ["golangci-lint"]'
unproved() { put fix/lines.jsonl "$cases_line"$'\n'"${line/pass/not proved}"$'\n'"$case_line"; }
base_too=unproved
held_case 1 "at the head, did not run: x.a.2: eslint no-var" "an ESLint pair not proved on either side" true
held_case 1 "planned is not empty" "a case still planned" report '.planned = [{}]'
held_case 1 "of another shape" "a proof with no data" put fix/shape.jq 'del(.data)'
held_case 1 "of another shape" "a proof with no planned" put fix/shape.jq 'del(.data.planned)'
held_case 0 "read at the head" "a proof with every tool served" report '.unserved = null'
lint_red() { put fix/lines.jsonl "$cases_line"$'\n'"${line/pass/red}"$'\n'"$case_line"; }
held_case 1 "x.a.2: planned: no check" "a base list with an ESLint rule alone" lint_red
! grep -q '^base:' "$top/asked" || { echo "::error::rules-held: prove was asked for ESLint's rule alone"; exit 1; }
held_case 1 "code.naming.2: eslint check-file/filename-naming-convention, it has neither" "a case by name taken out" \
	put fix/lines.jsonl '{"cases":[]}'$'\n'"$line"
held_case 1 "at the head, did not run: x.a.2: eslint no-var" "an ESLint pair with no line" put fix/lines.jsonl "$cases_line"$'\n'"$case_line"
held_case 1 "x.a.2: planned: no check" "one key twice, one of them red" says_line "${line/pass/red}"
held_case 1 "code.naming.2: planned: no check" "a case by name that fails" \
	put fix/lines.jsonl "$cases_line"$'\n'"$line"$'\n'"${case_line/pass/red}"
held_case 0 "no pair: x.a.1: tsc strict" "an error binding with no pair beside a paired one" \
	bindings x.a.1 "[$lint, {tool: \"tsc\", target: \"source\", entry: \"strict\", severity: \"error\", rung: 2}]"
held_case 1 "no one line of cases" "no line of cases" put fix/lines.jsonl "$line"
held_case 1 "are not JSON lines" "a line that is not JSON" says_line 'not json'
no_cell() { bindings x.a.1 '[]' && put fix/cells.jsonl ''; }
held_case 1 "read no cell or no line" "no cell at HEAD" no_cell
held_case 1 "x.a.1: planned, warns: no check" "a rule that now only warns" warned_only
new_rule() {
	rule x.a.4 '[]' >>rulebook/x/y/rules/a.jsonl
	row x.a.4 planned >>fix/rows.jsonl
}
held_case 1 "x.a.4: planned: no check" "a new must rule with no check" new_rule
held_case 1 "gragas prove --apply ended 2" "a proof that could not run" put fix/apply.exit 2
held_case 1 "gragas prove --json ended 2" "a report that could not be read" put fix/json.exit 2
held_case 0 "read at the head" "a failed pair's exit and findings" put fix/json.exit 6
held_case 1 "no whole answer" "a query that was cut" put fix/doc.json '{"cut":{"total":9}}'
held_case 1 "the engine is too old" "an engine with no is_warns" put fix/doc.json '{"columns":["rule_id"]}'
held_case 1 "not one row for each rule" "a rule the engine left out" edit fix/rows.jsonl 'select(.rule_id != "x.a.3")'
held_case 1 "is not clean" "a release that leaves a file" put fix/dirties yes
held_case 1 "HEAD is its own base" "nothing to compare" git switch -q main
no_list() { rm .github/ci/unheld-rules.jsonl; }
base_too=no_list
held_case 0 "so an empty one stands for the base's" "the change that lays the list" eval ': >.github/ci/unheld-rules.jsonl'
base_too=no_list
held_case 1 "the list before is absent or cannot be read" "a first list that names a rule" put .github/ci/unheld-rules.jsonl '{"rule":"x.a.3"}'
echo "rules-held: $cases cases"
