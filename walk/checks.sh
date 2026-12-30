#!/usr/bin/env bash
# A trial, read by a person and never merged. It builds, from this commit, the release the rulebook would
# publish, and shows four things on it: A, a project runs one of the rulebook's own checks from the installed
# release, green on right code and red on a planted fault; B, a check by a publisher the project has not said
# yes to is asked about first, and is not run before the answer; C, a check that a rule binds, where init writes
# its config itself in a project the rule reaches, and writes none in a project it does not reach; D, a project
# that opts in to claude-review gets the review file. It approves plugins, so it runs on a hosted runner alone.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard walk/checks.sh
. .github/ci/gragas-project.sh

# The one place that names the gragas under test: the one tools.yaml pins.
GRAGAS=2c40d2be77581e1605a01aa072f49a1f88f64933
PUBLISHER=birdtable

work=$(mktemp -d "${RUNNER_TEMP:?}/checks.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
build_gragas "$GRAGAS"
source=$work/build/source
fetch_tools
rulebook_source
echo "this head releases $version, gragas $GRAGAS" | tee -a "${GITHUB_STEP_SUMMARY:?}"
# A build from a sha has no version stamp, and calls itself older than the release asks for.
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
stamped "$work/stamped/gragas" ""
gragas=$work/stamped/gragas
# The release as a project installs it: a package, packed.
package=$(jq -er .name "$work/rulebook/package.json")
tarball=$work/$(cd "$work/rulebook" && npm pack --silent --ignore-scripts --pack-destination "$work" | tail -n 1)

red=0
say() { echo "STEP $*"; echo "$*" >>"${GITHUB_STEP_SUMMARY:?}"; }
# want <code> <words or -> <what> <command>...: the end code, and the words where some are given. The words are
# searched with the lines joined, since gragas breaks its screen at a width.
want() {
	local wanted=$1 expect=$2 what=$3 code=0 seen=yes
	shift 3
	echo "--- $what"
	"$@" >"$work/out" 2>&1 || code=$?
	cat "$work/out"
	[ "$expect" = - ] || grep -q -F -e "$expect" <<<"$(tr -s '[:space:]' ' ' <"$work/out")" || seen=no
	say "$what | wanted $wanted | got $code | words: $seen"
	[ "$code" = "$wanted" ] && [ "$seen" = yes ] || red=1
}

# start <folder>: an empty Go project with one service that writes the one store its list names.
start() {
	mkdir -p "$1/services/shop"
	git -C "$1" init -q -b main
	printf 'node_modules/\n' >"$1/.gitignore"
	printf 'module example.invalid/try\n\ngo 1.27\n' >"$1/go.mod"
	printf 'package main\n\nfunc main() {}\n' >"$1/main.go"
	printf 'package shop\n\nconst add = "insert into orders (id) values ($1)"\n' >"$1/services/shop/shop.go"
	printf '{"stores":["orders"],"events":[],"flows":{}}\n' >"$1/services/shop/writes.json"
	committed "$1" empty
}
# words <kind> [part]: what init is told of a new Go project of that kind, the publisher's yes aside. A rule reaches
# a project only where the project has the rule's part, and a kind brings none.
words() {
	new=(--kind project --rulebook gragas-rules --from "$from" --version "$version" --tags "part:go${2:+,part:$2},kind:$1")
}

# runner <folder>: the release's own program, over the project's commit, as the step of a CI job would run it.
runner() {
	local installed=$1/node_modules/$package rows table
	# The table's sum is the release's, read at its tag: never that of the files under test.
	rows=$(git -C "$from" ls-tree -r --name-only "v$version" | grep -E '(^|/)checkers\.jsonl$')
	table=$(git -C "$from" show "v$version:$rows" | sha256sum | cut -d ' ' -f 1)
	in_project "$1" "$work/home-runner" env GRAGAS_BASE_REF=base \
		node "$installed/checkers/rulebook-checks/run.mjs" --config checks.json --table "sha256:$table"
}

# installed <folder>: the packed release in the project's node_modules.
installed() {
	(cd "$1" && npm install --ignore-scripts --no-save --no-package-lock --no-audit --no-fund "$tarball")
}

# set_to_go <folder>: after init, what a person does before a green check: the pinned files, the plugins' approval
# and tools, the tool configs and CI, and the one exception a new Go project takes.
set_to_go() {
	gg "$1" fetch --apply
	# shellcheck disable=SC2086
	add_plugins "$1" $locked
	configure "$1" go
	exempt_tiers "$1"
}

# untouched <folder>: fails, naming them, where a file is new, changed or ignored.
untouched() {
	local left
	left=$(git -C "$1" status --porcelain --ignored) || return 1
	echo "$left"
	[ -z "$left" ]
}

# B first: nothing is said yes to yet.
b=$work/b
start "$b"
git -C "$b" branch -f base
words cli
want 6 'Checks by publishers this project has not said yes to' "B: the plan of a new project asks about $PUBLISHER" \
	gg "$b" init "${new[@]}"
want 5 "--publisher $PUBLISHER" "B: unanswered, with --apply and nobody to answer: refused" \
	gg "$b" init "${new[@]}" --apply
want 0 - "B: nothing was written" untouched "$b"

# A: the yes is the flag, on this runner alone, and then the plugins' approval.
a=$work/a
start "$a"
words cli
yes=("${new[@]}" --publisher "$PUBLISHER")
approve_release "$a" "${yes[@]}"
want 0 - "A: init with the publisher's yes" gg "$a" init "${yes[@]}" --apply
want 0 true "A: the pin holds the yes" jq -e --arg p "$PUBLISHER" '.rulebooks[0].publishers == [$p]' "$a/.gragas/pin.json"
set_to_go "$a"
installed "$a"
# No rule of this release binds one of these checks yet, so init writes no config for them: the project's own.
jq -n '{checks: {"name-lists/write-list": {rules: ["arch.measures.7"], level: "error", files: [], exempt: []}}}' >"$a/checks.json"
committed "$a" set-up
git -C "$a" branch -f base
want 0 '0 findings, 0 not judged; not red: 0 listed' "A: the installed check, on right code" runner "$a"
printf 'package shop\n\nconst drop = "delete from users"\n' >"$a/services/shop/drop.go"
committed "$a" fault
want 1 'finding name-lists/write-list services/shop/drop.go:3' "A: the installed check, on the planted fault" runner "$a"

# B again, on a project that was set up: its pin no longer says yes.
# The same project ends 0 with the yes, so the 1 below is the publisher's and no missing tool or wiring of another's.
want 0 - "B: with the yes in its pin, check ends 0" gg "$a" check
jq 'del(.rulebooks[0].publishers)' "$a/.gragas/pin.json" >"$work/pin.json"
cp "$work/pin.json" "$a/.gragas/pin.json"
committed "$a" unsaid
want 1 'has not said yes to that' "B: check names the check nobody said yes to" gg "$a" check
want 1 'a publisher .gragas/pin.json does not name, so it was not run' "B: the runner does not run it" runner "$a"
want 1 '0 findings, 1 not judged' "B: and it says that nothing was judged" runner "$a"

# C: a check a rule binds. No rule of this release binds one, so in this job's own checkout the rulebook-checks
# plugin is added and one rule is bound to the check, and a release is built from that. The rule keeps its scope,
# services: init in a service writes the check's config and prints the line that runs it, and init in a command
# line program writes neither.
PLUGIN=26203324f39c0b350728fc79550e4ea6bb0f43c3
rule=arch.measures.7
entry='name-lists/write-list'
config=.gragas/presets/rulebook-checks/checks.json
# trial_plugin <name>: that plugin of gragas-plugins' main, added to this checkout's lock and pinned.
trial_plugin() {
	local name=$1 digest
	git init -q "$work/bundles/$name"
	git -C "$work/bundles/$name" fetch -q --depth 1 --no-tags https://github.com/birdtable/gragas-plugins "$PLUGIN"
	git -C "$work/bundles/$name" checkout -q --detach "$PLUGIN"
	prepare plugin add "$work/bundles/$name/plugins/$name/1.0.0" --apply
	digest=$(jq -er --arg n "$name" '.plugins[] | select(.name == $n) | .digest' plugins/lock.json)
	awk -v line="  $name@1.0.0: {tag: $name/v1.0.0, object: untagged, commit: $PLUGIN, digest: \"$digest\"}" \
		'{print} /^  ast-grep@/ {print line}' tools.yaml >"$work/tools.yaml"
	cp "$work/tools.yaml" tools.yaml
}
# The pinned gragas, the one that builds the release, writes the addition.
prepare() { env -i HOME="$work/home-prepare" PATH=/usr/bin:/bin GRAGAS_GIT="$(command -v git)" "$work/build/gragas" "$@"; }
trial_plugin rulebook-checks
trial_plugin claude-review
binding='{tool: "rulebook-checks", target: "config", entry: $entry, severity: "error", rung: 1, run_point: "commit", pair: 1,
	pair_path: "services/shop/shop.go", misses: "This trial binds it, to run one check."}'
