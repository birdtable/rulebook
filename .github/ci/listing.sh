#!/usr/bin/env bash
# The rules each of six made-up projects gets, listed by gragas query on the rulebook this commit releases.
# An exemption that asks for a kind and a mark lifts its rule only where both are declared: each project is
# listed with its kinds alone, and again once its marks are in its pin, which init has no flag for.
# It approves plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/listing.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard listing.sh
. .github/ci/gragas-project.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/listing.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"

jobs="service.jobs.1 service.authz.4"
# The daemon's exemption for no JSON is cli.output.1's; cli.output.2 exempts a library alone.
commands="cli.output.1 cli.environment.1"
lint="react.lint.1 react.lint.2 react.lint.3"
# name | parts | kinds | marks | the rules asked about | listed or lifted, once the marks are in
projects="service-jobs|code,go,service|service||$jobs|listed
service-bare|code,go,service|service|no-jobs,anonymous-visitors|$jobs|lifted
go-cli|code,go,cli|cli|no-json,no-terminal|$commands cli.output.2|listed
daemon-bare|code,go,cli,daemon|cli,daemon|no-json,no-terminal|$commands|lifted
react-library|code,ts,react|library||$lint|listed
react-app|code,ts,react|web-app||$lint|listed"

while IFS='|' read -r name _ _ marks rules want; do
	for rule in $rules; do
		[ -z "$marks" ] || step "$name-kinds-$rule" listed - "$name, kinds alone: $rule"
		step "$name-$rule" "$want" - "$name: $rule"
	done
done <<<"$projects"

trap 'table || exit 1' EXIT

build_gragas "$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)"
source=$work/build/source
rulebook_source
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
stamped "$work/stamped/gragas" ""
gragas=$work/stamped/gragas
fetch_tools

# listed <folder> <out>: the ids of the rules in force for the project's files, one to a line.
listed() {
	gg "$1" query --json --size-guard 1000000 --file go.mod --file main.go --file internal/a/a.go \
		--file package.json --file eslint.config.js --file src/a.ts --file src/a.tsx >"$2.json" ||
		{ cat "$2.json"; return 1; }
	jq -r '[.. | strings | select(test("^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+\\.[0-9]+$"))] | unique[]' "$2.json" >"$2"
	[ -s "$2" ] || { echo "::error::no rule listed"; cat "$2.json"; return 1; }
}

# asked <step's prefix> <list> <rules>
asked() {
	local rule
	for rule in $3; do
		if grep -q -x -F "$rule" "$2"; then got "$1-$rule" listed -; else got "$1-$rule" lifted -; fi
	done
}

project() (
	set -e
	local folder=$work/$1
	mkdir -p "$folder"
	git -C "$folder" init -q -b main
	committed "$folder" empty
	local words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
		${hash:+--content-hash} ${hash:+"$hash"} --parts "$2" --kinds "$3")
	approve_release "$folder" "${words[@]}"
	gg "$folder" init "${words[@]}" --apply
	gg "$folder" fetch --apply
	if [ -n "$4" ]; then
		listed "$folder" "$work/$1.kinds"
		asked "$1-kinds" "$work/$1.kinds" "$5"
		jq -cS --arg marks "$4" '.tags += ($marks | split(",") | map("mark:" + .))' \
			"$folder/.gragas/pin.json" >"$work/pin.json"
		cp "$work/pin.json" "$folder/.gragas/pin.json"
	fi
	listed "$folder" "$work/$1.rules"
	asked "$1" "$work/$1.rules" "$5"
	echo "$1: $(wc -l <"$work/$1.rules") rules"
	cat "$work/$1.rules"
)

# Each project is a shell of its own, so that a red one hides none of the others.
while IFS='|' read -r name parts kinds marks rules _; do
	echo "--- $name"
	set +e
	project "$name" "$parts" "$kinds" "$marks" "$rules" </dev/null
	echo "$name ended $?"
	set -e
done <<<"$projects"
