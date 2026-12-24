#!/usr/bin/env bash
# Tries every function of release-checks.sh with input it must accept and input it must reject.
# release.sh runs this first. Run from the repository's root.
set -euo pipefail
. .github/ci/release-checks.sh

work=$(mktemp -d "${TMPDIR:-/tmp}/release-checks.XXXXXX")

# expect <0 or 1> <case> <command...>
expect() {
	local want=$1 name=$2 got=0
	shift 2
	"$@" >"$work/said" 2>&1 || got=1
	if [ "$got" != "$want" ]; then
		cat "$work/said"
		echo "::error::release-checks: case '$name' returned $got instead of $want"
		exit 1
	fi
	echo "release-checks: ok: $name"
}

# Versions are ordered as numbers, not by when or how their tags were written.
before=$work/before
git init -q "$before"
b() { git -C "$before" -c user.name=tester -c user.email=tester@example.org "$@"; }
printf '{}\n' >"$before/bundle.json"
b add bundle.json
b commit -q -m first
expect 1 "without any version tag" previous_folder "$before" "$work/none"
b tag -a -m x v3.12.0
b rm -q bundle.json
b commit -q -m second
b tag -a -m x v3.8.0
b tag -a -m x v4.0.0-rc1
taken() { previous_folder "$before" "$work/$1" && [ -f "$work/$1/bundle.json" ]; }
expect 0 "picks the largest version" taken largest
b tag -a -m x v3.13.0
expect 1 "a larger version lacking bundle.json" taken larger

