#!/usr/bin/env bash
# Adds each plugin to an empty plugins/ with gragas plugin add, from the one commit of gragas-plugins
# that tools.yaml pins, and prints what changed, each digest and the new plugins/lock.json. A person
# takes the result from the log: nothing is pushed or uploaded, and nothing is approved.
#
# A throwaway workflow on a trial branch runs it: the tree that is released holds none.
#
# It starts from no lock because gragas refuses a version that is locked at other files. It changes
# the checkout it runs in, so it runs on a runner alone.
#
# usage: bash .github/ci/lock-plugins.sh
set -euo pipefail

fail() {
	echo "::error::$1"
	exit 1
}
[ "${GITHUB_ACTIONS:-}" = true ] || fail "this changes plugins/ and runs on a hosted runner alone"

# The plugins the lock holds, those a binding names, and go, whose row waits for its lock line.
plugins="actionlint agnix ast-grep changie claude-code commitlint conftest cspell dependency-cruiser eslint gitleaks go
golangci-lint goreleaser html-validate jscpd knip lychee markdownlint-cli2 publint rulebook-checks shellcheck
spectral squawk stylelint syncpack tsc zizmor"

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

git rm -r -q plugins

# Each one is tried, so that one run names every plugin that is refused.
refused=
for name in $plugins; do
	# The plugin's folder holds other folders too. With two versions a person chooses, so the job ends.
	version=$(find "$source/plugins/$name" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$') || true
	[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "$name: not exactly one version folder at $sha"
	echo "::group::$name $version"
	"$work/engine/gragas" plugin add "$source/plugins/$name/$version" --apply || refused="$refused $name@$version"
	echo "::endgroup::"
done

# -f: a plugin's testdata may hold a .gitignore that names one of its own files.
git add -A -f plugins
echo "== changed files"
git diff --cached --stat=200 -- plugins
echo "== digests"
jq -r '.plugins[] | "\(.name)@\(.version) \(.digest)"' plugins/lock.json
echo "== plugins/lock.json"
cat plugins/lock.json
echo "== end of plugins/lock.json"
[ -z "$refused" ] || fail "not added:$refused"
