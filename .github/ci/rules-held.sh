#!/usr/bin/env bash
# usage, from the repository's root: bash .github/ci/rules-held.sh compare <base branch, as origin/main>
#
# Holds a change to the count of the active must rules that no check holds: red only for what is worse than at
# the merge base with that branch. The judging is rules_held of release-checks.sh; this script reads what it
# judges, once at HEAD and once at the base, each in a clone of its own:
#
# - the standing of every rule, from gragas query;
# - which example pairs ran and passed, from gragas prove, and for ESLint, which prove does not run, from
#   pairs-tools/eslint.mjs over the preset of a release built from that clone;
# - which rules have a review question, from gragas query.
#
# This script, eslint.mjs and gragas are HEAD's. The book, the plugin lock, tools.yaml and the preset are those
# of the commit they are read for. A tool that did not run counts as a pair that did not run, never as a pass.
# At the base only the rules unheld at HEAD are proven: the others cannot be worse there.
#
# It approves plugins, so it runs on a hosted runner alone. rules-held-test.sh tries it with a stand-in for
# gragas, the installs and ESLint.
set -euo pipefail
. .github/ci/release-checks.sh

# stop <why>: the whole run is red.
stop() {
	echo "::error::$1"
	exit 1
}

# build_engine: HEAD's gragas, for both clones.
build_engine() {
	bash .github/ci/gragas-build.sh "$work/engine"
}

# gr <side folder> <gragas arguments>: gragas inside that side's clone, with that side's home and tools.
gr() {
	local side=$1
	shift
	(cd "$side/clone" && env -i HOME="$side/home" PATH="$side/bin:$(cat "$side/goroot")/bin:/usr/bin:/bin" \
		GRAGAS_GIT="$(command -v git)" GOTOOLCHAIN=local GOWORK=off "$work/engine/gragas" "$@")
}

# preset_of <side folder>: a release built from that clone, by that clone's own scripts, into <side>/release.
preset_of() {
	(cd "$1/clone" && bash .github/ci/release.sh folder "$1/release")
}

# ready <side folder>: the tools that clone's files pin, a settings file naming them and its plugins approved.
# The versions, checksums and lock files are the clone's; the steps are this checkout's, as prove-*.sh do them.
ready() {
	local side=$1 clone=$1/clone here=$PWD
	mkdir "$side/home" "$side/bin" "$side/tools" "$side/tools/ast-grep" "$side/tools/node"
	(
		cd "$clone"
		. "$here/.github/ci/pins.sh"
		. "$here/.github/ci/golangci-lint.sh"
		go_want=$(pin go)
		GOTOOLCHAIN="go$go_want" go env GOROOT >"$side/goroot"
		pinned_node "$side/tools"
		install -m 755 "$(command -v node)" "$side/bin/node"

		cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$side/tools/ast-grep/"
		npm ci --prefix "$side/tools/ast-grep" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
		astgrep=$side/tools/ast-grep/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
		read -r _ astgrep_version < <("$astgrep" --version)

		golangci_lint "$side/tools"

		cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json "$side/tools/node/"
		npm ci --prefix "$side/tools/node" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
		tsc=$side/tools/node/node_modules/typescript/bin/tsc
		read -r _ tsc_version < <(node "$tsc" --version)

		mkdir -p "$side/home/.config/gragas"
		# gragas ignores settings that a group or another account can write.
		umask 022
		printf "version: 1\nprograms:\n  git: %s\ntool-paths:\n  '%s':\n    ast-grep@%s: '%s'\n    golangci-lint@%s: '%s'\n    tsc@%s: '%s'\n" \
			"$(command -v git)" "$clone" "$astgrep_version" "$astgrep" "$lint_version" "$side/tools/golangci-lint" \
			"$tsc_version" "$tsc" >"$side/home/.config/gragas/settings.yaml"
	)
	local pins ref digest
	pins=$(lock_pins "$clone" folder) || stop "not every locked plugin is pinned"
	while read -r ref digest; do
		echo "--- approving $ref $digest"
		gr "$side" plugin approve "$ref" --digest "$digest" --apply </dev/null
	done <<<"$pins"
	gr "$side" plugin list
}

# eslint_run <side folder> <lines file>: every ESLint pair of that clone, one JSON line each into the file.
eslint_run() {
	local side=$1 lines=$2 code=0
	cp .github/ci/pairs-tools/eslint.mjs "$side/release/presets/eslint/eslint.config.js" "$side/tools/node/"
	PAIRS_LINES=$lines "$side/bin/node" "$side/tools/node/eslint.mjs" "$side/tools/node/eslint.config.js" \
		"$side/eslint" "$side/clone" || code=$?
	# 1 is a red pair, which its own line says.
	[ "$code" -le 1 ] || stop "eslint.mjs ended $code"
}

# query <side folder> <SELECT> <out>
query() {
	gr "$1" query --json "$2" >"$3" || stop "gragas query failed: $2"
}

