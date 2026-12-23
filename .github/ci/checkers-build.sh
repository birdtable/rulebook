#!/usr/bin/env bash
# Writes the release's checkers: <out>/<checker>/ for every folder under checkers/, ready to run, with no test
# among them. It runs on the node tools.yaml pins and holds no token.
#
# - A checker with a package.json is compiled: its declaration, README, package.json and what its build wrote.
# - The Go checker is a module a project takes by itself, so the release holds its declaration and README alone.
# - Any other checker is plain Node with no build: its committed files, without its tests.
# Only committed files are copied, so nothing left in a checkout goes into a release.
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
out=$(cd "$out" && pwd)
want=$(pin node)
[ "$(node --version)" = "v$want" ] || fail "node is $(node --version), not the pinned v$want"

# copy <file below checkers/>: to the same place below out.
copy() {
	mkdir -p "$out/$(dirname "$1")"
	cp "checkers/$1" "$out/$1"
}

for dir in checkers/*/; do
	name=$(basename "$dir")
	[ -f "$dir/checker.yaml" ] || fail "$dir holds no checker.yaml, and every folder under checkers/ is a checker"
	if [ -f "$dir/package.json" ]; then
		copy "$name/checker.yaml"
		copy "$name/README.md"
		copy "$name/package.json"
		(cd "$dir" && npm ci --ignore-scripts --no-audit --no-fund && npm run build)
		[ -d "$dir/dist" ] || fail "the build of $dir wrote no dist/"
		cp -R "$dir/dist" "$out/$name/dist"
	elif [ -f "$dir/go.mod" ]; then
		copy "$name/checker.yaml"
		copy "$name/README.md"
	else
		while IFS= read -r file; do
			case /$file in
			*/test/* | */tests/* | */testdata/* | */against-compiler/* | *.test.*) ;;
			*) copy "$file" ;;
			esac
		done < <(git ls-files "checkers/$name" | sed 's#^checkers/##')
	fi
done
(cd "$out" && find . -type f | LC_ALL=C sort)
