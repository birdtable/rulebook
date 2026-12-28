#!/usr/bin/env bash
# A trial, read by a person and never merged. It builds, from this commit, the release the rulebook would
# publish, and shows two things on it: a project runs one of the rulebook's own checks from the installed
# release, green on right code and red on a planted fault; and a check by a publisher the project has not said
# yes to is asked about first, and is not run before the answer. Last, a check that a rule binds: init writes
# its config itself. It approves plugins, so it runs on a hosted
# runner alone.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard walk/checks.sh
. .github/ci/gragas-project.sh

# The one place that names the gragas under test.
GRAGAS=9542533f9c04aa80c52f866720b0d7e5e922b503
PUBLISHER=birdtable

work=$(mktemp -d "${RUNNER_TEMP:?}/checks.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
build_gragas "$GRAGAS"
gragas=$work/build/gragas
fetch_tools
# check ends "not ready" where a tool of a bound rule is missing, so ast-grep is installed by its plugin's own line.
read -r ref _ <<<"$(grep '^ast-grep@' <<<"$pins")"
read -r -a words <<<"$(jq -r '.wiring.install | join(" ")' "$work/bundles/ast-grep/plugins/ast-grep/${ref#*@}/plugin.json")"
npm_tools "${words[@]:2}"
# The rulebook releases no checker that a second owner has not read and recorded, and none is recorded for this
# head. This trial publishes nothing, so in this job's own checkout alone that requirement is off: no review is
# recorded in anybody's name. A real release of this head is still refused until the reviews are recorded.
# The gragas under test also writes documents an older one can't read, so the job names that oldest engine too.
jq '.checker_second_reviewer = false | .min_engine = "0.13.0"' rulebook/rulebook.json >"$work/rulebook.json"
cp "$work/rulebook.json" rulebook/rulebook.json
git -c user.name=walk -c user.email=walk@example.invalid commit -q -m "walk: this trial's own reviewer requirement and oldest engine" rulebook/rulebook.json
rulebook_source
echo "this head releases $version, gragas $GRAGAS" | tee -a "${GITHUB_STEP_SUMMARY:?}"
# A build from a sha has no version stamp, and calls itself older than the release asks for.
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
source=$work/build/source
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
new=(--kind project --rulebook gragas-rules --from "$from" --version "$version" --parts go --kinds cli)

# runner <folder> [config]: the release's own program, over the project's commit, as the step of a CI job would run it.
runner() {
	local installed=$1/node_modules/$package rows table
	# The table's sum is the release's, read at its tag: never that of the files under test.
	rows=$(git -C "$from" ls-tree -r --name-only "v$version" | grep -E '(^|/)checkers\.jsonl$')
	table=$(git -C "$from" show "v$version:$rows" | sha256sum | cut -d ' ' -f 1)
	in_project "$1" "$work/home-runner" env GRAGAS_BASE_REF=base \
		node "$installed/checkers/rulebook-checks/run.mjs" --config "${2:-checks.json}" --table "sha256:$table"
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
want 6 'Checks by publishers this project has not said yes to' "B: the plan of a new project asks about $PUBLISHER" \
	gg "$b" init "${new[@]}"
want 5 "--publisher $PUBLISHER" "B: unanswered, with --apply and nobody to answer: refused" \
	gg "$b" init "${new[@]}" --apply
want 0 - "B: nothing was written" untouched "$b"

# A: the yes is the flag, on this runner alone, and then the plugins' approval.
a=$work/a
start "$a"
yes=("${new[@]}" --publisher "$PUBLISHER")
approve_release "$a" "${yes[@]}"
want 0 - "A: init with the publisher's yes" gg "$a" init "${yes[@]}" --apply
want 0 true "A: the pin holds the yes" jq -e --arg p "$PUBLISHER" '.rulebooks[0].publishers == [$p]' "$a/.gragas/pin.json"
(cd "$a" && npm install --ignore-scripts --no-save --no-package-lock --no-audit --no-fund "$tarball")
# No rule of this release binds one of these checks yet, so init writes no config for them: the project's own.
jq -n '{checks: {"name-lists/write-list": {rules: ["arch.measures.7"], level: "error", files: [], exempt: []}}}' >"$a/checks.json"
ls -R "$a/.gragas/presets" | head -n 40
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
# C: a check a rule binds. No rule of this release binds one yet, so in this job's own checkout one is put on
# trial, and a release is built from that; init then writes the config itself.
rule=go.cycle.5
entry=gate-steps/vet-32-bit
config=.gragas/presets/rulebook-checks/checks.json
sed -i "/\"id\":\"$rule\"/s/\"status\":\"proposed\"/\"status\":\"trial\"/" rulebook/lang/go/rules/cycle.jsonl
git -c user.name=walk -c user.email=walk@example.invalid commit -q -m "walk: $rule on trial" rulebook/lang/go/rules/cycle.jsonl
ab=$work
work=$ab/trial
mkdir "$work"
rulebook_source
package=$(jq -er .name "$work/rulebook/package.json")
tarball=$work/$(cd "$work/rulebook" && npm pack --silent --ignore-scripts --pack-destination "$work" | tail -n 1)
work=$ab

c=$work/c
start "$c"
yes=(--kind project --rulebook gragas-rules --from "$from" --version "$version" --parts go --kinds cli --publisher "$PUBLISHER")
approve_release "$c" "${yes[@]}"
want 0 - "C: init with the publisher's yes" gg "$c" init "${yes[@]}" --apply
want 0 true "C: init wrote the check's config" jq -e --arg e "$entry" --arg r "$rule" '.checks[$e].rules == [$r]' "$c/$config"
(cd "$c" && npm install --ignore-scripts --no-save --no-package-lock --no-audit --no-fund "$tarball")
# workflow <command>...: a job that builds for a 32-bit target, one step for each command.
workflow() {
	mkdir -p "$c/.github/workflows"
	{
		printf 'jobs:\n  c:\n    steps:\n'
		printf '      - env:\n          GOARCH: "386"\n        run: %s\n' "$@"
	} >"$c/.github/workflows/c.yml"
}
workflow 'go build ./...' 'go vet ./...'
committed "$c" set-up
git -C "$c" branch -f base
want 0 '0 findings, 0 not judged; not red: 0 listed' "C: the bound check, on right code" runner "$c" "$config"
workflow 'go build ./...'
committed "$c" fault
want 0 "warning $entry .github/workflows/c.yml" "C: the bound check, on the planted fault (a warning, so 0)" runner "$c" "$config"
exit "$red"
