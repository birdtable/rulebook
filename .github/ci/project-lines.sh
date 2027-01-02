#!/usr/bin/env bash
# Whether gragas takes five lines a project can write in its own pin, and whether each tool then judges by them: a
# made-up Go and TypeScript service, set up by the gragas tools.yaml pins on the rulebook this commit holds. Each case
# in project-lines/ has its line, a bad and a good example. Both are judged by the tool's own command without the line
# and then with that line alone, and at the end the five lines stand in one pin. A project without Go is tried too. It
# approves plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/project-lines.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard project-lines.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/prove.sh
. .github/ci/pins.sh

# case | where the example stands | the entry | what the bad example gives without the line, as <end code> <word entry>
# or 0 none | the placed config | the tool's command, {} for the example's path
cases='eslint|src/bill.ts|import-x/no-extraneous-dependencies|0 none|.gragas/presets/eslint|node_modules/.bin/eslint --format json {}
permissions|.github/workflows/nightly.yml|supply-workflows-3-top-level|0 none|.gragas/presets/ast-grep/rules.yml|ast-grep scan --no-ignore hidden {}
script-version|scripts/scan.sh|supply-provenance-7-loose-version-script|0 none|.gragas/presets/ast-grep/rules.yml|ast-grep scan --no-ignore hidden {}
runner|.github/workflows/nightly.yml|supply-workflows-9-declared|0 none|.gragas/presets/ast-grep/rules.yml|ast-grep scan --no-ignore hidden {}
go-module|go.mod|supply.install.13|0 none|.gragas/presets/conftest|sh .gragas/presets/conftest/run.sh'
# The line of go-module is the mark the rule on indirect modules asks for. Its policy ends the run red on trial too, so a
# project without the mark has to be green on the same bad example.

# heard <case> <file of the tool's answer> <entry>: "error <entry>" or "warning <entry>" where the answer names the
# entry, and none where it does not. Conftest's answer holds no severity, so its word is the one its deny rule gives.
heard() {
	case $1 in
	eslint) jq -r --arg rule "$3" '[.[].messages[] | select(.ruleId == $rule) | .severity] | max
		| if . == 2 then "error \($rule)" elif . == 1 then "warning \($rule)" else "none" end' "$2" 2>/dev/null || echo unread ;;
	go-module) if grep -q -F "$3: " "$2"; then echo "error $3"; else echo none; fi ;;
	*) grep -o -E '^(error|warning)\[[A-Za-z0-9-]+\]' "$2" | tr '[' ' ' | tr -d ']' | grep -E " $3\$" | LC_ALL=C sort -u | head -n 1 | grep . || echo none ;;
	esac
}
# The plants: another entry's finding is not this one's, and an answer that is no JSON is not a clean one.
planted=$(mktemp -d "${RUNNER_TEMP:?}/planted.XXXXXX")
printf 'error[a-b]: x\nwarning[c-d]: y\n' >"$planted/scan"
printf '[{"messages":[{"ruleId":"a/b","severity":1},{"ruleId":"a/c","severity":2}]}]' >"$planted/eslint"
printf 'FAIL - go.mod - main - supply.install.13: go.mod line 3\n' >"$planted/conftest"
[ "$(heard runner "$planted/scan" a-b),$(heard runner "$planted/scan" c-d),$(heard runner "$planted/scan" b)" = "error a-b,warning c-d,none" ] &&
	[ "$(heard eslint "$planted/eslint" a/b),$(heard eslint "$planted/eslint" a/d),$(heard eslint "$planted/scan" a/b)" = "warning a/b,none,unread" ] &&
	[ "$(heard go-module "$planted/conftest" supply.install.13),$(heard go-module "$planted/conftest" supply.install.1)" = "error supply.install.13,none" ] ||
	{ echo "::error::the planted findings were misread"; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:?}/lines.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
while IFS='|' read -r name _ entry before _; do
	step "$name-without-bad" "${before%% *}" "${before#* }" "no line, bad example"
	step "$name-without-good" 0 none "no line, good example"
	step "$name-placed" 0 - "gragas places the files with the line"
	step "$name-with-bad" 1 "error $entry" "with the line, bad example"
	step "$name-with-good" 0 none "with the line, good example"
done <<<"$cases"
step no-go 0 none "no line, and a project without Go"
step together 0 - "gragas places the files with the five lines in one pin"
step check any - "what gragas check says of the five lines"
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