# gather <side folder> <sha> <rule>...: a clone at that commit, clean until the proof; then prove.json,
# lines.jsonl and the queries' answers in <side>. No rule named after the sha means every rule; the one word
# "none" means no proof and no ESLint.
gather() {
	local side=$1 sha=$2 code=0
	shift 2
	mkdir "$side"
	git clone -q "$PWD" "$side/clone"
	git -C "$side/clone" checkout -q --detach "$sha"
	git -C "$side/clone" update-ref refs/remotes/origin/main "$(git rev-parse "$base_ref")"
	: >"$side/prove.json"
	: >"$side/lines.jsonl"
	local proving=yes
	[ "${1:-}" != none ] || proving=
	[ -z "$proving" ] || preset_of "$side"
	[ -z "$(git -C "$side/clone" status --porcelain)" ] || stop "the clone of $sha is not clean"
	ready "$side"
	# A grid that was there before the proof must not stand for one.
	rm -f "$side/clone/rulebook/proof/grid.json"
	if [ -n "$proving" ]; then
		echo "--- gragas prove at $sha: ${*:-every rule}"
		gr "$side" prove "$@" --level isolated --apply || code=$?
		# 1 is a pair that failed, which its cell says.
		[ "$code" -le 1 ] || stop "gragas prove --apply ended $code"
		code=0
		gr "$side" prove "$@" --level isolated --json >"$side/prove.json" || code=$?
		case $code in 0 | 1 | 6) ;; *) stop "gragas prove --json ended $code" ;; esac
		jq -e '.planned == [] and (.cells | type == "array") and (.unserved | type == "array")' "$side/prove.json" >/dev/null ||
			stop "the proof at $sha is not whole: planned is not empty, or the answer is of another shape"
		eslint_run "$side" "$side/lines.jsonl"
	fi
	query "$side" 'SELECT rule_id, status, strength, standing, is_trial, is_blocked, is_unproven, is_warns FROM rule_standing ORDER BY rule_id' "$side/standing.query"
	query "$side" 'SELECT count(*) FROM rule_standing' "$side/count.query"
	query "$side" "SELECT rule_id FROM bindings WHERE rung = 6 AND severity <> 'off'" "$side/question.query"
}

# standing_of <book_of's file> <side folder> <tree> <cases file> <out>: the standing rules_held reads, and in
# "notes" what a reader has to be told. <cases file> holds eslint.mjs's cases by name, as {rule, entry}.
standing_of() {
	local book=$1 side=$2 tree=$3 cases=$4 out=$5
	jq -n --slurpfile book "$book" --slurpfile q "$side/standing.query" --slurpfile n "$side/count.query" \
		--slurpfile asked "$side/question.query" --slurpfile proof "$side/prove.json" \
		--slurpfile lines "$side/lines.jsonl" --slurpfile cases "$cases" --arg tree "$tree" '
	def yes: . == true or . == 1;
	def whole: .word == "done" and .cut == null and (.rows | type == "array");
	$book[0] as $b | $q[0] as $d
	| if ([$d, $n[0], $asked[0]] | all(. != null and whole)) | not then error("a query gave no whole answer") else . end
	| if $d.columns != ["rule_id", "status", "strength", "standing", "is_trial", "is_blocked", "is_unproven", "is_warns"]
		then error("the engine is too old: the query has other columns") else . end
	| [$d.rows[] | . as $r | [$d.columns, $r] | transpose | map({key: .[0], value: .[1]}) | from_entries] as $rows
	| if $n[0].rows[0][0] != ($rows | length) or ($rows | map(.rule_id) | sort) != ($b.rules | map(.id) | sort)
		then error("the standing has not one row for each rule of the book") else . end
	| INDEX($rows[]; .rule_id) as $st
	| [$asked[0].rows[][0]] as $questions
	| ($proof[0].cells // []) as $cells
	# ESLint answers by its own lines alone.
	| ([$proof[0].unserved[]?, $proof[0].not_run[]?.tool] | unique - ["eslint"]) as $dead
	| $cases[0] as $named
	| def pair_of($id): . as $x | .pair // (if .tool == "eslint" and any($named[]; .rule == $id and .entry == $x.entry)
		then "case" else null end);
	  def passed: length > 0 and all(.result == "pass");
	  def ran($id): . as $x | pair_of($id) as $pair
		| if .tool == "eslint" then [$lines[] | select(.rule == $id and .entry == $x.entry and .pair == $pair)] | passed
		  else (any($dead[]; . == $x.tool) | not)
			and ([$cells[] | select(.rule == $id and .tool == $x.tool and .entry == "\($x.tool) \($x.target): \($x.entry)")] | passed)
		  end;
	  [$b.rules[] | .id as $id | $st[$id] as $is
		| [.bindings[]? | select(.severity == "error" and .rung != 6)] as $errors
		| [$errors[] | select(pair_of($id) != null)] as $paired
		| ($is.standing == "enforced" and ($is.is_warns | yes) and $errors == []) as $warned
		| any($paired[]; .tool == "eslint" and ran($id)) as $linted
		| {id: $id,
		   standing: (if $warned then "planned"
			elif $linted and ($is.standing | IN("planned", "reviewed", "advisory")) and ($is.is_blocked | yes | not)
				then "enforced"
			else $is.standing end),
		   marks: [("trial", "blocked", "unproven", "warns") | select($is["is_" + .] | yes)],
		   pairs: (if $paired == [] then "none" elif all($paired[]; ran($id)) then "ran" else "skipped" end),
		   question: any($questions[]; . == $id),
		   notes: (if $is.status != "active" or $is.strength != "must" or $paired == [] then [] else
			[($errors[] | select(pair_of($id) == null) | "no pair: \($id): \(.tool) \(.entry)"),
			 ($paired[] | select(.tool as $t | any($dead[]; . == $t)) | "did not run: \($id): \(.tool) is not served")]
			end)}] as $rules
	| {tree: $tree, knows_warns: true, rules: [$rules[] | del(.notes)], notes: ([$rules[].notes[]] | unique)}' >"$out"
}

