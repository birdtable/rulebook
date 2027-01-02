#!/usr/bin/env bash
# Whether two edits of the data books hold where they are used: the entries that keep a storage client inside the
# store's folders, in TypeScript, TSX and JavaScript, and a rule that asks for the plan of a drop or a rename. First
# gragas proves every pair of both, and two planted sides show that it tells one side from another by name. Then a
# made-up service, set up by the gragas tools.yaml pins on the rulebook this commit holds, is judged by the tools' own
# commands: every side of every pair, before and after its pin names the store's folders, and with and without the mark
# of the plan rule. It approves plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/storage-and-plans.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard storage-and-plans.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/prove.sh
. .github/ci/pins.sh

storage_rules=(postgres.client.1 dynamodb.writes.1)
plan_sides=(good bad bad-2 bad-3 bad-4 bad-5 bad-6 bad-7 bad-8)
plan_path=migrations/0008_parcels.sql

# entries: each ast-grep entry of the two storage rules, as <rule>|<entry>|<pair>|<where the example stands>|<waits or
# always>. One that waits says nothing until the pin names its folders.
entries() {
	local rule
	for rule in "${storage_rules[@]}"; do
		jq -r --arg id "$rule" 'select(.id == $id) | .bindings[] | select(.tool == "ast-grep" and .pair != null)
			| [$id, .entry, .pair, .pair_path, (if .fills then "waits" else "always" end)] | join("|")' rulebook/data/*/rules/*.jsonl
	done
}
# sides <rule> <pair>: the files of that pair, good first and the bad ones by their number.
sides() {
	local file
	for file in "rulebook/pairs/$1/$2"/good.* "rulebook/pairs/$1/$2"/bad.*; do echo "${file##*/}"; done
	for file in "rulebook/pairs/$1/$2"/bad-*; do echo "${file##*/}"; done | sort -t - -k 2 -n
}

# heard <file of the tool's answer> <ast-grep entry, or plan>: "error <entry>" or "warning <entry>" where the answer
# names it, and none where it does not. Conftest's answer holds no severity: its word is the one a deny rule gives.
heard() {
	if [ "$2" = plan ]; then
		if grep -q -F -- "${plan_rule:?the id of the plan rule}: " "$1"; then echo "error plan"; else echo none; fi
		return
	fi
	grep -o -E '^(error|warning)\[[A-Za-z0-9-]+\]' "$1" | tr '[' ' ' | tr -d ']' | grep -E " $2\$" | LC_ALL=C sort -u | head -n 1 | grep . || echo none
}
# The plants: another entry's finding is not this one's.
planted=$(mktemp -d "${RUNNER_TEMP:?}/planted.XXXXXX")
printf 'error[a-b]: x\nwarning[c-d]: y\nerror[a-b-c]: z\n' >"$planted/scan"
printf 'FAIL - a.sql - main - a.b.1: a.sql line 3\n' >"$planted/conftest"
[ "$(heard "$planted/scan" a-b),$(heard "$planted/scan" c-d),$(heard "$planted/scan" b)" = "error a-b,warning c-d,none" ] &&
	[ "$(plan_rule=a.b.1 heard "$planted/conftest" plan),$(plan_rule=a.b.11 heard "$planted/conftest" plan)" = "error plan,none" ] ||
	{ echo "::error::the planted findings were misread"; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:?}/data.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
entries >"$work/entries"
[ "$(grep -c . "$work/entries")" = 8 ] || { echo "::error::the two storage rules have not the eight entries of this try"; exit 1; }
step plan-added 0 - "the rule on plans is added and put on trial, in this run alone"
while IFS='|' read -r rule entry pair at waits; do
	step "proved.$entry" pass - "gragas prove, pair $pair of $rule"
