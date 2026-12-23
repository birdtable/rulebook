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

expect 0 "the expected number" version_ok "$next_version"
expect 1 "another number" version_ok 1.6.0
expect 1 "no number" version_ok ''

# The previous release is taken only from the pinned tag object.
before=$work/before
git init -q "$before"
printf 'held\n' >"$before/bundle.json"
git -C "$before" add bundle.json
git -C "$before" -c user.name=plant -c user.email=plant@users.noreply.github.com commit -q -m release
git -C "$before" -c user.name=plant -c user.email=plant@users.noreply.github.com tag -a -m t "$previous_tag"
# taken <pinned object> <folder>
taken() {
	local previous_object=$1
	previous_folder "$before" "$work/$2" && [ -f "$work/$2/bundle.json" ]
}
expect 0 "the pinned previous release" taken "$(git -C "$before" rev-parse "refs/tags/$previous_tag")" pinned
expect 1 "another object under the previous tag" taken "$previous_object" other
git -C "$before" tag -d "$previous_tag" >/dev/null
expect 1 "no previous tag" taken "$previous_object" none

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

# What is read over the built folder.
mkdir "$work/built"
echo 'a rule' >"$work/built/rules"
expect 0 "a built folder with no machine path" clean_of "$work/built" /home/x /tmp/build
echo 'built in /tmp/build/x' >"$work/built/note"
expect 1 "a built file with a machine path" clean_of "$work/built" /home/x /tmp/build
expect 1 "an empty path to look for" clean_of "$work/built" ''

# The run a release's artifact is taken from.
sha=1111111111111111111111111111111111111111
# runs <event> <branch> <conclusion> <head repository> <sha>
runs() {
	printf '{"workflow_runs":[{"id":7,"repository":{"full_name":"birdtable/rulebook"},"head_repository":{"full_name":"%s"},"path":".github/workflows/release-build.yml","event":"%s","head_branch":"%s","head_sha":"%s","conclusion":"%s"}]}\n' \
		"$4" "$1" "$2" "$5" "$3" >"$work/runs.json"
	pick_run "$work/runs.json" "$sha"
}
b=$release_branch
expect 0 "a push to the release branch" runs push "$b" success birdtable/rulebook "$sha"
expect 1 "a pull request's run at the same commit" runs pull_request "$b" success birdtable/rulebook "$sha"
expect 1 "a dispatch" runs workflow_dispatch "$b" success birdtable/rulebook "$sha"
expect 1 "a push to a trial branch" runs push release-build/trial/1.5.0 success birdtable/rulebook "$sha"
expect 1 "a push to main" runs push main success birdtable/rulebook "$sha"
expect 1 "a run that was not green" runs push "$b" failure birdtable/rulebook "$sha"
expect 1 "a fork's run" runs push "$b" success someone/rulebook "$sha"
expect 1 "a run at another commit" runs push "$b" success birdtable/rulebook 2222222222222222222222222222222222222222

# What a bundle's tag releases.
g tag -a -m t v1.0.0 "$(g commit-tree "$tree" -p "$source" -m release)"
g bundle create -q "$work/one.bundle" refs/tags/v1.0.0 "^$source"
g bundle create -q "$work/two.bundle" refs/tags/v1.0.0 refs/tags/good "^$source"
expect 0 "a bundle of one version tag" tag_facts "$repo" "$work/one.bundle"
expect 1 "a bundle of two tags" tag_facts "$repo" "$work/two.bundle"

# The run's commit against main.
take=$work/take
git init -q "$take"
k() { git -C "$take" -c user.name=plant -c user.email=plant@users.noreply.github.com "$@"; }
# put <path>: a commit that adds it.
put() {
	mkdir -p "$take/$(dirname "$1")"
	echo x >"$take/$1"
	k add "$1"
	k commit -q -m "$1"
	k rev-parse HEAD
}
released=$(put rule)
onbuild=$(put .github/job)
dirty=$(put other)
k switch -q --detach "$released"
quiet=$(put .github/later)
moved=$(put later-rule)
expect 0 "the job on main's commit" take_ok "$take" "$onbuild" "$released" "$released"
expect 0 "main moved in .github alone" take_ok "$take" "$onbuild" "$released" "$quiet"
expect 1 "main moved with a rule" take_ok "$take" "$onbuild" "$released" "$moved"
expect 1 "a file outside .github on the run's commit" take_ok "$take" "$dirty" "$released" "$released"
expect 1 "another source than main's" take_ok "$take" "$onbuild" "$onbuild" "$released"

