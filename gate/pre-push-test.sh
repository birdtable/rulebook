#!/bin/sh
# sh gate/pre-push-test.sh (run it by hand; it needs Go): hooks/pre-push, run as a program over a
# repository made here, with git's own lines on stdin. A home path, a path that ends at the name, a
# line added and removed again, a name added to the list and not committed, a tag's message, a
# listed word and a key are red, each with its own line; a clean commit is green. The names list is
# a dummy made here, and the paths and the key are put together at run time.
set -eu
src="$(cd "$(dirname "$0")/.." && pwd)"
base="$(mktemp -d "${TMPDIR:-/tmp}/rulebook-pre-push.XXXXXX")"
trap 'find "$base" -depth -delete' EXIT
GIT_AUTHOR_NAME=plant GIT_AUTHOR_EMAIL=plant@example.invalid GIT_COMMITTER_NAME=plant GIT_COMMITTER_EMAIL=plant@example.invalid
export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
echo zzdummyword >"$base/names.txt"
GRAGAS_NAMES_FILE="$base/names.txt"
export GRAGAS_NAMES_FILE
unset HATCH_HOOK_REFS HATCH_ALLOW_HOOKS HATCH_ALLOW_LEAK_RULES
n=nobody-planted
h=/home
zero=0000000000000000000000000000000000000000
bad=0

repo="$base/repo"
git init -q -b main "$repo"
mkdir "$repo/hooks" "$repo/gate" "$repo/tools"
cp "$src/hooks/pre-push" "$repo/hooks/pre-push"
cp "$src/gate/home-paths.sh" "$src/gate/home-paths.allow" "$repo/gate/"
cp "$src/tools/gitleaks.mod" "$src/tools/gitleaks.sum" "$repo/tools/"
cp "$src/.gitleaks.toml" "$repo/"
g() { git -C "$repo" -c commit.gpgsign=false -c core.autocrlf=false "$@"; }
commit() { g add -A && g commit -q -m "$1"; }
commit base
g update-ref refs/remotes/origin/main HEAD

# try <name of the case> <green, or the text the refusal holds> [<ref> <what it points at>]
try() {
	ref="${3:-refs/heads/x}"
	sha="$(g rev-parse "${4:-HEAD}")"
	rc=0
	(cd "$repo" && echo "$ref $sha $ref $zero" | sh hooks/pre-push origin none) >"$base/out" 2>&1 || rc=$?
	echo "pre-push-test: $1: exit $rc"
	sed 's/^/  /' "$base/out"
	if [ "$2" = green ]; then
		[ "$rc" -eq 0 ] || { echo "pre-push-test: $1: want green" >&2; bad=1; }
	elif [ "$rc" -eq 0 ] || ! grep -q -F -- "$2" "$base/out"; then
		echo "pre-push-test: $1: want red with: $2" >&2
		bad=1
	fi
	g checkout -q -f main
}
start() { g switch -q -c "$1" main; }

start clean
echo "a clean line" >"$repo/f.txt"
commit clean
try clean green

start path
echo "cd $h/$n/src" >"$repo/f.txt"
commit add
try path 'public-text refused'

start ends-at-name
echo "HOME=$h/$n" >"$repo/f.txt"
commit add
try ends-at-name 'home-paths: f.txt:1'

start removed
echo "$h/$n/a" >"$repo/f.txt"
commit add
echo clean >"$repo/f.txt"
commit remove
try removed 'home-paths: f.txt:1'

start uncommitted-list
echo "HOME=$h/$n" >"$repo/f.txt"
commit add
echo "$n" >>"$repo/gate/home-paths.allow"
try uncommitted-list 'home-paths: f.txt:1'

start tag
echo "a clean line" >"$repo/f.txt"
commit clean
g -c tag.gpgsign=false tag -a -m "built in $h/$n/src" v0.0.0-plant
try tag 'public-text refused' refs/tags/v0.0.0-plant v0.0.0-plant

start word
echo "a zzdummyword line" >"$repo/f.txt"
commit add
try word 'names refused'

start key
printf 'token = "%s%s"\n' ghp_ 9fQ2rT7vXb4LmN8pKs3WdH6yJc1ZaE5uGtR0 >"$repo/f.txt"
commit add
try key 'secrets refused'

[ "$bad" -eq 0 ]