done <"$work/entries"
step proved.plan pass - "gragas prove, the pair of the rule on plans"
step planted.storage fail bad-7.ts "a good example in place of bad-7 of pair 1 of postgres.client.1"
step planted.plan fail bad-8.sql "a good example in place of bad-8 of the rule on plans"
while IFS='|' read -r rule entry pair at waits; do
	for side in $(sides "$rule" "$pair"); do
		red=(1 "error $entry")
		[ "${side%%.*}" != good ] || red=(0 none)
		if [ "$waits" = always ]; then
			step "$entry.${side%%.*}" "${red[@]}" "$side at $at, no folder named"
		else
			step "$entry.${side%%.*}.unnamed" 0 none "$side at $at, no folder named"
			step "$entry.${side%%.*}.named" "${red[@]}" "$side at $at, the store's folders named"
		fi
	done
	[ "$waits" = always ] || step "$entry.in-store" 0 none "bad in the store's own folder, the folders named"
done <"$work/entries"
step named-placed 0 - "gragas places the files with the store's folders named"
for side in "${plan_sides[@]}"; do step "plan.$side.unmarked" 0 none "$side.sql at $plan_path, no mark"; done
step marked-placed 0 - "gragas places the files with the mark"
for side in "${plan_sides[@]}"; do
	if [ "$side" = good ]; then red=(0 none); else red=(1 "error plan"); fi
	step "plan.$side.marked" "${red[@]}" "$side.sql at $plan_path, with the mark"
done
trap 'table || exit 1' EXIT

pinned_node "$work"
build_gragas "$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)"
source=$work/build/source

# apart <what> <command>...: runs one part in a shell of its own, so that its end leaves the others to run. A step it did
# not come to stands in the table as not run, and is red.
apart() {
	local what=$1 ended=0
	shift
	set +e
	(
		set -e
		"$@"
	)
	ended=$?
	set -e
	[ "$ended" = 0 ] || echo "::error::$what stopped early and ended $ended"
}

# left_out <why> <step>...: steps that were not tried, and why. The table is red for them.
left_out() {
	local why=$1 id
	shift
	for id in "$@"; do got "$id" "not tried" - "$why"; done
}

# The rule on plans is added and put on trial in this checkout by its own command file, and committed here, since a
# release is built from a commit. The checkout is thrown away with the runner, and nothing is pushed. Where that fails,
# the checkout goes back to the run's commit, and only what needs the rule is left out.
git config user.name "$GIT_AUTHOR_NAME"
git config user.email "$GIT_AUTHOR_EMAIL"
began_at=$(git rev-parse HEAD)
rule_added() {
	local part
	for part in add promote; do
		in_project "$root" "$work/home-book" env PATH="$work/build:$PATH" bash .github/ci/hosted/migration-plans.sh "$part" </dev/null
		git add rulebook
		git commit -q -m "the rule on plans, $part, in this run alone"
	done
	jq -er 'select(any(.bindings[]?; .tool == "conftest" and (.entry | endswith("_plan")))) | .id' rulebook/data/postgres/rules/migrations.jsonl >"$work/plan-rule"
	[ "$(grep -c . "$work/plan-rule")" = 1 ]
	: >"$work/rule-added"
}
apart "adding the rule on plans" rule_added
plan_rule=none-added
if [ -e "$work/rule-added" ]; then
	plan_rule=$(cat "$work/plan-rule")
	got plan-added 0 - "$plan_rule"
else
	got plan-added 1 -
	git reset -q --hard "$began_at"
	git clean -q -f -d -- rulebook
fi

# prove_named <file for its words> <file for its cells>: gragas prove over the rules of this try, in the clone. Its exit
# code speaks of every binding of the book, so it decides nothing here. The cells do.
prove_named() {
	local code=0
	rm -f rulebook/proof/grid.json
	timeout -k 10s 10m gragas prove "${proving[@]}" --level isolated --apply >"$1" 2>&1 || code=$?
	cat "$1"
	echo "gragas prove ${proving[*]}: exit $code"
	[ -s rulebook/proof/grid.json ] || { echo "::error::prove wrote no grid"; return 1; }
	gragas prove --show --json >"$2" || true
	jq -c '[.. | objects | .cells? // empty | .[]] | .[] | select(.result != "not run" or .reason != "")' "$2" | grep -F -e "${proving[0]}" -e "${proving[1]}" -e "$plan_rule" || true
}
# cell <file of cells> <rule> <entry>: the one result prove has for it.
cell() {
	jq -r --arg rule "$2" --arg entry "$3" '[.. | objects | .cells? // empty | .[] | select(.rule == $rule and (.entry | endswith(": " + $entry)))]
		| if length == 1 then .[0].result else "\(length) cells" end' "$1" 2>/dev/null || echo unread
}
# missed <file of prove's words> <side>: the side, where prove says that this one drew nothing, else none. gragas breaks
# its screen at a width, piped too, so the words are joined first.
missed() {
	if tr -s '[:space:]' ' ' <"$1" | grep -q -F -- "$2: the bad example drew nothing"; then echo "$2"; else echo none; fi
}

