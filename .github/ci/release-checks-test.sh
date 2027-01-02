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

# A release planted one byte past the bound is red.
weight=$(git -C "$before" archive --format=tar 'v3.12.0^{commit}' | wc -c)
weight=$((weight))
expect 0 "a release as heavy as the bound" release_weight "$before" v3.12.0 "$weight"
expect 1 "a release one byte past the bound" release_weight "$before" v3.12.0 "$((weight - 1))"
expect 1 "no such tag to weigh" release_weight "$before" v9.9.9 "$weight"

form() { [ "$(release_form "$1" v2.0.0)" = "$2" ]; }
mkdir "$work/new" "$work/neither"
printf '{}\n' >"$work/new/rulebook.json"
# hooks/pre-push asks a pushed release for one file, and release_form has to take a folder that holds that file.
same_mark() {
	local mark
	mark=$(sed -n -E 's/.*cat-file -t "\$4:([^"]+)".*/\1/p' "$1")
	[ -n "$mark" ] || { echo "$1 asks a release for no one file"; return 1; }
	rm -f "$work/marked"/*
	printf '{}\n' >"$work/marked/$mark"
	form "$work/marked" previous
}
mkdir "$work/marked"
expect 0 "the push hook's mark of a release is release_form's" same_mark hooks/pre-push
echo '[ "$(real cat-file -t "$4:bundle.json")" = blob ]' >"$work/hook"
expect 1 "a hook that asks for another file" same_mark "$work/hook"
expect 0 "a folder with rulebook.json: planned against it" form "$work/new" previous
expect 1 "no rulebook.json" release_form "$work/neither" v2.0.0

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

# The analyzers' tag: its major is the module path's, its minor the next after the last one tagged.
mods=$work/mods
git init -q "$mods"
git -C "$mods" config user.name tester
git -C "$mods" config user.email tester@example.org
mkdir -p "$mods/checkers/go-analyzers"
# tagged <tag wanted, "" for none> <module path> <content>: commits a release of them and tags it.
tagged() {
	printf 'module %s\n' "$2" >"$mods/checkers/go-analyzers/go.mod"
	echo "$3" >"$mods/checkers/go-analyzers/a.go"
	git -C "$mods" add -A && git -C "$mods" commit -q --allow-empty -m release &&
		go_tag "$mods" "$mods" HEAD && [ "$gotag" = "$1" ] &&
		{ [ -z "$1" ] || git -C "$mods" rev-parse -q --verify "refs/tags/$1" >/dev/null; }
}
p=example.org/m/checkers/go-analyzers
a=checkers/go-analyzers
expect 1 "a module path with no major" tagged "" $p one
expect 0 "the first tag" tagged $a/v3.0.0 $p/v3 one
expect 0 "the same analyzers again" tagged "" $p/v3 one
expect 0 "changed analyzers" tagged $a/v3.1.0 $p/v3 two
git -C "$mods" tag $a/v3.9.0
git -C "$mods" tag $a/v3.10.0
expect 0 "3.10 is past 3.9" tagged $a/v3.11.0 $p/v3 three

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

# A proof in a build clone: what it leaves is out of records_only's sight, and one file more than the two is not.
made=$(mktemp -d "$work/made.XXXXXX")
git -C "$made" init -q
mkdir -p "$made/rulebook/proof" "$made/checkers/one/dist" "$made/node_modules/eslint"
echo a >"$made/rulebook/history.jsonl"
echo '{}' >"$made/rulebook/rulebook.json"
git -C "$made" add rulebook
git -C "$made" -c user.name=tester -c user.email=tester@example.org commit -q -m base
echo b >"$made/rulebook/history.jsonl"
echo '{"changed":true}' >"$made/rulebook/rulebook.json"
echo '{}' >"$made/rulebook/proof/grid.json"
echo built >"$made/checkers/one/dist/index.js"
echo installed >"$made/node_modules/eslint/index.js"
ln -s .. "$made/node_modules/gragas-rules"
expect 1 "a proof's files, not kept out" records_only "$made"
keep_proof_out "$made" one
expect 0 "a proof's files, kept out" records_only "$made"
echo '{}' >"$made/rulebook/proof/other.json"
expect 1 "one file more than the two, beside the grid" records_only "$made"

# The rules a build proves.
rows=$(mktemp -d "$work/rows.XXXXXX")
mkdir -p "$rows/rulebook/lang/ts/rules"
printf '%s\n' '{"name":"mine"}' '{"name":"go-analyzers"}' '{"name":"theirs","from":"elsewhere"}' >"$rows/rulebook/checkers.jsonl"
# rule <id> <status> <checker>
rule() { printf '{"id":"%s","status":"%s","bindings":[{"checker":"%s","severity":"%s","rung":%s},{"tool":"tsc"}]}\n' "$1" "$2" "$3" "${4:-error}" "${5:-1}"; }
{
	rule a.1 active mine
	rule a.2 trial mine
	rule a.3 retired mine
	rule a.4 active go-analyzers
	rule a.5 active theirs
	rule a.6 proposed mine
	rule a.7 active mine off
	rule a.8 active mine error 6
} >"$rows/rulebook/lang/ts/rules/a.jsonl"
proved() { [ "$(proved_rules "$rows")" = $'a.1 mine\na.2 mine\na.6 mine' ]; }
expect 0 "every binding gragas holds to a proof" proved

# own_proven: the grid's cells judge the proof of our own checkers, since prove ends on findings for each of them.
ob=$work/ownbook
mkdir -p "$ob/rulebook/a/b/rules"
echo '{"name":"mine"}' >"$ob/rulebook/checkers.jsonl"
echo '{"id":"o.1","status":"active","bindings":[{"tool":"eslint","checker":"mine","pair":1},{"tool":"eslint","checker":"mine","pair":2},{"tool":"ast-grep","pair":1}]}' \
	>"$ob/rulebook/a/b/rules/c.jsonl"
echo '{"ended":"findings"}' >"$ob/findings"
echo '{"ended":"failed"}' >"$ob/failed"
# ocell <digest> <result> [<level>]
ocell() { printf '{"binding":"o.1#%s","tool":"eslint","result":"%s"%s}' "$1" "$2" "${3-,\"reached_level\":\"isolated\"}"; }
# own_case <exit> <report> <cell>...
own_case() {
	local code=$1 report=$2 cells
	shift 2
	cells=$(IFS=,; echo "$*")
	printf '{"cells":[%s]}\n' "$cells" >"$ob/grid"
	own_proven "$ob" "$code" "$ob/$report" "$ob/grid"
}
expect 0 "prove ends 0 and each binding has its passing cell" own_case 0 findings "$(ocell 0 pass)" "$(ocell 1 pass)"
expect 0 "prove ends on findings, and the cells pass" own_case 1 findings "$(ocell 0 pass)" "$(ocell 1 pass)"
expect 1 "prove failed, under the same exit" own_case 1 failed "$(ocell 0 pass)" "$(ocell 1 pass)"
expect 1 "prove was not ready" own_case 4 findings "$(ocell 0 pass)" "$(ocell 1 pass)"
expect 1 "a cell of our checker is missing" own_case 1 findings "$(ocell 0 pass)"
expect 1 "a cell of our checker failed" own_case 1 findings "$(ocell 0 pass)" "$(ocell 1 fail)"
expect 1 "a cell with no level" own_case 1 findings "$(ocell 0 pass)" "$(ocell 1 pass '')"

# prove_checkers of a build that is handed the joined grid: it lays out and reads, and proves nothing.
eval "$(sed -n '/^prove_checkers() {/,/^}/p' .github/ci/release.sh)"
# laid_case <cell>...: the joined grid holds those cells; gragas and npm only say that they ran.
laid_case() (
	run=$(mktemp -d "$work/laid.XXXXXX")
	mkdir -p "$run/b1/clone/.git/info" "$run/b1/clone/checkers/mine" "$run/b1/checkers/mine/dist"
	cp -R "$ob/rulebook" "$run/b1/clone/"
	echo built >"$run/b1/checkers/mine/dist/index.js"
	cells=$(IFS=,; echo "$*")
	printf '{"cells":[%s]}\n' "$cells" >"$run/grid.json"
	work=$run
	mode=dry
	gragas() { echo "gragas ran"; return 1; }
	npm() { echo "npm ran"; return 1; }
	fail() {
		echo "::error::$1"
		exit 1
	}
	prove_checkers 1
	[ -f "$run/b1/clone/checkers/mine/dist/index.js" ] && [ -L "$run/b1/clone/node_modules/gragas-rules" ] &&
		grep -q -x /checkers/mine/dist/ "$run/b1/clone/.git/info/exclude"
)
# laid_refused <cell>...: red for the rule's unproven cell, and with no tool run.
laid_refused() {
	local said
	! said=$(laid_case "$@" 2>&1) && grep -q 'o.1 under eslint is not proven' <<<"$said" && ! grep -q ' ran$' <<<"$said"
}
expect 0 "the joined cells pass: dist and the link are laid out, and no tool runs" laid_case "$(ocell 0 pass)" "$(ocell 1 pass)"
expect 0 "a cell of ours is missing from the joined grid" laid_refused "$(ocell 0 pass)"
expect 0 "a cell of ours failed in the joined grid" laid_refused "$(ocell 0 pass)" "$(ocell 1 fail)"
expect 0 "a cell of ours in the joined grid has no level" laid_refused "$(ocell 0 pass)" "$(ocell 1 pass '')"
# A sandbox setting there holds every program at the level sandboxed, where no checker of ours is loaded.
expect 1 "release.sh sets no sandbox where it proves the checkers" grep -q -F .sandbox <(declare -f prove_checkers)

# A grid does not say which binding of a rule a cell is of, so the rule's plain cells are counted with ours.
mb=$work/mixedbook
mkdir -p "$mb/rulebook/a/b/rules"
cp "$ob/rulebook/checkers.jsonl" "$mb/rulebook/"
echo '{"id":"o.1","status":"active","bindings":[{"tool":"eslint","pair":1},{"tool":"eslint","pair":2},{"tool":"eslint","checker":"mine","pair":3}]}' \
	>"$mb/rulebook/a/b/rules/c.jsonl"
mixed_case() {
	local cells
	cells=$(IFS=,; echo "$*")
	printf '{"cells":[%s]}\n' "$cells" >"$mb/grid"
	own_cells "$mb" "$mb/grid" "$mb/unproven"
}
expect 0 "a rule of plain pairs and one of ours, each with its cell" mixed_case "$(ocell 0 pass)" "$(ocell 1 pass)" "$(ocell 2 pass)"
expect 1 "one cell short in a rule of plain pairs and one of ours" mixed_case "$(ocell 0 pass)" "$(ocell 1 pass)"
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
	printf '{"contract":4,"plugins":[%s]}\n' "$1" >"$lk/plugins/lock.json"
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
	# The repository's own name, as an API address holds it, is no path of the book. The proof grid and its folder, where
	# the name ends at its closing quote, are made by a build in its clone and are never in the tree.
	names=$(sed 's#birdtable/rulebook##g; s#rulebook/proof/grid\.json##g; s#rulebook/proof"#"#g' "$@" | grep -oE 'rulebook/[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*') || return 1
	for path in $(LC_ALL=C sort -u <<<"$names"); do
		[ -e "$path" ] || { echo "$path is named and is not in the tree"; missing=1; }
	done
	return "$missing"
}
expect 0 "every named book path is there" named_in_tree .github/ci/release.sh .github/ci/release-checks.sh .github/ci/tag-scan.sh .github/workflows/release.yml
echo 'cp rulebook/gone.jsonl out/' >"$work/names"
expect 1 "a named book path that is gone" named_in_tree "$work/names"
echo 'cp rulebook/checkers.jsonl rulebook/proof/other.json' >"$work/names"
expect 1 "another file of the proof folder is still held" named_in_tree "$work/names"
echo 'mkdir -p "$clone/rulebook/proof"; cp rulebook/checkers.jsonl out/' >"$work/names"
expect 0 "the folder a build makes for the grid" named_in_tree "$work/names"
echo 'curl https://api.github.com/repos/birdtable/rulebook/actions/runs; cp rulebook/rulebook.json out/' >"$work/names"
expect 0 "the repository's own name is no book path" named_in_tree "$work/names"

d=sha256:$(printf 'a%.0s' {1..64})
plan="[{\"name\":\"one\",\"version\":\"1.0.0\",\"digest\":\"$d\",\"grants\":[{\"id\":\"one\"}]}]"
expect 0 "every plugin the plan shows is pinned, and a pin more is nothing" shown_pinned "$plan" "one@1.0.0 $d"$'\n'"two@1.0.0 $d"
expect 1 "a pin with one digit changed" shown_pinned "$plan" "one@1.0.0 ${d%?}b"
expect 1 "a plugin the lock does not pin" shown_pinned "$plan" "two@1.0.0 $d"
expect 1 "a plan that shows no plugin" shown_pinned '[]' "one@1.0.0 $d"
yes="[{\"name\":\"one\",\"version\":\"1.0.0\",\"digest\":\"$d\",\"approved\":true}]"
expect 0 "a pin shown approved at its digest" approved_at "$yes" "one@1.0.0 $d"
expect 1 "a pin shown, and not approved" approved_at "${yes/:true/:false}" "one@1.0.0 $d"
expect 1 "a pin approved at another digest" approved_at "$yes" "one@1.0.0 ${d%?}b"
expect 1 "a pin the answer does not show" approved_at "$yes" "one@1.0.0 $d"$'\n'"two@1.0.0 $d"

two="one@1.0.0 $d"$'\n'"two@1.0.0 $d"
half="[${yes:1:${#yes}-2},{\"name\":\"two\",\"version\":\"1.0.0\",\"digest\":\"$d\",\"approved\":false}]"
expect 0 "a pin neither shown nor named is nothing" already_approved "$yes" "$two" one
expect 1 "a named pin the answer does not show" already_approved "$yes" "$two" two
expect 1 "a plugin shown and not approved, though not named" already_approved "$half" "$two" one

# The lock's digests are gragas's own, so this is bundle_sum against gragas.
locked=$(lock_pins . folder)
expect 0 "every plugin folder sums to its lock digest" shipped_pins . "$locked"
expect 1 "a pin that its folder does not sum to" shipped_pins . "${locked%?}x"

# A fixed answer, worked out by gragas's spelling apart from the shell's: a release's two files of eight versions.
two_files="actionlint@6.1.0 sha256:45dd3c9e9f943541c697340e9f4c6a628516d5d4f9a6f4e406b60db418f34bca
agnix@5.0.2 sha256:3350e7e37907f144d07f5a43ae1f1d81e3cdef7212fa85b991fe41048b197f8c
ast-grep@5.0.1 sha256:07a81f1b549f28c57e3022c45bf2ac672e3a5fff6d4fad3017a2a1a10d45e6b5
eslint@5.2.0 sha256:ec1ab4a868e4eab66f70a94307d30cbf647dd4a9e92a9cd822fedc06be359439
golangci-lint@8.0.0 sha256:35ab463229185c3bd6763876df86264748e36b52fb3ce413fbc1f06c0b0acca0
markdownlint-cli2@4.0.1 sha256:9c4cc3538c343660dab10bae290522fe3ea41c9000a7d5601be0b04286cc808b
tsc@5.0.2 sha256:1e715c8640418b2e5c5fefe4894f575775765c1f13625c8535d118b69682af57
zizmor@5.1.0 sha256:7288bcead185fe72fda0c0b98799c6a57515f0bca91fc76c033ddc8dc0a63337"
# two_files_sum: each of those versions, held to its own folder's digest first, sums to the fixed answer.
two_files_sum() {
	local ref rest pins
	pins=$(while read -r ref rest; do
		printf '%s ' "$ref"
		(cd "plugins/${ref%@*}/${ref#*@}" && find . -type f | sed 's|^\./||' | bundle_sum .)
	done <<<"$two_files") || return 1
	[ "$(shipped_pins . "$pins")" = "$two_files" ]
}
expect 0 "a release's two files sum as gragas sums them" two_files_sum

# go-pairs runs the Go analyzers over their examples and proves no rule: a rule held by them waits, with go named,
# and a record under that name is refused.
gobook=$work/gobook
mkdir -p "$gobook/book/x/y/rules" "$gobook/pairs/x.a.1/1"
echo '{"id":"x.a.1","status":"active","strength":"must","bindings":[{"tool":"go","pair":1,"rung":1}]}' >"$gobook/book/x/y/rules/a.jsonl"
: >"$gobook/proven"
go_waits() {
	standing_of aaaa "$gobook/pairs" "$gobook/proven" "$gobook/book" "$pairs_tools" |
		jq -e '.rules[0] | .pairs == "later" and .tools == ["go"]'
}
expect 0 "a rule of a Go analyzer waits for its pairs" go_waits
go_named() { echo '{"artifacts":[{"name":"pairs-ran-go","expired":false}]}' | pairs_names; }
expect 1 "a pairs record that names go" go_named

# release_differs names what a placed release adds, lacks or holds differently, and leaves its node_modules out.
tagged=$work/differs-tag placed=$work/differs-app/node_modules/gragas-rules
mkdir -p "$tagged/a" "$placed/a" "$placed/node_modules/other"
echo '{"devDependencies":{"gragas-rules":"x"}}' >"$work/differs-app/package.json"
git init -q "$work/differs-app"
echo one >"$tagged/kept" && echo two >"$tagged/a/changed" && echo three >"$tagged/a/gone"
git init -q "$tagged" && git -C "$tagged" add . && git -C "$tagged" -c user.name=tester -c user.email=tester@example.org commit -q -m one
git -C "$tagged" tag v1.0.0
cp "$tagged/kept" "$placed/kept" && echo other >"$placed/a/changed" && echo new >"$placed/new" && echo dep >"$placed/node_modules/other/f"
differs() {
	[ "$(release_differs "$work/differs-app" "$tagged" v1.0.0 | tail -n +2)" = $'added: new\ndifferent: a/changed\nmissing: a/gone' ]
}
expect 0 "a placed release's differences are named" differs

# rules_held is tried by a file of its own, and so are the files a project is set up with and the judgement of a
# proof.
bash .github/ci/rule-gate-test.sh
bash .github/ci/gragas-project-test.sh
bash .github/ci/prove-test.sh
bash .github/ci/join-cells-test.sh
