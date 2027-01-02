#!/usr/bin/env bash
# Adds rulebook-checks again with gragas plugin add, from the one commit of gragas-plugins that
# tools.yaml pins, and prints what changed, its digest and the new plugins/lock.json. Every other
# entry of the lock stays. A person takes the result from the log: nothing is pushed or uploaded,
# and nothing is approved.
#
# A throwaway workflow on a trial branch runs it: the tree that is released holds none.
#
# gragas refuses a version that is locked at other files, so its folder and its entry go first. It
# changes the checkout it runs in, so it runs on a runner alone.
#
# usage: bash .github/ci/lock-plugins.sh
set -euo pipefail

fail() {
	echo "::error::$1"
	exit 1
}
[ "${GITHUB_ACTIONS:-}" = true ] || fail "this changes plugins/ and runs on a hosted runner alone"

name=rulebook-checks
version=1.0.0

re='^gragas-plugins: \{commit: ([0-9a-f]{40})\}$'
n=$(grep -c -E -- "$re" tools.yaml) || true
[ "$n" = 1 ] || fail "gragas-plugins: $n lines of the shape the job reads, not one"
sha=$(sed -n -E "s#$re#\1#p" tools.yaml)

work=$(mktemp -d)
bash .github/ci/gragas-build.sh "$work/engine"
# plugin add writes who made the change, so the runner's settings name git, as prepare.sh writes them.
umask 022
mkdir -p "$HOME/.config/gragas"
jq -n --arg git "$(command -v git)" '{version: 1, programs: {git: $git}}' >"$HOME/.config/gragas/settings.json"
source=$work/plugins-source
git init -q "$source"
git -C "$source" fetch -q --depth 1 --no-tags https://github.com/birdtable/gragas-plugins "$sha"
git -C "$source" checkout -q --detach FETCH_HEAD
[ "$(git -C "$source" rev-parse HEAD)" = "$sha" ] || fail "gragas-plugins is not at $sha"

git rm -r -q "plugins/$name/$version"
jq --arg name "$name" 'del(.plugins[] | select(.name == $name))' plugins/lock.json >"$work/lock.json"
cp "$work/lock.json" plugins/lock.json

"$work/engine/gragas" plugin add "$source/plugins/$name/$version" --apply

# -f: a plugin's testdata may hold a .gitignore that names one of its own files.
git add -A -f plugins
echo "== the folder against gragas-plugins"
diff -r "$source/plugins/$name/$version" "plugins/$name/$version" && echo same
echo "== changed files"
git diff --cached --stat=200 HEAD -- plugins
echo "== digest"
jq -r --arg name "$name" '.plugins[] | select(.name == $name) | "\(.name)@\(.version) \(.digest)"' plugins/lock.json
echo "== plugins/lock.json"
cat plugins/lock.json
echo "== end of plugins/lock.json"
