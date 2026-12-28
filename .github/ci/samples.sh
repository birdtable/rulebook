#!/usr/bin/env bash
# The sample projects in samples/, each set up by gragas on the rulebook this commit releases, so that every
# linter file is the one built for the project: check ends 0 on the good state and 1 on a bad file, and the tool
# itself names its finding in a bad line. It approves plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/samples.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard samples.sh
. .github/ci/gragas-project.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/samples.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"

step go-good 0 - "Go alone, good state"
step go-bad 1 go.errors.1 "Go alone, a new ignore comment (golangci-lint)"
step go-tool 1 "(errcheck)" "Go alone, bad line, golangci-lint's own run"
step ts-good 0 - "TypeScript server, good state"
step ts-bad 1 ts.type-safety.1 "TypeScript server, a new ignore comment (eslint)"
step ts-tool 1 @typescript-eslint/no-explicit-any "TypeScript server, bad line, eslint's own run"

trap 'table || exit 1' EXIT

build_gragas "$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)"
source=$work/build/source
rulebook_source
# A build with no version stamp calls itself older than the release asks for.
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
stamped "$work/stamped/gragas" ""
gragas=$work/stamped/gragas
fetch_tools

# sample <name> <ts|go> <parts> <kinds>: the sample copied out, set up as a user would, its good state marked base.
sample() {
	local folder=$work/$1 part=$2
	cp -r ".github/ci/samples/$1" "$folder"
	git -C "$folder" init -q -b main
	printf 'node_modules/\n' >"$folder/.gitignore"
	committed "$folder" sample
	local words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
		${hash:+--content-hash} ${hash:+"$hash"} --parts "$3" --kinds "$4")
	approve_release "$folder" "${words[@]}"
	gg "$folder" init "${words[@]}" --apply
	gg "$folder" fetch --apply
	if [ "$part" = ts ]; then eslint_package "$folder"; fi
	# shellcheck disable=SC2086
	add_plugins "$folder" $locked
	configure "$folder" "$part"
	[ "$part" != go ] || exempt_tiers "$folder"
	committed "$folder" good
	git -C "$folder" branch -f base
}

# Each block is a shell of its own, so that a red one hides none of the others.
try_go() (
	set -e
	sample go-cli go code,tests,go,cli,gates,supply cli
	good go-good "$work/go-cli"
	bad go-bad "$work/go-cli" go.errors.1 internal/ledger/clear.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path) //nolint:errcheck\n}'
	linted go-tool "$work/go-cli" "$work/home-go-cli" internal/ledger/clear.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path)\n}' \
		'(errcheck)' golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml
)
try_ts() (
	set -e
	sample ts-server ts code,tests,ts,service,gates,supply service
	good ts-good "$work/ts-server"
	bad ts-bad "$work/ts-server" ts.type-safety.1 src/held.ts \
		$'// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const held: any = 1;'
	linted ts-tool "$work/ts-server" "$work/home-ts-server" src/held.ts 'export const held: any = 1;' \
		@typescript-eslint/no-explicit-any npx --no-install eslint src/held.ts
)

for block in try_go try_ts; do
	echo "--- $block"
	set +e
	"$block"
	echo "$block ended $?"
	set -e
done