# The rule on indirect Go modules is added and put on trial in this checkout by its own command file, and committed
# here, since a release is built from a commit. The checkout is thrown away with the runner, and nothing is pushed.
# Where that fails, the checkout goes back to the run's commit, and only what needs the rule is left out.
git config user.name "$GIT_AUTHOR_NAME"
git config user.email "$GIT_AUTHOR_EMAIL"
began_at=$(git rev-parse HEAD)
rule_added() {
	local part
	for part in add promote; do
		in_project "$root" "$work/home-book" env PATH="$work/build:$PATH" bash .github/ci/hosted/go-module-commits.sh "$part" </dev/null
		git add rulebook
		git commit -q -m "the rule on indirect Go modules, $part, in this run alone"
	done
	: >"$work/rule-added"
}
apart "adding the rule on indirect Go modules" rule_added
if [ ! -e "$work/rule-added" ]; then
	git reset -q --hard "$began_at"
	git clean -q -f -d -- rulebook
fi

rulebook_source
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
stamped "$work/stamped/gragas" ""
gragas=$work/stamped/gragas
fetch_tools

folder=$work/project
home=$work/home-project
mkdir -p "$folder/src" "$folder/scripts"
git -C "$folder" init -q -b main
printf 'node_modules/\n.gragas/made/\nall.json\nprod.json\n' >"$folder/.gitignore"
echo '{"name":"ledger","private":true,"type":"module"}' >"$folder/package.json"
echo 'export const answer = 42;' >"$folder/src/answer.ts"
cp .github/ci/project-lines/go-module/good.mod "$folder/go.mod"
printf 'package main\n\nfunc main() {}\n' >"$folder/main.go"
committed "$folder" empty
words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
	${hash:+--content-hash} ${hash:+"$hash"} --tags "part:go,part:ts,part:supply,kind:service" --publisher birdtable
	--installed gragas-rules)
release_package "$folder"
approve_release "$folder" "${words[@]}"
gg "$folder" init "${words[@]}" --apply
gg "$folder" fetch --apply
eslint_package "$folder"
add_plugins "$folder" ast-grep conftest eslint
gg "$folder" preset --apply
configure "$folder" ts
# Two made-up packages, put in place after npm's last run, which would take them out: one is listed for development
# alone, the other under dependencies.
for name in kit money; do
	mkdir -p "$folder/node_modules/@acme/$name"
	printf '{"name":"@acme/%s","version":"1.0.0","type":"module","exports":{"types":"./index.d.ts","default":"./index.js"}}\n' "$name" >"$folder/node_modules/@acme/$name/package.json"
	echo 'export const currency = "EUR";' >"$folder/node_modules/@acme/$name/index.js"
	echo 'export declare const currency: string;' >"$folder/node_modules/@acme/$name/index.d.ts"
done
jq '.devDependencies["@acme/kit"] = "1.0.0" | .dependencies["@acme/money"] = "1.0.0"' "$folder/package.json" >"$work/package.json"
cp "$work/package.json" "$folder/package.json"
committed "$folder" good
git -C "$folder" branch -f base

