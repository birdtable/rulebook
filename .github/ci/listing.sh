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
react-app|code,ts,react|web-app||$lint|listed
go-library|code,go,arch,supply|library||arch.ports.1 arch.ports.7 supply.workflows.3|listed
adapter-library|code,go,arch,supply|library|own-adapter,no-readers|arch.ports.1 arch.ports.7|lifted"

while IFS='|' read -r name _ _ marks rules want; do
	for rule in $rules; do
		[ -z "$marks" ] || step "$name-kinds-$rule" listed - "$name, kinds alone: $rule"
		step "$name-$rule" "$want" - "$name: $rule"
	done
done <<<"$projects"

# A library's rule holds where the pin has the library's tag. check says the tag for a dependency on the
# named library and for no other, and the pin then follows it; a person may also choose it with no dependency.
library=react.client-state.2
tag=library:tanstack-form
# name | the dependencies | check says the tag | the pin then has it | listed or lifted
libraries="named|@tanstack/react-form|said|follow|listed
banned|react-hook-form|unsaid||lifted
both|@tanstack/react-form react-hook-form|said|follow|listed
chosen||unsaid|choose|listed
neither||unsaid||lifted"

while IFS='|' read -r name _ said _ want; do
	step "library-$name-said" "$said" - "$name: check names $tag"
	step "library-$name-$library" "$want" - "$name: $library"
done <<<"$libraries"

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
		${hash:+--content-hash} ${hash:+"$hash"} --tags "part:${2//,/,part:},kind:${3//,/,kind:}" --publisher birdtable)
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

# The tag in the pin is the follow-up to what check said, or a choice made ahead of the dependency.
library_project() (
	set -e
	local folder=$work/library-$1 said=unsaid
	mkdir -p "$folder"
	git -C "$folder" init -q -b main
	committed "$folder" empty
	local words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
		${hash:+--content-hash} ${hash:+"$hash"} --tags part:code,part:ts,part:react,kind:web-app --publisher birdtable)
	approve_release "$folder" "${words[@]}"
	gg "$folder" init "${words[@]}" --apply
	gg "$folder" fetch --apply
	jq -n --arg deps "$2" '{name: "made-up", private: true,
		dependencies: ($deps | split(" ") | map(select(. != "") | {(.): "1.0.0"}) | add // {})}' >"$folder/package.json"
	committed "$folder" dependencies
	# check ends 1 on findings that are no concern here: what it says of the tag is read, not its end
	gg "$folder" check >"$work/library-$1.check" 2>&1 || true
	cat "$work/library-$1.check"
	! grep -q -F "$tag: seen in" "$work/library-$1.check" || said=said
	got "library-$1-said" "$said" -
	if [ -n "$3" ]; then
		jq -cS --arg tag "$tag" '.tags += [$tag]' "$folder/.gragas/pin.json" >"$work/pin.json"
		cp "$work/pin.json" "$folder/.gragas/pin.json"
	fi
	listed "$folder" "$work/library-$1.rules"
	asked "library-$1" "$work/library-$1.rules" "$library"
)

while IFS='|' read -r name deps _ add _; do
	echo "--- library $name"
	set +e
	library_project "$name" "$deps" "$add" </dev/null
	echo "library $name ended $?"
	set -e
done <<<"$libraries"
