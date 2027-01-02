#!/usr/bin/env bash
# Runs checkers-build.sh on planted trees it must build and ones it must refuse, each for the reason named.
# checkers-node.sh runs this. Run from the repository's root.
set -euo pipefail

work=$(mktemp -d "${TMPDIR:-/tmp}/checkers-build.XXXXXX")

# plant <case> <checker>: a committed tree with one checker, whose check.mjs imports its input.mjs and exports check.
plant() {
	tree=$work/$1
	mkdir -p "$tree/.github/ci" "$tree/rulebook" "$tree/checkers/$2"
	cp .github/ci/checkers-build.sh .github/ci/pins.sh "$tree/.github/ci/"
	cp tools.yaml "$tree/"
	printf '{"name":"%s"}\n' "$2" >"$tree/rulebook/checkers.jsonl"
	printf 'planted\n' >"$tree/checkers/$2/README.md"
	printf 'export const read = 1;\n' >"$tree/checkers/$2/input.mjs"
	printf 'import "./input.mjs";\nexport const check = () => ({});\n' >"$tree/checkers/$2/check.mjs"
}

# expect <0 or 1> <case> <what it says> [result folder]: commits the tree and builds it.
expect() {
	local want=$1 name=$2 says=$3 out=${4:-$work/$2.out} got=0
	git -C "$work/$name" init -q
	git -C "$work/$name" add -A
	git -C "$work/$name" -c user.name=tester -c user.email=tester@example.org commit -q -m planted
	(cd "$work/$name" && bash .github/ci/checkers-build.sh "$out") >"$work/said" 2>&1 || got=1
	if [ "$got" != "$want" ] || ! grep -qF -- "$says" "$work/said"; then
		cat "$work/said"
		echo "::error::checkers-build: case '$name' returned $got, wanted $want with '$says'"
		exit 1
	fi
	echo "checkers-build: ok: $name"
}

plant whole docs
expect 0 whole ./docs/check.mjs

# The planted fault: check.mjs imports a file that is committed and that no line lists.
plant unlisted docs
printf 'export const more = 1;\n' >"$work/unlisted/checkers/docs/more.mjs"
printf 'import "./input.mjs";\nimport "./more.mjs";\nexport const check = () => ({});\n' >"$work/unlisted/checkers/docs/check.mjs"
expect 1 unlisted 'docs: check.mjs does not load from the result'

plant no-check docs
rm "$work/no-check/checkers/docs/check.mjs"
expect 1 no-check 'checkers/docs/check.mjs is not committed'

# A checker the script's list of programs does not name is loaded.
plant unnamed-program new-program
printf 'process.exit(2);\n' >"$work/unnamed-program/checkers/new-program/check.mjs"
expect 1 unnamed-program 'new-program: check.mjs does not load from the result'

# A program nobody listed that ends with 0 while it loads is not taken for a checker, and neither is a module
# with no check.
plant ends-well new-program
printf 'process.exit(0);\n' >"$work/ends-well/checkers/new-program/check.mjs"
expect 1 ends-well 'new-program: check.mjs does not load from the result'

plant no-function docs
printf 'import "./input.mjs";\n' >"$work/no-function/checkers/docs/check.mjs"
expect 1 no-function 'docs: check.mjs does not load from the result'

# A named program is copied and not loaded.
plant program coverage-floor
printf 'process.exit(2);\n' >"$work/program/checkers/coverage-floor/check.mjs"
expect 0 program ./coverage-floor/check.mjs

# The program that runs the checkers has its own files and no check.mjs.
plant runner rulebook-checks
for file in run runner rules one; do printf 'process.exit(2);\n' >"$work/runner/checkers/rulebook-checks/$file.mjs"; done
expect 0 runner ./rulebook-checks/rules.mjs

# A shell program is copied with what it reads, and its bindings and pairs stay behind.
plant shell shell-program
rm "$work/shell/checkers/shell-program/check.mjs" "$work/shell/checkers/shell-program/input.mjs"
mkdir -p "$work/shell/checkers/shell-program/queries" "$work/shell/checkers/shell-program/rules/a.rule.1"
printf 'exit 2\n' >"$work/shell/checkers/shell-program/shell-program.sh"
printf 'select 0;\n' >"$work/shell/checkers/shell-program/queries/names.sql"
printf '[]\n' >"$work/shell/checkers/shell-program/rules/a.rule.1/binding.json"
expect 0 shell ./shell-program/queries/names.sql
if ! grep -qFx ./shell-program/shell-program.sh "$work/said" || grep -qF rules/ "$work/said"; then
	cat "$work/said"
	echo "::error::checkers-build: case 'shell' did not build the program without its rules/"
	exit 1
fi

plant inside docs
expect 1 inside 'is inside the checkout' "$work/inside/result"
