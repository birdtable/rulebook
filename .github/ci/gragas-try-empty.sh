#!/usr/bin/env bash
# A gragas build reads a rulebook 3.0.0 in two empty projects, one TypeScript and one Go. The
# good state ends 0, two bad states for
# each language and one for ast-grep end 1 under the rule's own key, and the
# ESLint page's steps once more. check runs no linter, so the two red cases are a new ignore comment with no
# waiver (red only once gragas fails on one) and a tool config that turns a bound rule off.
# Every end code and key is printed in one table; a step that did not run is red.
#
# usage, from the repository's root: bash .github/ci/gragas-try-empty.sh <full gragas sha> <v3.0.0|built>
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard gragas-try-empty.sh
. .github/ci/gragas-project.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/try-empty.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"

step ts-good 0 - "TypeScript, good state"
step ts-bad 1 ts.type-safety.1 "TypeScript, bad file (eslint)"
step ts-config 1 ts.compiler.1 "TypeScript, tsconfig turns a must rule off (tsc)"
step go-good 0 - "Go, good state"
step go-bad 1 go.errors.1 "Go, bad file (golangci-lint)"
step go-config 1 go.errors.1 "Go, .golangci.yml turns a must rule off"
step grep-bad 1 ts.gates.1 "TypeScript, bad file (ast-grep)"
step page-alone 4 - "ESLint page, the ESLint plugin alone"
step page-all 0 - "ESLint page, every plugin of its parts"

trap 'table || exit 1' EXIT
build_gragas "${1:?the full sha of gragas}"
gragas=$work/build/gragas
rulebook_source "${2:?v3.0.0 or built}"
fetch_tools

# Each block is a shell of its own, so that a red one hides none of the others.
try_ts() (
	set -e
	set_up "$work/ts" ts all
	good ts-good "$work/ts"
	bad ts-bad "$work/ts" ts.type-safety.1 src/held.ts \
		$'// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const held: any = 1;'
	bad ts-config "$work/ts" ts.compiler.1 tsconfig.json \
		'{"extends":"./.gragas/presets/tsc/tsconfig.json","compilerOptions":{"strict":false},"include":["src"]}'
	bad grep-bad "$work/ts" ts.gates.1 gates/names.ts \
		$'// ast-grep-ignore: ts-gates-1-process-exit\nif (process.argv.length > 2) process.exit(1);'
)
try_go() (
	set -e
	set_up "$work/go" go all
	good go-good "$work/go"
	bad go-bad "$work/go" go.errors.1 internal/ledger/ledger.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path) //nolint:errcheck\n}'
	bad go-config "$work/go" go.errors.1 .golangci.yml \
		"$(yq '.linters.disable += ["errcheck"]' "$work/go/.gragas/presets/golangci-lint/.golangci.yml")"
)
try_page() (
	set -e
	set_up "$work/page" ts eslint
	good page-alone "$work/page"
	add_plugins "$work/page" ast-grep golangci-lint markdownlint tsc
	committed "$work/page" plugins
	good page-all "$work/page"
)

for block in try_ts try_go try_page; do
	echo "--- $block"
	set +e
	"$block"
	echo "$block ended $?"
	set -e
done