form() { [ "$(release_form "$1" v2.0.0 "$2")" = "$3" ]; }
mkdir "$work/old" "$work/new" "$work/neither"
printf '{}\n' >"$work/old/bundle.json"
printf '{}\n' >"$work/new/rulebook.json"
expect 0 "the old form and a higher major: a first release" form "$work/old" 3.0.0 first
expect 1 "the old form and no higher major" release_form "$work/old" v2.0.0 2.1.0
# hooks/pre-push asks a pushed release for one file, and release_form has to take a folder that holds that file
# for the new form.
same_mark() {
	local mark
	mark=$(sed -n -E 's/.*cat-file -t "\$4:([^"]+)".*/\1/p' "$1")
	[ -n "$mark" ] || { echo "$1 asks a release for no one file"; return 1; }
	rm -f "$work/marked"/*
	printf '{}\n' >"$work/marked/$mark"
	form "$work/marked" 3.0.0 previous
}
mkdir "$work/marked"
expect 0 "the push hook's mark of a release is release_form's" same_mark hooks/pre-push
echo '[ "$(real cat-file -t "$4:bundle.json")" = blob ]' >"$work/hook"
expect 1 "a hook that asks for the old form's mark" same_mark "$work/hook"
expect 0 "the new form: planned against it" form "$work/new" 2.1.0 previous
expect 1 "neither form" release_form "$work/neither" v2.0.0 3.0.0

repo=$work/repo
git init -q "$repo"
g() { git -C "$repo" -c user.name=tester -c user.email=tester@example.org "$@"; }
g commit -q --allow-empty -m base
source=$(g rev-parse HEAD)
g commit -q --allow-empty -m next
later=$(g rev-parse HEAD)
tree=$(g rev-parse 'HEAD^{tree}')
g tag -a -m x direct "$(g commit-tree "$tree" -p "$source" -m x)"
g tag -a -m x ahead "$(g commit-tree "$tree" -p "$later" -m x)"
g tag -a -m x joined "$(g commit-tree "$tree" -p "$source" -p "$later" -m x)"
g tag -a -m x orphan "$(g commit-tree "$tree" -m x)"
expect 0 "the source as sole parent" one_parent "$repo" direct "$source"
expect 1 "another commit as parent" one_parent "$repo" ahead "$source"
expect 1 "two parents" one_parent "$repo" joined "$source"
expect 1 "an orphan commit" one_parent "$repo" orphan "$source"

again() { no_change "$1" 5.2.0; }
expect 0 "no change since this version" again 'done: nothing to release: nothing changed since 5.2.0'
expect 1 "a further release planned" again 'declined: nothing was changed: would make 5.3.0'
expect 1 "no change since some other version" again 'done: nothing to release: nothing changed since 5.1.0'
expect 1 "empty output" again ''

# tip <commit> <answer>: on_main's answer when $source stands for main.
tip() { [ "$(on_main "$repo" "$1" "$source")" = "$2" ]; }
expect 0 "main itself counts" tip "$source" yes
expect 0 "a commit beyond main does not" tip "$later" no
expect 0 "a missing commit does not" tip 1111111111111111111111111111111111111111 no
expect 0 "refuse accepts yes" main_ok refuse thing yes
expect 1 "refuse rejects no" main_ok refuse thing no
expect 1 "an empty mode rejects no" main_ok '' thing no
expect 0 "report accepts no" main_ok report thing no

# built <commit> <mode>: source_of's answer for HEAD when $source stands for main.
built() { [ "$(source_of "$repo" "$source" "$2")" = "$1" ]; }
add() {
	mkdir -p "$repo/$(dirname "$1")"
	echo sample >"$repo/$1"
	g add "$1"
	g commit -q -m "add $1"
}
g checkout -q --detach "$source"
expect 0 "HEAD on main" built "$source" refuse
add .github/workflows/sample.yml
add .github/ci/sample.sh
expect 0 "only .github differs" built "$source" refuse
add rulebook/sample
expect 1 "a difference outside .github" source_of "$repo" "$source" refuse
expect 0 "report falls back to HEAD" built "$(g rev-parse HEAD)" report
expect 1 "an unknown ref for main" source_of "$repo" refs/remotes/origin/absent refuse

# Searching a folder for the machine's paths.
mkdir "$work/built"
echo 'text' >"$work/built/plain"
expect 0 "no path inside" clean_of "$work/built" /srv/one /srv/two
echo 'see /srv/two/file' >"$work/built/leak"
expect 1 "a path inside" clean_of "$work/built" /srv/one /srv/two
expect 1 "an empty search string" clean_of "$work/built" ''

# The analyzers' tag against the module path.
mods=$work/mods
git init -q "$mods"
git -C "$mods" config user.name tester
git -C "$mods" config user.email tester@example.org
git -C "$mods" commit -q --allow-empty -m base
mkdir -p "$mods/checkers/go-analyzers"
# tagged <module path> <version>
tagged() {
	printf 'module %s\n' "$1" >"$mods/checkers/go-analyzers/go.mod"
	go_tag "$mods" HEAD "$2" && git -C "$mods" rev-parse -q --verify "refs/tags/checkers/go-analyzers/v$2" >/dev/null
}
expect 0 "version 1 on a bare path" tagged example.org/m/checkers/go-analyzers 1.6.0
expect 1 "version 1 on a /v2 path" tagged example.org/m/checkers/go-analyzers/v2 1.7.0
expect 0 "version 5 on a /v5 path" tagged example.org/m/checkers/go-analyzers/v5 5.0.0
expect 1 "version 5 on a bare path" tagged example.org/m/checkers/go-analyzers 5.1.0
expect 1 "version 6 on a /v5 path" tagged example.org/m/checkers/go-analyzers/v5 6.0.0
expect 1 "the same tag twice" tagged example.org/m/checkers/go-analyzers/v5 5.0.0

# Folders the search cannot vouch for.
mkdir "$work/empty" "$work/locked"
echo "$work/needle" >"$work/locked/file"
chmod 000 "$work/locked/file"
expect 1 "a missing folder" clean_of "$work/nowhere" "$work/needle"
expect 1 "an empty folder" clean_of "$work/empty" "$work/needle"
expect 1 "an unreadable file" clean_of "$work/locked" "$work/needle"

# Reading the version, the changed files, the history line and the title.
expect 0 "one version named" planned_number 'would make ../releases/7.4.0'
expect 1 "no version named" planned_number 'nothing was changed'
expect 1 "two versions named" planned_number $'../releases/7.4.0\n../releases/7.5.0'
rec=$(mktemp -d "$work/rec.XXXXXX")
git -C "$rec" init -q
mkdir "$rec/rulebook"
echo '{"entry":"a"}' >"$rec/rulebook/history.jsonl"
echo '{}' >"$rec/rulebook/rulebook.json"
git -C "$rec" add rulebook
git -C "$rec" -c user.name=tester -c user.email=tester@example.org commit -q -m base
plan=sha256:$(printf 'e%.0s' {1..64})
# row <when> <plan>: the old line followed by a new one.
row() { printf '{"entry":"a"}\n{"entry":"b","plan":"%s","when":"%s"}\n' "$2" "$1" >"$rec/rulebook/history.jsonl"; }
row 2030-06-07T08:09:10Z "$plan"
echo '{"changed":true}' >"$rec/rulebook/rulebook.json"
expect 0 "exactly the record files changed" records_only "$rec"
expect 0 "a well-formed new line" fixed_history "$rec" "$work/masked1"
row 2031-06-07T08:09:10Z "sha256:$(printf 'f%.0s' {1..64})"
expect 0 "a different time and hash" fixed_history "$rec" "$work/masked2"
expect 0 "both mask to the same bytes" cmp "$work/masked1" "$work/masked2"
echo '{"entry":"c"}' >>"$rec/rulebook/history.jsonl"
expect 1 "two added lines" fixed_history "$rec" "$work/masked3"
row yesterday "$plan"
expect 1 "a malformed time" fixed_history "$rec" "$work/masked3"
row 2030-06-07T08:09:10Z unset
expect 1 "a malformed hash" fixed_history "$rec" "$work/masked3"
echo '{}' >"$rec/rulebook/tested_tools.jsonl"
expect 1 "an extra changed file" records_only "$rec"
printf '      pr-title: A title\n' >"$work/title.yml"
expect 0 "a title line" pr_title "$work/title.yml" "$work/title"
echo 'name: sample' >"$work/title.yml"
expect 1 "no title line" pr_title "$work/title.yml" "$work/title"

# Plugins from the lock, checked against tools.yaml.
digest=sha256:$(printf '7%.0s' {1..64})
other=sha256:$(printf '8%.0s' {1..64})
object=$(printf '9%.0s' {1..40})
# pin <ref> <digest>: a tools.yaml line.
pin() { printf '  %s: {tag: x, object: %s, commit: %s, digest: "%s"}\n' "$1" "$object" "$object" "$2"; }
# locked <lock entries> <tools.yaml lines>
locked() {
	lk=$(mktemp -d "$work/lock.XXXXXX")
	mkdir "$lk/plugins"
	printf '{"contract":3,"plugins":[%s]}\n' "$1" >"$lk/plugins/lock.json"
	printf 'plugins:\n%s\n' "$2" >"$lk/tools.yaml"
}
pins() { locked "$@" && lock_pins "$lk"; }
entry="{\"name\":\"one\",\"version\":\"2.3.4\",\"digest\":\"$digest\"}"
second="{\"name\":\"two\",\"version\":\"2.3.4\",\"digest\":\"$digest\"}"
expect 0 "a pinned plugin" pins "$entry" "$(pin one@2.3.4 "$digest")"
expect 1 "a different digest pinned" pins "$entry" "$(pin one@2.3.4 "$other")"
expect 1 "one of two unpinned" pins "$entry,$second" "$(pin one@2.3.4 "$digest")"
expect 1 "two lines for one plugin" pins "$entry" "$(pin one@2.3.4 "$digest" && pin one@2.3.4 "$digest")"
expect 1 "no plugin locked" pins '' "$(pin one@2.3.4 "$digest")"
# A bundle not tagged yet: folder alone takes its pin, and a release refuses it.
untagged=$(printf '  one@2.3.4: {tag: x, object: untagged, commit: %s, digest: "%s"}\n' "$object" "$digest")
moded() { locked "$entry" "$untagged" && lock_pins "$lk" "$@"; }
expect 1 "an untagged pin, no mode" moded
expect 1 "an untagged pin, push" moded push
expect 0 "an untagged pin, folder" moded folder
locked "$entry" "$(pin one@2.3.4 "$digest")"
chmod 000 "$lk/plugins/lock.json"
expect 1 "an unreadable lock" lock_pins "$lk"

# The release folder carries the source's rules file, the tag holds it, and t2 is the one the tag states.
rules=$work/rules
made=$work/made
git init -q "$rules"
mkdir "$made"
r() { git -C "$rules" -c user.name=tester -c user.email=tester@example.org "$@"; }
printf 'title = "rules"\n' >"$rules/.gitleaks.toml"
r add .gitleaks.toml
r commit -q -m source
sourced=$(r rev-parse HEAD)
expect 0 "the rules file is carried" carry_rules "$rules" "$made"
expect 0 "byte for byte" cmp "$rules/.gitleaks.toml" "$made/.gitleaks.toml"
expect 1 "a folder that holds one already" carry_rules "$rules" "$made"
expect 1 "a source without one" carry_rules "$work" "$work/none"
# tagged <name> <rules file's mode and blob, or nothing> <message>: a tag on a child of the source.
tagged() {
	local index=$work/rules.index
	rm -f "$index"
	GIT_INDEX_FILE=$index r update-index --add --cacheinfo "100644,$(r hash-object -w --stdin <<<'{}'),rulebook.json"
	[ -z "$2" ] || GIT_INDEX_FILE=$index r update-index --add --cacheinfo "$2,.gitleaks.toml"
	r tag -a -m "$3" "$1" "$(r commit-tree "$(GIT_INDEX_FILE=$index r write-tree)" -p "$sourced" -m release)"
}
blob=$(r rev-parse HEAD:.gitleaks.toml)
stated="t2:$(printf 'a%.0s' {1..64})"
tagged whole "100644,$blob" "$(printf 'release\n\nfingerprint: %s' "$stated")"
tagged bare '' release
tagged longer "100644,$(printf 'title = "rules" \n' | r hash-object -w --stdin)" release
tagged run "100755,$blob" release
tagged twice "100644,$blob" "$(printf 'fingerprint: %s\nfingerprint: %s' "$stated" "$stated")"
expect 0 "the tag holds the source's rules file" carries_rules "$rules" whole "$sourced"
for name in bare longer run; do
	expect 1 "the tag $name" carries_rules "$rules" "$name" "$sourced"
done
expect 0 "the tag states its fingerprint" test "$(tag_fingerprint "$rules" whole)" = "$stated"
expect 1 "a tag that states none" tag_fingerprint "$rules" bare
expect 1 "a tag that states two" tag_fingerprint "$rules" twice

# Every path under rulebook/ that the release scripts name is in the tree. The cases above run on their own
# plants, so without this a renamed file would show only in a real release.
named_in_tree() {
	local names path missing=0
	names=$(grep -ohE 'rulebook/[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*' "$@") || return 1
	for path in $(LC_ALL=C sort -u <<<"$names"); do
		[ -e "$path" ] || { echo "$path is named and is not in the tree"; missing=1; }
	done
	return "$missing"
}
expect 0 "every named book path is there" named_in_tree .github/ci/release.sh .github/ci/release-checks.sh .github/ci/tag-scan.sh .github/workflows/release.yml
echo 'cp rulebook/gone.jsonl out/' >"$work/names"
expect 1 "a named book path that is gone" named_in_tree "$work/names"

# A release needs the example jobs and verdict green on its very tree.
printf '{"workflow_runs":[{"id":1,"event":"pull_request","head_commit":{"tree_id":"aa"}},{"id":2,"event":"push","head_commit":{"tree_id":"aa"}}]}' >"$work/runs.json"
expect 0 "the runs of a tree, and no push run" test "$(runs_of_tree aa <"$work/runs.json")" = 1
expect 0 "no run of another tree" test -z "$(runs_of_tree cc <"$work/runs.json")"
golangci='golangci-whole / validate' tsc='tsc / extra-check .github/ci/prove-tsc.sh ubuntu-latest'
# jobs_page <total> <name> <conclusion>...: one page of a run's jobs.
jobs_page() {
	local total=$1
	shift
	jq -nc --argjson t "$total" '{total_count: $t, jobs: [$ARGS.positional as $a
		| range(0; $a | length; 2) | {name: $a[.], conclusion: $a[. + 1]}]}' --args "$@"
}
# green_jobs <golangci> <tsc> <verdict>: the three conclusions.
green_jobs() { jobs_page 3 "$golangci" "$1" "$tsc" "$2" verdict "$3" | examples_green; }
expect 0 "the example jobs and verdict green" green_jobs success success success
expect 1 "golangci red" green_jobs failure success success
expect 1 "tsc skipped" green_jobs success skipped success
expect 1 "verdict red" green_jobs success success failure
expect 1 "no job at all" examples_green <<<'{"jobs":[]}'

# GitHub as planted files: run 1 holds the tree, and its jobs come in two pages, verdict on the second.
jobs_page 3 "$golangci" success "$tsc" success >"$work/jobs1"
jobs_page 3 verdict success >"$work/jobs2"
# planted <what examples_proven returns> <jobs' second page: a file> <tree>: examples_proven over those files.
planted() (
	second=$2
	api_get() {
		case $1 in
		*/runs\?*"&page=1") cat "$work/runs.json" ;;
		*/runs\?*) echo '{"workflow_runs":[]}' ;;
		*"&page=1") cat "$work/jobs1" ;;
		*"&page=2") cat "$second" ;;
		*) echo '{"total_count":3,"jobs":[]}' ;;
		esac
	}
	GITHUB_REPOSITORY=o/r
	got=0
	examples_proven "$3" || got=$?
	[ "$got" = "$1" ]
)
expect 0 "a job on the second page is read" planted 0 "$work/jobs2" aa
jobs_page 3 >"$work/short"
expect 0 "fewer jobs than total_count is no answer" planted 2 "$work/short" aa
expect 0 "a page that does not come is no answer" planted 2 "$work/gone" aa
expect 0 "no run of the tree is not proven" planted 1 "$work/jobs2" cc
refused() (
	api_get() { return 22; }
	GITHUB_REPOSITORY=o/r
	examples_gate "$1" aa
)
expect 1 "push is refused without an answer" refused push
expect 0 "a dry run reports it and passes" refused dry
# The tree's run on the second page of the runs, and a push passes once the examples are proven on it.
printf '{"workflow_runs":[{"id":3,"event":"pull_request","head_commit":{"tree_id":"bb"}}]}' >"$work/other.json"
proven() (
	api_get() {
		case $1 in
		*/runs\?*"&page=1") cat "$work/other.json" ;;
		*/runs\?*"&page=2") cat "$work/runs.json" ;;
		*/runs\?*) echo '{"workflow_runs":[]}' ;;
		*"&page=1") cat "$work/jobs1" ;;
		*"&page=2") cat "$work/jobs2" ;;
		*) echo '{"total_count":3,"jobs":[]}' ;;
		esac
	}
	GITHUB_REPOSITORY=o/r
	examples_gate "$1" aa
)
expect 0 "a run on the second page of the runs, and push passes on it" proven push

# rules_held is tried by a file of its own.
bash .github/ci/rule-gate-test.sh