# proved: every pair of this try by gragas prove, in a clone of this checkout, so that the grid, the packages and the
# planted sides stay out of the release below. A cell passes only where its good side is clean and each bad one is red.
proved() {
	local rule entry pair at waits bin tool_version proving=("${storage_rules[@]}") plan_entry=${plan_rule//./_}_plan
	git clone -q . "$work/book"
	mkdir "$work/prove"
	cd -P "$work/book"
	bash .github/ci/prepare.sh now
	PATH="${RUNNER_TEMP:?}/gragas:$PATH"
	release_tool "$work/prove" conftest 'https://github.com/open-policy-agent/conftest/releases/download/v{v}/conftest_{v}_Linux_x86_64.tar.gz'
	# ast-grep as prove-ast-grep.sh installs it: from the lock, no install script run.
	cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$work/prove/"
	npm ci --prefix "$work/prove" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
	mkdir -p node_modules/@ast-grep
	cp -R "$work/prove/node_modules/@ast-grep/cli" node_modules/@ast-grep/
	bin=$work/prove/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
	read -r _ tool_version < <("$bin" --version)
	name_tool ast-grep "$tool_version" "$bin"
	[ ! -e "$work/rule-added" ] || proving+=("$plan_rule")

	prove_named "$work/prove.txt" "$work/cells.json"
	while IFS='|' read -r rule entry pair at waits; do
		got "proved.$entry" "$(cell "$work/cells.json" "$rule" "$entry")" - "$(sides "$rule" "$pair" | tr '\n' ' ')"
	done <"$work/entries"
	if [ -e "$work/rule-added" ]; then
		got proved.plan "$(cell "$work/cells.json" "$plan_rule" "$plan_entry")" - "$(sides "$plan_rule" 1 | tr '\n' ' ')"
	else
		left_out "the rule was not added" proved.plan planted.plan
	fi

	# The plants: a side that is no bad one must fail its cell, by its own name.
	cp rulebook/pairs/postgres.client.1/1/good.ts rulebook/pairs/postgres.client.1/1/bad-7.ts
	[ ! -e "$work/rule-added" ] || cp "rulebook/pairs/$plan_rule/1/good.sql" "rulebook/pairs/$plan_rule/1/bad-8.sql"
	git add rulebook/pairs
	git commit -q -m "two planted sides"
	prove_named "$work/planted.txt" "$work/planted.json"
	got planted.storage "$(cell "$work/planted.json" postgres.client.1 postgres-client-1-entry)" "$(missed "$work/planted.txt" bad-7.ts)"
	[ ! -e "$work/rule-added" ] || got planted.plan "$(cell "$work/planted.json" "$plan_rule" "$plan_entry")" "$(missed "$work/planted.txt" bad-8.sql)"
}
apart "proving the pairs" proved

rulebook_source
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
stamped "$work/stamped/gragas" ""
gragas=$work/stamped/gragas
fetch_tools

folder=$work/project
home=$work/home-project
mkdir -p "$folder/src"
git -C "$folder" init -q -b main
printf 'node_modules/\n.gragas/made/\nall.json\nprod.json\n' >"$folder/.gitignore"
echo '{"name":"parcels","private":true,"type":"module"}' >"$folder/package.json"
echo 'export const answer = 42;' >"$folder/src/answer.ts"
committed "$folder" empty
words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
	${hash:+--content-hash} ${hash:+"$hash"} --tags "part:ts,part:postgres,part:dynamodb,kind:service" --publisher birdtable
	--installed gragas-rules)