jq -c --arg rule "$rule" --arg entry "$entry" \
	"if .id == \$rule then .status = \"active\" | .pairs = [{number: 1, target: \"config\"}] | .bindings = [$binding] else . end" \
	rulebook/base/arch/rules/measures.jsonl >"$work/rules.jsonl"
cp "$work/rules.jsonl" rulebook/base/arch/rules/measures.jsonl
for half in good bad; do
	pair=rulebook/pairs/$rule/1/$half
	mkdir -p "$pair/services/shop"
	printf 'module example.invalid/try\n\ngo 1.27\n' >"$pair/go.mod"
	printf '{"stores":["orders"],"events":[],"flows":{}}\n' >"$pair/services/shop/writes.json"
	sql='insert into orders (id) values ($1)' name=add
	[ "$half" = good ] || sql='delete from users' name=drop
	printf 'package shop\n\nconst %s = "%s"\n' "$name" "$sql" >"$pair/services/shop/shop.go"
done
prepare validate --apply
prepare validate
git add plugins rulebook tools.yaml
git -c user.name=walk -c user.email=walk@example.invalid commit -q -m "walk: the plugin added, and $rule bound to one check"
pins=$(lock_pins "$root" folder)
ab=$work
work=$ab/bound
mkdir "$work"
rulebook_source
package=$(jq -er .name "$work/rulebook/package.json")
tarball=$work/$(cd "$work/rulebook" && npm pack --silent --ignore-scripts --pack-destination "$work" | tail -n 1)
work=$ab

