#!/usr/bin/env bash
# Each check of release-checks.sh is green on what it should take and red on each breach planted here.
# release-build.sh runs this before it builds anything. Run from the repository's root.
set -euo pipefail
. .github/ci/release-checks.sh

work=$(mktemp -d "${TMPDIR:-/tmp}/release-checks.XXXXXX")

# expect <0 or 1> <name> <command...>
expect() {
	local want=$1 name=$2 got=0
	shift 2
	"$@" >"$work/said" 2>&1 || got=1
	if [ "$got" != "$want" ]; then
		cat "$work/said"
		echo "::error::release-checks: $name: got $got, want $want"
		exit 1
	fi
	echo "release-checks: $name: $([ "$want" = 0 ] && echo green || echo red)"
}

engine() {
	printf '{"tested_set":{%s}}\n' "$1" >"$work/bundle.json"
	engine_ok "$work/bundle.json"
}
expect 0 "the named engine" engine "\"minimum_engine\":\"$min_engine\""
expect 1 "engine 0.0.0" engine '"minimum_engine":"0.0.0"'
expect 1 "another engine" engine '"minimum_engine":"0.1.0"'
expect 1 "no engine" engine ''

repo=$work/repo
git init -q "$repo"
g() { git -C "$repo" -c user.name=plant -c user.email=plant@users.noreply.github.com "$@"; }
g commit -q --allow-empty -m source
source=$(g rev-parse HEAD)
g commit -q --allow-empty -m later
later=$(g rev-parse HEAD)
tree=$(g rev-parse 'HEAD^{tree}')
g tag -a -m t good "$(g commit-tree "$tree" -p "$source" -m release)"
g tag -a -m t late "$(g commit-tree "$tree" -p "$later" -m release)"
g tag -a -m t merge "$(g commit-tree "$tree" -p "$source" -p "$later" -m release)"
g tag -a -m t root "$(g commit-tree "$tree" -m release)"
expect 0 "one parent, the source" one_parent "$repo" good "$source"
expect 1 "a parent that is a later commit" one_parent "$repo" late "$source"
expect 1 "a merge" one_parent "$repo" merge "$source"
expect 1 "no parent" one_parent "$repo" root "$source"

again() { no_change "$1" 1.5.0; }
expect 0 "a second plan of nothing" again 'done: nothing to release: nothing changed since 1.5.0'
expect 1 "a second plan with a change" again 'declined: nothing was changed: would make 1.6.0'
expect 1 "a second plan against another release" again 'done: nothing to release: nothing changed since 1.4.0'
expect 1 "a second plan that said nothing" again ''

# tip <commit> <want>: what on_main says of it, with $source as main.
tip() { [ "$(on_main "$repo" "$1" "$source")" = "$2" ]; }
expect 0 "the source is on main" tip "$source" yes
expect 0 "a later commit is not" tip "$later" no
expect 0 "an unknown commit is not" tip 0000000000000000000000000000000000000001 no
expect 0 "on main, refusing" main_ok refuse it yes
expect 1 "off main, refusing" main_ok refuse it no
expect 1 "off main, no word" main_ok '' it no
expect 0 "off main, a trial" main_ok report it no

# built <want> <off main>: what source_of says of HEAD, with $source as main.
built() { [ "$(source_of "$repo" "$source" "$2")" = "$1" ]; }
add() {
	mkdir -p "$repo/$(dirname "$1")"
	echo x >"$repo/$1"
	g add "$1"
	g commit -q -m "add $1"
}
g checkout -q --detach "$source"
expect 0 "the source is HEAD itself" built "$source" refuse
add .github/workflows/build.yml
add .github/ci/build.sh
expect 0 "the build's own files on main's commit" built "$source" refuse
add rulebook/added
expect 1 "a file outside .github on top" source_of "$repo" "$source" refuse
expect 0 "a trial builds what it adds" built "$(g rev-parse HEAD)" report
expect 1 "no main at all" source_of "$repo" refs/remotes/origin/none refuse