# held compare <base branch>
held() {
	[ "$#" = 2 ] && [ "$1" = compare ] || stop "usage: rules-held.sh compare <base branch>"
	base_ref=$2
	local head base today unheld_now ids=() side
	head=$(git rev-parse --verify HEAD) || stop "no HEAD"
	base=$(git merge-base HEAD "$base_ref") || stop "no merge base with $base_ref"
	[ "$base" != "$head" ] || stop "HEAD is its own base, so there is nothing to compare"
	today=$(date -u +%F)
	work=$(mktemp -d "${RUNNER_TEMP:?}/rules-held.XXXXXX")
	echo "comparing $head with $base, its merge base with $base_ref"
	build_engine

	gather "$work/head" "$head"
	# The cases by name are the first line eslint.mjs writes, whatever its slices do.
	jq -es 'map(select(has("cases"))) | if length == 1 then .[0].cases else error("no one line of cases") end' \
		"$work/head/lines.jsonl" >"$work/cases.json" || stop "ESLint's lines are not there or are not JSON lines"
	book_of "$work/head/clone/rulebook" "$work/head/book" || stop "read no rule at HEAD"
	standing_of "$work/head/book" "$work/head" "$(git rev-parse "$head^{tree}")" "$work/cases.json" "$work/head/standing.json" ||
		stop "no standing could be read at HEAD"
	unheld_now=$(unheld "$work/head/book" "$work/head/standing.json" "$work/head/clone/.github/ci/unheld-rules.jsonl" \
		"$today" "$(git rev-parse "$head^{tree}")") || stop "the rules at HEAD could not be judged"

	mkdir "$work/base-book"
	git archive "$base" rulebook | tar -x -C "$work/base-book" || stop "cannot read the rules of $base"
	book_of "$work/base-book/rulebook" "$work/base-book/book" || stop "read no rule at the base"
	mapfile -t ids < <(jq -r --arg unheld "$unheld_now" --slurpfile cases "$work/cases.json" '
		($unheld | split("\n") | map(split(":")[0])) as $u
		| .rules[] | .id as $id | select(any($u[]; . == $id))
		| select(any(.bindings[]?; . as $x | .severity == "error" and .rung != 6
			and (.pair != null or (.tool == "eslint" and any($cases[0][]; .rule == $id and .entry == $x.entry)))))
		| $id' "$work/base-book/book")
	[ "${#ids[@]}" != 0 ] || ids=(none)
	gather "$work/base" "$base" "${ids[@]}"
	standing_of "$work/base-book/book" "$work/base" "$(git rev-parse "$base^{tree}")" "$work/cases.json" "$work/base/standing.json" ||
		stop "no standing could be read at the base"

	local cells lines
	for side in head base; do
		cells=$(jq -s '[.[].cells[]?] | length' "$work/$side/prove.json")
		lines=$(jq -s '[.[] | select(has("result"))] | length' "$work/$side/lines.jsonl") || stop "ESLint's lines at the $side are not JSON lines"
		echo "read at the $side: $cells cells of prove, $lines lines of ESLint"
		[ "$side" != head ] || { [ "$cells" != 0 ] && [ "$lines" != 0 ]; } || stop "read no cell or no line at HEAD, so no pair ran"
		jq -r '.notes[]' "$work/$side/standing.json" | sed "s/^/at the $side, /"
	done

	rules_held compare "$today" "$(git rev-parse "$head^{tree}")" \
		"$work/head/clone/rulebook" "$work/head/standing.json" "$work/head/clone/.github/ci/unheld-rules.jsonl" \
		"$work/base/clone/rulebook" "$work/base/standing.json" "$work/base/clone/.github/ci/unheld-rules.jsonl"
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
	[ "${GITHUB_ACTIONS:-}" = true ] || stop "this approves plugins, so it runs on a hosted runner alone"
	held "$@"
fi