# The second job, which rebuilds.
jobs() { printf '{"jobs":[{"name":"build","conclusion":"success"}%s]}' "$1" >"$work/jobs.json"; }
second() { jobs "$1" && job_green "$work/jobs.json" rebuild; }
expect 0 "the second job green" second ',{"name":"rebuild","conclusion":"success"}'
expect 1 "the second job skipped" second ',{"name":"rebuild","conclusion":"skipped"}'
expect 1 "the second job failed" second ',{"name":"rebuild","conclusion":"failure"}'
expect 1 "the second job still running" second ',{"name":"rebuild","conclusion":null}'
expect 1 "no second job" second ''

# What clean_of cannot read.
mkdir "$work/empty" "$work/locked"
echo "$work/secret-path" >"$work/locked/held"
chmod 000 "$work/locked/held"
expect 1 "a folder that is not there" clean_of "$work/nowhere" "$work/secret-path"
expect 1 "a folder with no file" clean_of "$work/empty" "$work/secret-path"
expect 1 "a file that cannot be read" clean_of "$work/locked" "$work/secret-path"

# The artifact's files.
# files <name>...: a folder holding them, SHA256SUMS naming the bundle and release.txt.
files() {
	art=$(mktemp -d "$work/art.XXXXXX")
	for f in "$@"; do echo "$f" >"$art/$f"; done
	(cd "$art" && sha256sum v1.5.0.bundle release.txt >SHA256SUMS)
}
held() { files "$@" && release_files "$art"; }
expect 0 "the three files" held v1.5.0.bundle release.txt
expect 1 "a second bundle" held v1.5.0.bundle release.txt v1.6.0.bundle
expect 1 "another file" held v1.5.0.bundle release.txt notes
short() { files v1.5.0.bundle release.txt && (cd "$art" && sha256sum release.txt >SHA256SUMS) && release_files "$art"; }
expect 1 "a bundle no sum names" short

# origin's main, as the clone last saw it.
git init -q --bare "$work/server"
git -C "$take" push -q "$work/server" "$released:refs/heads/main"
git clone -q "$work/server" "$work/seen"
expect 0 "main just fetched" main_fresh "$work/seen"
git -C "$take" push -q "$work/server" "$moved:refs/heads/main"
expect 1 "main moved since the fetch" main_fresh "$work/seen"

# The tag object release.txt names.
k tag -a -m v9.0.0 v9.0.0 "$released"
named() { echo "tag v9.0.0 $1" >"$work/named.txt" && tag_object "$take" "$work/named.txt"; }
expect 0 "the tag object named" named "$(k rev-parse refs/tags/v9.0.0)"
expect 1 "another tag object" named "$released"

# The plugins a build approves: the lock's, each only where tools.yaml pins it once at its digest.
digest=sha256:$(printf 'a%.0s' {1..64})
other=sha256:$(printf 'b%.0s' {1..64})
object=$(printf '1%.0s' {1..40})
# pin <ref> <digest>: that plugin's line in tools.yaml.
pin() { printf '  %s: {tag: t, object: %s, commit: %s, digest: "%s"}\n' "$1" "$object" "$object" "$2"; }
# locked <entries of the lock> <tools.yaml lines>
locked() {
	lk=$(mktemp -d "$work/lock.XXXXXX")
	mkdir "$lk/plugins"
	printf '{"contract":3,"plugins":[%s]}\n' "$1" >"$lk/plugins/lock.json"
	printf 'plugins:\n%s\n' "$2" >"$lk/tools.yaml"
}
pins() { locked "$@" && lock_pins "$lk"; }
entry="{\"name\":\"a\",\"version\":\"1.0.0\",\"digest\":\"$digest\"}"
second="{\"name\":\"b\",\"version\":\"1.0.0\",\"digest\":\"$digest\"}"
expect 0 "a locked plugin tools.yaml pins" pins "$entry" "$(pin a@1.0.0 "$digest")"
expect 1 "a digest tools.yaml does not pin" pins "$entry" "$(pin a@1.0.0 "$other")"
expect 1 "a second plugin with no pin" pins "$entry,$second" "$(pin a@1.0.0 "$digest")"
expect 1 "a plugin pinned twice" pins "$entry" "$(pin a@1.0.0 "$digest" && pin a@1.0.0 "$digest")"
expect 1 "an empty lock" pins '' "$(pin a@1.0.0 "$digest")"
locked "$entry" "$(pin a@1.0.0 "$digest")"
chmod 000 "$lk/plugins/lock.json"
expect 1 "a lock that cannot be read" lock_pins "$lk"
