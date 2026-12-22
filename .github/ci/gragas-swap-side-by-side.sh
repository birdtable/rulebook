#!/usr/bin/env bash
# gragas validate and gragas check by the released gragas and by the gragas of main tools.yaml pins,
# side by side on one tree, each command with its own time. It stands as the validate command until
# one of the two can go. The released gragas's check stays as long as main's does not turn red on a
# status or an owner changed by hand: main's at the pinned commit does not.
#
# - Both start with nothing kept from an earlier run: the runner is fresh, and main's build gets an
#   empty home of its own.
# - Every command runs, whatever the one before it said, so a red one still leaves every time in the
#   log. One red command ends the script red.
# - How many bindings and pairs the book holds is counted from its files, not asked of either gragas.
# - GRAGAS_BASE_REF comes from the caller: the branch gragas check holds the book's history to.
#
# usage, from the repository's root: bash .github/ci/gragas-swap-side-by-side.sh
set -euo pipefail

base=${GRAGAS_BASE_REF:?the branch check holds the history to}

bindings=$(git grep -h -E -- '^      - tool: ' -- 'rulebook/*.yaml' | wc -l)
pairs=$(git ls-files -- 'rulebook/pairs/*/bad.*' | wc -l)
echo "the book holds $bindings bindings and $pairs example pairs"

work=$(mktemp -d "${RUNNER_TEMP:?}/gragas-main.XXXXXX")
bash .github/ci/gragas-build.sh "$work/build"
mkdir "$work/home"
main=(env -i HOME="$work/home" PATH=/usr/bin:/bin GRAGAS_GIT="$(command -v git)" GRAGAS_BASE_REF="$base" "$work/build/gragas")

red=0
TIMEFORMAT='  took %R s'
run() {
	local name=$1
	shift
	echo "== $name"
	time "$@" || {
		echo "::error::$name is red"
		red=1
	}
}

run "released gragas validate" gragas validate
run "released gragas check" gragas check
run "main's gragas validate" "${main[@]}" validate
run "main's gragas check" "${main[@]}" check
exit "$red"