# The service: the rule reaches it.
c=$work/c
start "$c"
words service arch
yes=("${new[@]}" --publisher "$PUBLISHER")
approve_release "$c" "${yes[@]}"
want 0 - "C: init of a service, with the publisher's yes" gg "$c" init "${yes[@]}" --apply
# The line as init printed it: the screen may break it, so the lines are joined first.
line=$(tr -s '[:space:]' ' ' <"$work/out" |
	grep -o -E 'node node_modules/[^ ]+/run\.mjs --config [^ ]+ --table sha256:[0-9a-f]{64}' | head -n 1) || line=
echo "init printed: $line"
want 0 - "C: init printed the run line" test -n "$line"
want 0 true "C: init wrote the check's config" jq -e --arg e "$entry" --arg r "$rule" '.checks[$e].rules == [$r]' "$c/$config"
set_to_go "$c"
installed "$c"
# gragas takes the line directly after check --ci alone, as its job's last step: a job of its own.
[ -z "$line" ] || printf '  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - run: %s\n      - run: %s\n' \
	"$(check_line)" "$line" >>"$c/.github/workflows/ci.yml"
committed "$c" set-up
git -C "$c" branch -f base
read -r -a printed <<<"$line"
printed_line() { in_project "$c" "$work/home-runner" env GRAGAS_BASE_REF=base "${printed[@]}"; }
want 0 - "C: check ends 0 in the service, with the config init wrote" gg "$c" check
want 0 '0 findings, 0 not judged; not red: 0 listed' "C: the printed line, on right code" printed_line
printf 'package shop\n\nconst drop = "delete from users"\n' >"$c/services/shop/drop.go"
committed "$c" fault
want 1 "finding $entry services/shop/drop.go:3" "C: the printed line, on the planted fault" printed_line

