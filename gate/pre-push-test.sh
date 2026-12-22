#!/bin/sh
# sh gate/pre-push-test.sh (run it by hand; it needs Go): hooks/pre-push, run as a program over a
# repository made here, with git's own lines on stdin. A home path, a path that ends at the name and
# a line added and removed again are red; a clean commit is green. The names list is a dummy made
# here, and the paths are put together at run time.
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

# try <name of the case> <red or green>: the hook over what the case committed, then back to main.
try() {
	head="$(g rev-parse HEAD)"
	rc=0
	(cd "$repo" && echo "refs/heads/x $head refs/heads/x $zero" | sh hooks/pre-push origin none) >"$base/out" 2>&1 || rc=$?
	got=green
	[ "$rc" -eq 0 ] || got=red
	echo "pre-push-test: $1: $got (exit $rc)"
	sed 's/^/  /' "$base/out"
	[ "$got" = "$2" ] || { echo "pre-push-test: $1: want $2" >&2; bad=1; }
	g switch -q main
}
start() { g switch -q -c "$1" main; }

start clean
echo "a clean line" >"$repo/f.txt"
commit clean
try clean green

start path
echo "cd $h/$n/src" >"$repo/f.txt"
commit add
try path red

start ends-at-name
echo "HOME=$h/$n" >"$repo/f.txt"
commit add
try ends-at-name red

start removed
echo "$h/$n/a" >"$repo/f.txt"
commit add
echo clean >"$repo/f.txt"
commit remove
try removed red

[ "$bad" -eq 0 ]
