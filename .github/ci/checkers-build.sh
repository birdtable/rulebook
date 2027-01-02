#!/usr/bin/env bash
# Writes the release's checkers: <out>/<checker>/ for every row of rulebook/checkers.jsonl that is the rulebook's
# own, ready to run, with no test among them. Such a row and a folder under checkers/ go together, but for
# checkers/package-pins, which has no row and is in no release. It runs on the node tools.yaml pins and holds no token.
#
# - A checker with a package.json is compiled: its README, package.json and what its build wrote.
# - go-analyzers is a module a project takes by itself. Nothing of it is written here: gragas release takes its
#   source by --go-analyzers.
# - Any other Go program: its committed files, but no test.
# - A shell program, which has a <checker>.sh: its committed files, but not the bindings and pairs under rules/.
# - Any other checker is plain Node with no build: its README, check.mjs and the files listed for it below.
# A file nobody listed stays out, so each plain checker's check.mjs is then loaded from the result, which lies
# outside the checkout, and one that does not load fails the build. rulebook-checks, the program that runs
# them, has no check.mjs: its own files are listed below. The script refuses a checkout where anything under
# checkers/ is changed, untracked or ignored, an earlier build's dist/ and node_modules/ with it, so nothing
# left lying goes in.
#
# usage: bash .github/ci/checkers-build.sh <empty folder for the result>, from the repository's root
set -euo pipefail
. .github/ci/pins.sh

fail() {
	echo "::error::$1"
	exit 1
}

out=${1:?the folder for the result}
mkdir -p "$out"
[ -z "$(ls -A "$out")" ] || fail "$out is not empty"
out=$(cd "$out" && pwd -P)
# A result inside the checkout could load by an import that reaches back to the source.
case $out/ in
"$(pwd -P)"/*) fail "$out is inside the checkout" ;;
esac
want=$(pin node)
[ "$(node --version)" = "v$want" ] || fail "node is $(node --version), not the pinned v$want"

# copy <file below checkers/>: to the same place below out.
copy() {
	mkdir -p "$out/$(dirname "$1")"
	cp "checkers/$1" "$out/$1"
}

left=$(git status --porcelain --ignored --untracked-files=all -- checkers) || fail "git does not say what lies under checkers/"
[ -z "$left" ] || fail "checkers/ is not as committed: $(head -n 3 <<<"$left" | tr '\n' ' ')"
# A name goes into paths, so it is one plain step or nothing.
rows=$(jq -rs 'map(select(.from == null) | .name) | if all(test("\\A[a-z0-9][a-z0-9-]*\\z")) then .[] else error("name") end' rulebook/checkers.jsonl) ||
	fail "rulebook/checkers.jsonl is not read, or a name in it is not ^[a-z0-9][a-z0-9-]*\$"
[ -n "$rows" ] || fail "rulebook/checkers.jsonl names no checker of the rulebook's own"
for dir in checkers/*/; do
	[ "$dir" != checkers/package-pins/ ] || continue
	grep -qFx -- "$(basename "$dir")" <<<"$rows" || fail "$dir has no row in rulebook/checkers.jsonl"
done
# The checkers that are programs: they take no check(input), and loading one would run it.
programs=" coverage-floor package-pins rulebook-checks tsconfig-overlay "
loadable=()
while IFS= read -r name; do
	dir=checkers/$name/
	[ -d "$dir" ] || fail "rulebook/checkers.jsonl names $name, and checkers/ holds no such folder"
	if [ -f "$dir/package.json" ]; then
		copy "$name/README.md"
		copy "$name/package.json"
		(cd "$dir" && npm ci </dev/null --ignore-scripts --no-audit --no-fund && npm run build </dev/null)
		[ -d "$dir/dist" ] || fail "the build of $dir wrote no dist/"
		cp -R "$dir/dist" "$out/$name/dist"
	elif [ "$name" = go-analyzers ]; then
		continue
	elif [ -f "$dir/go.mod" ]; then
		# Another Go program ships as source, without its tests.
		while IFS= read -r file; do
			copy "${file#checkers/}"
		done < <(git ls-files -- "$dir" | grep -v -e '_test\.go$' -e '/testdata/')
	elif [ -f "$dir/$name.sh" ]; then
		git ls-files --error-unmatch "$dir/$name.sh" "$dir/README.md" >/dev/null || fail "$dir$name.sh or its README.md is not committed"
		while IFS= read -r file; do
			copy "${file#checkers/}"
		done < <(git ls-files -- "$dir" | grep -v -e "^${dir}rules/")
	else
		files=(README.md check.mjs)
		# Every checker that takes check(input) reads it through input.mjs; the programs do not.
		if [[ $programs != *" $name "* ]]; then
			files+=(input.mjs)
			loadable+=("$name")
		fi
		case $name in
		rulebook-checks) files=(README.md run.mjs runner.mjs rules.mjs one.mjs) ;;
		licence-exceptions) files+=(cli.mjs sonarjs-exceptions.json classes.json) ;;
		change-records) files+=(bans.mjs budgets.mjs bumps.mjs docs.mjs go-mod.mjs ids.mjs intake.mjs read.mjs refactor.mjs shared.mjs surfaces.mjs) ;;
		layers) files+=(composition.mjs domains.mjs enforced.mjs exactly-one.mjs family.mjs go-mod.mjs imported.mjs modules.mjs new-ways.mjs report.mjs graph.mjs) ;;
		dependency-records) files+=(age.mjs health.mjs peers.mjs platform.mjs read.mjs shared-package.mjs shared.mjs yaml.mjs) ;;
		lint-reports) files+=(fatal.mjs) ;;
		gate-records) files+=(go-mod.mjs lint-off.mjs read.mjs) ;;
		baselines | web-budget) files+=(read.mjs) ;;
		sql-files | unit-files) files+=(places.mjs) ;;
		structure) files+=(go-mod.mjs) ;;
		gate-steps) files+=(own-scripts-gated.mjs runner-flags.mjs) ;;
		esac
		for file in "${files[@]}"; do
			git ls-files --error-unmatch "checkers/$name/$file" >/dev/null || fail "checkers/$name/$file is not committed"
			copy "$name/$file"
		done
	fi
done <<<"$rows"
for name in "${loadable[@]}"; do
	[ -f "$out/$name/check.mjs" ] || fail "$name: the result has no check.mjs"
	# The word comes only after the import came back with a check: a module that ends the process with 0 while it
	# loads says nothing.
	said=$(MODULE="$out/$name/check.mjs" node --input-type=module -e 'import { pathToFileURL } from "node:url"; const loaded = await import(pathToFileURL(process.env.MODULE).href); if (typeof loaded.check === "function") console.log("checker-loaded");' </dev/null) || said=
	[[ $said == *checker-loaded ]] || fail "$name: check.mjs does not load from the result with its check; list the files it imports"
done
(cd "$out" && find . -type f | LC_ALL=C sort)