release_package "$folder"
approve_release "$folder" "${words[@]}"
gg "$folder" init "${words[@]}" --apply
gg "$folder" fetch --apply
eslint_package "$folder"
add_plugins "$folder" ast-grep conftest eslint
gg "$folder" preset --apply
configure "$folder" ts
committed "$folder" good
git -C "$folder" branch -f base

# tried <step> <example> <where> <entry, or plan> <command>...: the example, tracked while it is judged, since
# Conftest's script asks git for the files. gragas places no file of Conftest where no rule for it binds the project:
# without the mark that is the answer, and the note says it. With the mark a missing script ends 127, no finding.
tried() {
	local id=$1 example=$2 at=$3 entry=$4 out=$work/$1.txt note="" code=0
	shift 4
	mkdir -p "$(dirname "$folder/$at")"
	cp "$example" "$folder/$at"
	git -C "$folder" add -- "$at"
	if [ "$entry" = plan ] && [[ $id == *.unmarked ]] && [ ! -e "$folder/.gragas/presets/conftest" ]; then
		note="gragas placed no file of Conftest"
		: >"$out"
		: >"$out.err"
	else
		in_project "$folder" "$home" "$@" >"$out" 2>"$out.err" </dev/null || code=$?
	fi
	echo "--- $id: ended $code${note:+, $note}"
	cat "$out" "$out.err"
	got "$id" "$code" "$(heard "$out" "$entry")" "$note"
	git -C "$folder" reset -q --hard
}
scan=(ast-grep scan --no-ignore hidden)
plans=(sh .gragas/presets/conftest/run.sh)

# storage <unnamed|named>: every side of the entries that wait, and, with no folder named, of those that don't.
storage() {
	local rule entry pair at waits side id
	while IFS='|' read -r -u 3 rule entry pair at waits; do
		for side in $(sides "$rule" "$pair"); do
			id=$entry.${side%%.*}
			if [ "$waits" = waits ]; then id=$id.$1; elif [ "$1" = named ]; then continue; fi
			tried "$id" "rulebook/pairs/$rule/$pair/$side" "$at" "$entry" "${scan[@]}" "$at"
		done
		[ "$waits-$1" = waits-named ] || continue
		at=src/store/price.${at##*.}
		side=$(sides "$rule" "$pair" | grep '^bad\.')
		tried "$entry.in-store" "rulebook/pairs/$rule/$pair/$side" "$at" "$entry" "${scan[@]}" "$at"
	done 3<"$work/entries"
}
# plan_tried <unmarked|marked>: every side of the plan rule's pair.
plan_tried() {
	local side
	for side in "${plan_sides[@]}"; do
		if [ -e "$work/rule-added" ]; then
			tried "plan.$side.$1" "rulebook/pairs/$plan_rule/1/$side.sql" "$plan_path" plan "${plans[@]}"
		else
			left_out "the rule was not added" "plan.$side.$1"
		fi
	done
}
# with_line <step> <jq program>: the project as it was set up, with that change in its pin and the files placed again.
with_line() {
	local code=0
	git -C "$folder" reset -q --hard base
	git -C "$folder" clean -q -f -d
	jq "$2" "$folder/.gragas/pin.json" >"$work/pin.json"
	cp "$work/pin.json" "$folder/.gragas/pin.json"
	gg "$folder" preset --apply || code=$?
	got "$1" "$code" -
	[ "$code" = 0 ] || return 1
	git -C "$folder" diff --stat
	committed "$folder" "$1"
}
named() {
	with_line named-placed '.rulebooks[0].places = ((.rulebooks[0].places // {}) + {"postgres-store": ["src/store/**"], "dynamodb-store": ["src/store/**"]})'
	storage named
}
marked() {
	if [ ! -e "$work/rule-added" ]; then left_out "the rule was not added" marked-placed; plan_tried marked; return; fi
	with_line marked-placed '.tags += ["mark:migration-plans"]'
	plan_tried marked
}
apart "the storage entries with no folder named" storage unnamed
apart "the rule on plans without the mark" plan_tried unmarked
apart "the storage entries with the folders named" named
apart "the rule on plans with the mark" marked