# written <case>...: the project as it was set up, with the lines of those cases in its pin.
written() {
	local name
	git -C "$folder" reset -q --hard base
	git -C "$folder" clean -q -f -d
	for name in "$@"; do
		jq --slurpfile line "$root/.github/ci/project-lines/$name/line.json" '$line[0] as $l
			| (if $l.places then .rulebooks[0].places = ((.rulebooks[0].places // {}) + $l.places) else . end)
			| (if $l.change then .change = ((.change // []) + $l.change) else . end)
			| (if $l.tags then .tags += $l.tags else . end)' "$folder/.gragas/pin.json" >"$work/pin.json"
		cp "$work/pin.json" "$folder/.gragas/pin.json"
	done
}

# ran <case> <without|with> <file for the answer> <command>...: runs the tool over the project, and sets code and note.
# gragas places no file of Conftest where no rule for it binds the project. Without the line that is the answer, and the
# note says it. With the line a missing script ends 127, which is no finding.
ran() {
	local name=$1 when=$2 out=$3
	shift 3
	code=0
	note=
	if [ "$name-$when" = go-module-without ] && [ ! -e "$folder/.gragas/presets/conftest" ]; then
		note="gragas placed no file of Conftest"
		: >"$out"
		: >"$out.err"
		return
	fi
	in_project "$folder" "$home" "$@" >"$out" 2>"$out.err" </dev/null || code=$?
}

# tried <case> <without|with> <where> <entry> <command>: both examples, each tracked while it is judged, since
# Conftest's script asks git for the files.
tried() {
	local name=$1 when=$2 at=$3 entry=$4 side out run
	read -r -a run <<<"${5//\{\}/$at}"
	for side in bad good; do
		out=$work/$name-$when-$side.txt
		mkdir -p "$(dirname "$folder/$at")"
		cp "$root/.github/ci/project-lines/$name/$side.${at##*.}" "$folder/$at"
		git -C "$folder" add -- "$at"
		ran "$name" "$when" "$out" "${run[@]}"
		echo "--- $name $when the line, $side example: ended $code${note:+, $note}"
		cat "$out" "$out.err"
		got "$name-$when-$side" "$code" "$(heard "$name" "$out" "$entry")" "$note"
		git -C "$folder" reset -q --hard
	done
}

# left_out <why> <step>...: steps that were not tried, and why. The table is red for them.
left_out() {
	local why=$1 id
	shift
	for id in "$@"; do got "$id" "not tried" - "$why"; done
}

# one_case <case> <where> <entry> <config> <command>: both examples without the line, and with it.
one_case() {
	local name=$1 at=$2 entry=$3 config=$4 command=$5
	written
	tried "$name" without "$at" "$entry" "$command"
	if [ "$name" = go-module ] && [ ! -e "$work/rule-added" ]; then
		left_out "the rule was not added" "$name-placed" "$name-with-bad" "$name-with-good"
		return
	fi
	written "$name"
	echo "the line of $name:"
	jq -c . ".github/ci/project-lines/$name/line.json"
	code=0
	gg "$folder" preset --apply || code=$?
	got "$name-placed" "$code" -
	if [ "$code" != 0 ]; then
		left_out "gragas did not place the files" "$name-with-bad" "$name-with-good"
		return
	fi
	echo "what the line changed in $config:"
	git -C "$folder" diff --stat -- .gragas/presets
	# head ends before a long difference does, which is no fault.
	git -C "$folder" diff -- "$config" | head -n 200 || true
	committed "$folder" "the line of $name"
	tried "$name" with "$at" "$entry" "$command"
}
while IFS='|' read -r -u 3 name at entry _ config run; do
	apart "the case $name" one_case "$name" "$at" "$entry" "$config" "$run"
done 3<<<"$cases"

# The same project without Go: its tag, its module file and its program are gone, and the other rules stay.
without_go() {
	written
	jq -e 'if .tags | index("part:go") then .tags -= ["part:go"] else error("the pin names no part:go") end' "$folder/.gragas/pin.json" >"$work/pin.json"
	cp "$work/pin.json" "$folder/.gragas/pin.json"
	git -C "$folder" rm -q go.mod main.go
	gg "$folder" preset --apply
	committed "$folder" "no Go"
	ran go-module without "$work/no-go.txt" sh .gragas/presets/conftest/run.sh
	echo "--- a project without Go: ended $code${note:+, $note}"
	cat "$work/no-go.txt" "$work/no-go.txt.err"
	got no-go "$code" "$(heard go-module "$work/no-go.txt" supply.install.13)" "$note"
}
apart "the project without Go" without_go

# The five lines in one pin, and what check says of them.
all_lines() {
	local names=() name
	if [ ! -e "$work/rule-added" ]; then
		left_out "the rule was not added" together check
		return
	fi
	while IFS='|' read -r name _; do names+=("$name"); done <<<"$cases"
	written "${names[@]}"
	code=0
	gg "$folder" preset --apply || code=$?
	got together "$code" -
	if [ "$code" != 0 ]; then
		left_out "gragas did not place the files" check
		return
	fi
	committed "$folder" "the five lines"
	judged "$folder"
	echo "what check says of the rules the lines name:"
	jq -r '(.findings[]?, .not_checked[]?) | select(tostring | test("supply\\.(install\\.(8|13)|workflows\\.[39]|provenance\\.7)\\b")) | tojson' "$work/check.json" || true
	got check "$code" - "the rows are in the log"
}
apart "the five lines together" all_lines