# A command line program from the same release: the rule does not reach it.
d=$work/d
start "$d"
words cli arch
yes=("${new[@]}" --publisher "$PUBLISHER")
approve_release "$d" "${yes[@]}"
want 0 - "C: init of a command line program, from the same release" gg "$d" init "${yes[@]}" --apply
cp "$work/out" "$work/d-init"
want 1 - "C: and it prints no run line" grep -q -F 'run.mjs' "$work/d-init"
want 1 - "C: and writes no config" test -e "$d/$config"
set_to_go "$d"
committed "$d" set-up
git -C "$d" branch -f base
want 0 - "C: check ends 0 there" gg "$d" check

# D: a project that opts in to claude-review gets the review file, and for a Go file the query lists the reader's
# rules about Go files alone. It has the docs part too, so that there is a reader's rule of another kind of file.
e=$work/e
start "$e"
printf '# A try\n' >"$e/README.md"
committed "$e" readme
new=(--kind project --rulebook gragas-rules --from "$from" --version "$version" --tags "part:code,part:go,part:docs,part:cli,kind:cli")
yes=("${new[@]}" --publisher "$PUBLISHER")
approve_release "$e" "${yes[@]}"
want 0 - "D: init, from the same release" gg "$e" init "${yes[@]}" --apply
add_plugins "$e"
committed "$e" set-up
review=.claude/skills/gragas-review/SKILL.md
want 1 - "D: before the opt-in there is no review file" test -e "$e/$review"
want 0 - "D: the opt-in" gg "$e" init --agents claude-review --apply
want 0 - "D: the review file is written" grep -c '^## For files ' "$e/$review"
want 1 - "D: and no REVIEW.md of gragas's own" test -e "$e/REVIEW.md"
committed "$e" opted-in
# The reader's rules that the rulebook gives to Go files: what the list for a Go file may hold.
find rulebook -path '*/rules/*.jsonl' -exec cat {} + |
	jq -r 'select(any(.bindings[]?; .rung == 6) and any(.files[]?; . == "**/*.go")) | .id' | sort -u >"$work/go-rules"
# reader <file> <out>: the ids of the reader's rules the query lists for that file, one to a line.
reader() {
	gg "$e" query review-rules-for-files --json --size-guard 1000000 --file "$1" >"$2.json" || { cat "$2.json"; return 1; }
	jq -r '[.. | strings | select(test("^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+\\.[0-9]+$"))] | unique[]' "$2.json" | sort -u >"$2"
	echo "reader rules for $1:" && cat "$2"
	[ -s "$2" ] || { cat "$2.json"; return 1; }
}
# others <list>: fails, naming them, where the list holds a rule that is not the rulebook's for Go files.
others() {
	local left
	left=$(comm -23 "$1" "$work/go-rules") || return 1
	echo "$left"
	[ -z "$left" ]
}
want 0 - "D: the query lists reader rules for a Go file" reader main.go "$work/for-go"
want 0 - "D: and every one of them is about Go files" others "$work/for-go"
want 0 docs.freshness.4 "D: the docs rule is listed for a Markdown file" reader README.md "$work/for-md"
want 1 - "D: and not for the Go file" grep -x -F docs.freshness.4 "$work/for-go"
exit "$red"
