#!/usr/bin/env bash
# A trial, read by a person: gragas as released on the rulebook this commit would release. An empty Go project
# ends 0, a planted lint fault gives 1, mended gives 0; and a project on the released 7.0.0, set up again from
# this commit's release, stays 0. It approves plugins, so it runs on a hosted runner alone.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard walk/head.sh
. .github/ci/gragas-project.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/head.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
GOBIN="$work/gragas-bin" go install github.com/birdtable/gragas/cmd/gragas@v0.12.0
gragas=$work/gragas-bin/gragas
fetch_tools
rulebook_source
head_from=$from head_version=$version
echo "this head releases $head_version" | tee -a "${GITHUB_STEP_SUMMARY:?}"
# release.sh copies the previous release where it finds nothing to release: both legs would then try 7.0.0.
[ "$head_version" != 7.0.0 ] || { echo "::error::the head releases nothing new over 7.0.0"; exit 1; }

red=0
# want <code> <what> <command>...
want() {
	local wanted=$1 what=$2 code=0
	shift 2
	echo "--- $what"
	"$@" || code=$?
	echo "STEP $what | wanted $wanted | got $code"
	echo "$what: wanted $wanted, got $code" >>"${GITHUB_STEP_SUMMARY:?}"
	[ "$code" = "$wanted" ] || red=1
}
lint() { (cd "$1" && golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml ./...); }

# planted <folder>: red for the planted fault's own reason, or 9.
planted() {
	local out code=0
	out=$(lint "$1" 2>&1) || code=$?
	echo "$out"
	grep -q 'errcheck' <<<"$out" || return 9
	return "$code"
}

# clean <folder>: check, with every locked tool judged, or 8.
clean() {
	local code red
	judged "$1"
	[ -z "$red" ] || { echo "not judged: $red"; return 8; }
	return "$code"
}
# locked_at <folder>: the lock names golangci-lint 7.0.4, this head's.
locked_at() {
	jq -e '[.plugins[] | select(.name == "golangci-lint") | .version] == ["7.0.4"]' "$1/.gragas/lock.json"
}

new=$work/new
set_up "$new" go all
want 0 "the lock, an empty Go project on this head" locked_at "$new"
want 0 "check, an empty Go project on this head" clean "$new"
want 0 "golangci-lint, the same project" lint "$new"
printf 'package main\n\nimport "os"\n\nfunc main() {\n\tos.Remove("x")\n}\n' >"$new/main.go"
committed "$new" fault
want 1 "golangci-lint, with a fault planted" planted "$new"
printf 'package main\n\nfunc main() {}\n' >"$new/main.go"
committed "$new" mended
want 0 "golangci-lint, the fault mended" lint "$new"
want 0 "check, the fault mended" clean "$new"

# approve_lock <folder>: what the lock names, approved on this runner.
approve_lock() {
	local shown one
	gg "$1" fetch --apply
	shown=$(gg "$1" plugin approve --from-lock 2>&1) || { echo "$shown"; return 1; }
	echo "$shown"
	one=$(tr -s '[:space:]' ' ' <<<"$shown" | grep -o -e '--digest sha256:[0-9a-f]\{64\} --apply' | tail -n 1 |
		grep -o -e 'sha256:[0-9a-f]\{64\}') || { echo "nothing left to approve"; return 0; }
	gg "$1" plugin approve --from-lock --digest "$one" --apply
}
# on <folder> <from> <version>: init there from that release.
on() {
	local words=(--kind project --rulebook gragas-rules --from "$2" --version "$3" --parts go --kinds cli)
	approve_release "$1" "${words[@]}"
	gg "$1" init "${words[@]}" --apply
}

old=$work/old
mkdir -p "$old"
git -C "$old" init -q -b main
printf 'module example.invalid/try\n\ngo 1.27\n' >"$old/go.mod"
printf 'package main\n\nfunc main() {}\n' >"$old/main.go"
committed "$old" empty
on "$old" https://github.com/birdtable/rulebook 7.0.0
approve_lock "$old"
configure "$old" go
exempt_tiers "$old"
committed "$old" good
git -C "$old" branch -f base
want 0 "check, a project on the released 7.0.0" clean "$old"

# to this head's release: the pin, the lock, the state and the files the lock names in tools go, then init again
tools=$(jq -r '.tools[]?.path' "$old/.gragas/lock.json")
while read -r file; do
	[ -z "$file" ] || rm -f "$old/$file"
done <<<"$tools"
rm "$old/.gragas/pin.json" "$old/.gragas/lock.json" "$old/.gragas/state.json"
on "$old" "$head_from" "$head_version"
add_plugins "$old" golangci-lint
committed "$old" moved
want 0 "the lock, that project on this head" locked_at "$old"
want 0 "check, that project set up again on this head" clean "$old"
want 0 "golangci-lint, that project on this head" lint "$old"
exit "$red"
