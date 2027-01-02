#!/usr/bin/env bash
# The marks npm-licences and pnpm-licences on a made-up project set up as a user would, on the committed book:
# supply.licences.7 binds a project that declares the first, supply.licences.8 one that declares the second, and
# neither binds another. The same bad files stand with the mark and without it, so the end 0 without it is not from
# files that are in order. The policies gragas placed are counted in every state.
#
# pnpm is the pinned one, and it makes its own list from packages it really installed: made-up archives of this run,
# taken from no registry. The day is the runner's own.
#
# It approves plugins, so it runs on a hosted runner alone.
# usage, from the repository's root: bash .github/ci/hosted-licences-sample.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-licences-sample.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

# In place of gragas-project.sh's own: the sample follows the part that holds the rules.
follow_words() { echo "--tags part:go,part:gates,part:supply,kind:cli"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/licences.XXXXXX")
root=$PWD
pairs=$root/rulebook/pairs
pinned_node "$work"
samples_setup
npm --prefix held/pnpm ci --ignore-scripts --no-audit --no-fund
export PATH="$root/held/pnpm/node_modules/@pnpm/exe.linux-x64:$PATH"

folder=$work/project
set_up "$folder" go conftest
home=$work/home-project
pin=$folder/.gragas/pin.json
cp "$pin" "$work/pin.before"
failed=0

# held <what> <is> <wanted>: prints both, and notes a difference without an end.
held() {
	echo "$1: $2, wanted $3"
	[ "$2" = "$3" ] || { echo "::error::$1: $2, wanted $3"; failed=1; }
}
# says <file> <words>: yes where the tool's answer holds them, its lines joined.
says() {
	if tr -s '[:space:]' ' ' <"$1" | grep -q -F -- "$2"; then echo yes; else echo no; fi
}
# The plants: words broken over two lines are found, and others are not.
printf 'one two\n  three\n' >"$work/planted"
held "a planted answer" "$(says "$work/planted" "two three") $(says "$work/planted" "two four")" "yes no"

# policies <rule's number>: how many policies of that rule gragas placed.
policies() {
	find "$folder/.gragas/presets" -name "supply_licences_$1_*.rego" -type f | wc -l | tr -d ' '
}
# state <name> <mark or none> <policies of .7 and .8>: the good project with that mark alone, and its presets.
state() {
	echo "== $1, mark: $2"
	git -C "$folder" reset -q --hard base
	if [ "$2" = none ]; then
		cp "$work/pin.before" "$pin"
	else
		jq --arg mark "mark:$2" '.tags += [$mark]' "$work/pin.before" >"$pin"
	fi
	jq -c '{tags}' "$pin"
	gg "$folder" preset --apply
	held "$1, policies of .7 and .8 placed" "$(policies 7) $(policies 8)" "$3"
}
# judge <name> <conftest's end> [<words wanted>]...: the gate's line over the committed state, as a project's CI runs
# it. With no words, neither rule may say anything.
judge() {
	local name=$1 want=$2 code=0 out=$work/conftest.out words
	shift 2
	committed "$folder" "$name"
	: >"$out"
	if [ -f "$folder/.gragas/presets/conftest/run.sh" ]; then
		in_project "$folder" "$home" sh .gragas/presets/conftest/run.sh >"$out" 2>&1 || code=$?
	else
		echo "gragas placed no script of Conftest: no rule of it binds here"
	fi
	cat "$out"
	held "$name, conftest ended" "$code" "$want"
	for words; do held "$name, says: $words" "$(says "$out" "$words")" yes; done
	[ "$#" != 0 ] || held "$name, .7 or .8 says anything" "$(says "$out" supply.licences.7:) $(says "$out" supply.licences.8:)" "no no"
}
# lay <pair>...: each pair's files over the good state.
lay() {
	local pair
	for pair; do cp -R "$pairs/$pair/." "$folder/"; done
}

# archive <name> <licence or none>: a made-up package as an archive of the project.
archive() {
	local at
	at=$(mktemp -d "$work/archive.XXXXXX")
	mkdir -p "$at/package" "$folder/vendor"
	jq -n --arg name "$1" --arg licence "$2" \
		'{name: $name, version: "1.0.0"} + (if $licence == "none" then {} else {license: $licence} end)' >"$at/package/package.json"
	tar -czf "$folder/vendor/$1-1.0.0.tgz" -C "$at" package
}
# installed <dependencies> <devDependencies>: a package.json that names those archives, and pnpm's own lock of it.
installed() {
	jq -n --arg deps "$1" --arg devs "$2" '
		def of($names): $names | split(" ") | map(select(. != "") | {key: ., value: "file:vendor/\(.)-1.0.0.tgz"}) | from_entries;
		{name: "example-app", version: "1.0.0", private: true, dependencies: of($deps), devDependencies: of($devs)}' >"$folder/package.json"
	in_project "$folder" "$home" pnpm install --offline --no-frozen-lockfile --ignore-scripts
	[ -s "$folder/pnpm-lock.yaml" ] || { echo "::error::pnpm wrote no lock file"; return 1; }
}
pnpm_good() {
	archive example-parts MIT
	archive example-parser LGPL-3.0-only
	installed example-parts example-parser
	cp "$pairs/supply.licences.8/1/good/licence-exceptions.json" "$folder/licence-exceptions.json"
}
pnpm_bad() {
	archive example-parts GPL-3.0-only
	archive example-icons none
	installed example-parts example-icons
	# One more is declared and never installed, as after a pull with no install.
	jq '.devDependencies["example-lint"] = "2.0.0"' "$folder/package.json" >"$work/package.json"
	cp "$work/package.json" "$folder/package.json"
}

state "npm, bad, not declared" none "0 0"
lay supply.licences.7/1/bad
judge "npm, bad, not declared" 0

state "npm, bad" npm-licences "10 0"
lay supply.licences.7/1/bad
judge "npm, bad" 1 "supply.licences.7: example-charts has the licence GPL-3.0-only, which is not on the list"

state "npm, good" npm-licences "10 0"
lay supply.licences.7/1/good
judge "npm, good" 0

state "npm, a record that ended" npm-licences "10 0"
lay supply.licences.7/1/good
cp "$pairs/supply.licences.7/6/bad/licence-exceptions.json" "$folder/licence-exceptions.json"
judge "npm, a record that ended" 1 "supply.licences.7: the record of example-parser ended after 2026-01-14"

state "pnpm, good" pnpm-licences "0 9"
pnpm_good
judge "pnpm, good" 0

state "pnpm, bad" pnpm-licences "0 9"
pnpm_bad
judge "pnpm, bad" 1 \
	"supply.licences.8: example-parts has the licence GPL-3.0-only, which is not on the list" \
	"supply.licences.8: example-icons states no licence in SPDX form, but: \"Unknown\"" \
	"supply.licences.8: ./package.json declares example-lint, and pnpm's list does not hold it"

state "pnpm, bad, not declared" none "0 0"
pnpm_bad
judge "pnpm, bad, not declared" 0

exit "$failed"
