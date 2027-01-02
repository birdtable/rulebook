#!/usr/bin/env bash
# Tries the files gragas-project.sh writes for a person and for a project: in JSON, and in JSON alone. It needs bash and jq, no gragas, no git and no network, and writes only below
# its own temporary folder. release-checks-test.sh starts it. Run from the repository's root.
set -euo pipefail

work=$(mktemp -d "${TMPDIR:-/tmp}/gragas-project.XXXXXX")
root=$PWD
lint_version=2.0.0
export root lint_version
. .github/ci/gragas-project.sh

# same <case> <want> <got>
same() {
	if [ "$2" != "$3" ]; then
		diff <(printf '%s\n' "$2") <(printf '%s\n' "$3") || true
		echo "::error::gragas-project: case '$1' wrote something else"
		exit 1
	fi
	echo "gragas-project: ok: $1"
}

# files: the files that were written, by name.
files() { (cd "$work/json" && find home project -type f | LC_ALL=C sort); }

config=home/.config/gragas
machine "$work/json/home"
mkdir -p "$work/json/project"
exempt_tiers "$work/json/project"
same "JSON files alone" "$config/settings.json
$config/tools.json
project/gate/exemptions.json" "$(files)"
same "the settings in JSON" '{"sandbox":"netblock","version":1}' "$(jq -cS . "$work/json/$config/settings.json")"
same "the tools in JSON" "$(printf '%s\n' 1 "actionlint@1.7.12 $work/bin/actionlint" "conftest@0.71.1 $work/bin/conftest" \
	"zizmor@1.32.0 $work/bin/zizmor" \
	"ast-grep@0.51.0 $work/bin/ast-grep" "eslint@10.16.0 $work/bin/npm/bin/eslint" "golangci-lint@2.0.0 $work/bin/golangci-lint" \
	"markdownlint-cli2@0.24.0 $work/bin/npm/bin/markdownlint-cli2" "tsc@6.0.3 $work/bin/npm/bin/tsc" \
	"jscpd@5.4.4 $work/bin/npm/bin/jscpd" "knip@6.56.0 $work/bin/npm/bin/knip" "syncpack@15.5.0 $work/bin/npm/bin/syncpack")" \
	"$(jq -r '.version, (.tools | to_entries[] | "\(.key) \(.value)")' "$work/json/$config/tools.json")"
same "the exception in JSON" '{"exemptions":[{"id":"gates-command-1","rule":"gates.command.1","path":".","reason":"a new project with no tiers yet; retired when go.mod gets its Taskfile","exit":"go.mod","owner":"try","expires":"2027-06-30"}]}' \
	"$(jq -c . "$work/json/project/gate/exemptions.json")"

# A row of a tool of TypeScript alone, where check says it is of other parts, is let through in a Go project and
# nowhere else; a row of it for any other reason counts in every project.
mkdir -p "$work/go" "$work/ts"
: >"$work/go/go.mod"
for tool in jscpd knip syncpack; do
	row='{"not_checked":[{"tool":"'$tool'","left":{"other_parts":true},"msg":"planted"}]}'
	same "$tool of other parts in a Go project" '' "$(unchecked <(echo "$row") eslint "$work/go")"
	same "$tool of other parts in a TypeScript project" planted "$(unchecked <(echo "$row") golangci-lint "$work/ts")"
	same "$tool of other parts with no project named" planted "$(unchecked <(echo "$row") "")"
	same "$tool not checked in a Go project" planted "$(unchecked <(echo "${row/true/false}") eslint "$work/go")"
done

# name_tool, from prove.sh: the program is added to the settings that stand, which keep what they held.
. .github/ci/prove.sh
echo '{"version": 1, "programs": {"git": "/usr/bin/git"}}' >"$work/named-settings.json"
mkdir -p "$work/prover/.config/gragas"
cp "$work/named-settings.json" "$work/prover/.config/gragas/settings.json"
HOME=$work/prover name_tool tsc 6.0.3 /opt/tsc
HOME=$work/prover name_tool ast-grep 0.51.0 /opt/ast-grep
same "the programs named in the settings" "{\"programs\":{\"git\":\"/usr/bin/git\"},\"tool-paths\":{\"$PWD\":{\"ast-grep@0.51.0\":\"/opt/ast-grep\",\"tsc@6.0.3\":\"/opt/tsc\"}},\"version\":1}" \
	"$(jq -cS . "$work/prover/.config/gragas/settings.json")"

# A person's file that stands is left as it is: samples.sh adds lines to one between two calls.
echo '{"version": 1}' >"$work/json/$config/settings.json"
machine "$work/json/home"
same "settings that stand are left" '{"version": 1}' "$(cat "$work/json/$config/settings.json")"

# The answers a check kept go, those of that home alone, and nothing else of its cache.
mkdir -p "$work/kept/.cache/gragas/answers" "$work/kept/.cache/gragas/releases" "$work/other/.cache/gragas/answers"
: >"$work/kept/.cache/gragas/answers/a"
: >"$work/kept/.cache/gragas/answers/b"
: >"$work/kept/.cache/gragas/releases/r"
: >"$work/other/.cache/gragas/answers/a"
same "two kept answers counted" 2 "$(kept_answers "$work/kept")"
same "two kept answers taken out" 2 "$(forget_answers "$work/kept")"
same "the rest of the cache stays" "kept/.cache/gragas/releases/r
other/.cache/gragas/answers/a" "$(cd "$work" && find kept other -type f | LC_ALL=C sort)"
same "no answer kept" 0 "$(forget_answers "$work/kept")"

# What init and check are told and printed, by what the source of the gragas under test holds.
for form in old new; do
	mkdir -p "$work/$form/source/internal/cli/root" "$work/$form/source/internal/cli/cmd/check" "$work/$form/source/internal/core/api"
	: >"$work/$form/source/internal/cli/root/init.go"
	: >"$work/$form/source/internal/cli/cmd/check/project.go"
done
echo 'fl.StringSliceVar(&f.tags, "tags", nil, "")' >"$work/new/source/internal/cli/root/init.go"
echo 'const ciFlag = "ci"' >"$work/new/source/internal/cli/cmd/check/project.go"
echo 'const weakerRecordPath = ".gragas/baseline.jsonl"' >"$work/new/source/internal/core/api/weaker.go"
mkdir -p "$work/old/source/internal/model" "$work/new/source/internal/model"
: >"$work/old/source/internal/model/gate.go"
echo '	CauseFolders GateCause = "check-folders"' >"$work/new/source/internal/model/gate.go"

source=$work/old/source
same "what an older init is told" '--parts ts,react --kinds web-app' "$(follow_words ts,react web-app)"
same "the older CI line" 'gragas check' "$(check_line)"
if records_weaker; then same "an older gragas keeps no record" no yes; fi
if ends_unjudged; then same "an older gragas gives no cause for a check that could not run" no yes; fi

source=$work/new/source
same "what init is told in tags" '--tags part:ts,part:react,kind:web-app' "$(follow_words ts,react web-app)"
same "one part and one kind in tags" '--tags part:go,kind:cli' "$(follow_words go cli)"
same "the CI line" 'gragas check --ci' "$(check_line)"
records_weaker || same "a record of weaker lines is kept" yes no
ends_unjudged || same "a check that could not run has its cause" yes no

printf '%s\n' 'Add these to the project, which init prints and does not write:' \
	'  ci                gragas check --ci' '    goes in a step' '  ci golangci-lint  golangci-lint run' '    goes in a step' \
	'Or save .github/workflows/gragas.yml whole:' 'It approves the plugins of the lock.' '  | name: gragas' '  |     steps:' \
	'  |       - run: gragas check --ci' 'Save other whole too:' '  | not this' >"$work/screen"
same "the workflow of the screen" 'name: gragas
    steps:
      - run: gragas check --ci
      - run: golangci-lint run' "$(screen_workflow "$work/screen")"
printf '%s\n' '  ci golangci-lint  golangci-lint run' >"$work/screen"
same "no whole workflow printed" '' "$(screen_workflow "$work/screen")"

printf '%s\n' '  ci ast-grep            ast-grep scan' '    goes in a step' \
	'  ci rulebook-checks     node run.mjs --table sha256:11' '    goes in a step' '  ci                     gragas check --ci' \
	'no whole workflow: the line of rulebook-checks holds the digest of a table, and check asks for such a step first and alone' >"$work/screen"
# the jobs and their run lines, in order.
jobs_of() { sed -n -E 's/^  ([a-z0-9-]+):$/\1/p; s/^      - run: /- /p' | sed -n '/^gragas$/,$p' | paste -s -d '|' -; }
same "init's ci lines, the table's in a job of its own, last" \
	'gragas|- gragas check --ci|- ast-grep scan|table-1|- gragas check --ci|- node run.mjs --table sha256:11' \
	"$(table_workflow "$work/screen" | jobs_of)"
echo 'golangci-lint run' >"$work/wanted"
same "a step check names has a job of its own" \
	'gragas|- gragas check --ci|- ast-grep scan|table-1|- gragas check --ci|- node run.mjs --table sha256:11|wired-1|- gragas check --ci|- golangci-lint run' \
	"$(table_workflow "$work/screen" "$work/wanted" | jobs_of)"
sed -i.bak 's/^no whole workflow: .*/no whole workflow: the project is in a folder below/' "$work/screen"
same "no workflow from ci lines for another reason" '' "$(table_workflow "$work/screen")"
sed -i.bak '/^no whole workflow/d' "$work/screen"
same "no workflow from ci lines where none is given" '' "$(table_workflow "$work/screen")"

mkdir -p "$work/cold/.cache/gragas/answers" "$work/cold/.cache/gragas/releases" "$work/cold/.cache/gragas/config/x"
chmod a-w "$work/cold/.cache/gragas/config/x"
same "the other kept folders named" 'config' "$(forget_kept "$work/cold")"
same "releases and answers left" 'answers releases' "$(cd "$work/cold/.cache/gragas" && echo *)"
same "nothing else kept" '' "$(forget_kept "$work/cold")"

# Only a row that ends the run, of that tool and cause, answers with its words.
echo '{"not_checked":[{"msg":"gragas names: a.txt is larger than 8 MiB"},{"tool":"gragas names","bindings":1,"cause":"file","msg":"b.txt is larger than 8 MiB"},{"tool":"eslint","cause":"tool","msg":"packages not installed"}]}' >"$work/check.json"
same "the words of the row that ends the run" 'larger than 8 MiB' "$(ended_by "gragas names" file "larger than 8 MiB")"
same "another cause" '-' "$(ended_by "gragas names" names-list "larger than 8 MiB")"
same "other words" '-' "$(ended_by "gragas names" file "was not read")"
same "a row that ends nothing" '-' "$(ended_by eslint tool "packages not installed")"
echo '{"error":"x"}' >"$work/check.json"
same "an answer with no rows" '-' "$(ended_by eslint tool "packages not installed")"
: >"$work/check.json"
same "an empty answer" '-' "$(ended_by eslint tool "packages not installed")"

# The list of names is given where the caller names one, and only there.
in_project() { printf '%s\n' "${*:3}"; }
gragas=gragas
same "no list of names" 'env GRAGAS_BASE_REF=base gragas check' "$(gg "$work/json/project" check)"
same "a list of names" 'env GRAGAS_BASE_REF=base GRAGAS_NAMES_FILE=/a list gragas check' "$(names_file='/a list'; gg "$work/json/project" check)"

# The line of the base ref is taken from the screen only in the one form ruled, once.
printf '%s\n' 'Say which branch this one merges into:' '  export GRAGAS_BASE_REF=origin/main' 'Change it if that is another.' >"$work/screen"
same "the ref of the printed line" origin/main "$(named_base "$work/screen")"
# refused <case> <line>...: a screen of those lines gives no ref.
refused() {
	local name=$1
	shift
	printf '%s\n' "$@" >"$work/screen"
	same "$name" refused "$(named_base "$work/screen" 2>/dev/null || echo refused)"
}
refused "no line printed" 'gragas check --ci'
refused "two lines" 'export GRAGAS_BASE_REF=main' 'export GRAGAS_BASE_REF=main'
refused "something behind the ref" 'export GRAGAS_BASE_REF=main; true'
# shellcheck disable=SC2016 # the line is planted as it stands.
refused "a ref that is no plain name" 'export GRAGAS_BASE_REF=$(true)'
same "a variable set beforehand is cleared" cleared \
	"$(export GRAGAS_BASE_REF=runner; set_up() { echo "${GRAGAS_BASE_REF-cleared}"; exit 0; }; base_ref_row go)"
# shellcheck disable=SC2030 # for that one call.
same "no base ref where a row asks for none" 'env gragas check' "$(gg_base=; gg "$work/json/project" check)"
same "the rows with the switch off" 'base ref, go, no CI file: not run
base ref, ts, no CI file: not run' "$(base_ref_rows)"
# The rows on stand-ins: <go|ts> <code of the check without the line> <the line init prints>, and where given the
# rows of the check with the line and of the one without.
idle='{"tool":"actionlint","msg":"no workflow, so it has nothing to judge here"},{"tool":"zizmor","msg":"it has nothing to judge here"}'
step='{"tool":"golangci-lint","cause":"placed","bindings":1,"msg":".gragas/presets/a: export GRAGAS_BASE_REF=main"}'
rows_of() (
	of=$1 left=$2 printed=$3 with=${4-$idle} without=${5-$step}
	set_up() {
		mkdir -p "$1/.github/workflows"
		: >"$1/.github/workflows/ci.yml"
		: >"$1/go.mod"
		echo "$printed" >"$work/init.screen"
	}
	committed() { :; }
	git() { :; }
	judged() {
		code=0
		# shellcheck disable=SC2031 # the row's own, which calls this.
		if [ -n "$gg_base" ]; then
			echo "{\"not_checked\":[$with]}" >"$work/check.json"
		else
			code=$left
			echo "{\"not_checked\":[$without]}" >"$work/check.json"
		fi
	}
	status=0
	base_ref_row "$of" || status=$?
	echo "status $status"
)
line='export GRAGAS_BASE_REF=main'
lint="$idle,"'{"tool":"golangci-lint","msg":"not installed"}'
bare='{"tool":"actionlint","msg":"not installed"}'
no_tool='{"msg":".gragas/presets/a: export GRAGAS_BASE_REF=main"}'
with_line='base ref, go, the printed line run: ended 0'
same "both rows as wanted, past the two tools with nothing to judge" "$with_line
base ref, go, the line left out: ended 4, golangci-lint's row names the step: yes
status 0" "$(rows_of go 4 "$line")"
same "a check that ends 0 without the line" "$with_line
base ref, go, the line left out: ended 0, golangci-lint's row names the step: yes
status 1" "$(rows_of go 0 "$line")"
same "another locked tool not checked" "$with_line, not judged: not installed
base ref, go, the line left out: ended 4, golangci-lint's row names the step: yes
status 1" "$(rows_of go 4 "$line" "$lint")"
same "actionlint not checked for another reason" "$with_line, not judged: not installed
base ref, go, the line left out: ended 4, golangci-lint's row names the step: yes
status 1" "$(rows_of go 4 "$line" "$bare")"
same "the step in a row with no tool alone" "$with_line
base ref, go, the line left out: ended 4, golangci-lint's row names the step: no
status 1" "$(rows_of go 4 "$line" "$idle" "$no_tool")"
same "TypeScript has the row with the line alone" 'base ref, ts, the printed line run: ended 0
status 0' "$(rows_of ts 0 "$line")"
same "no line, no run" 'base ref, go: init printed no one line to run
status 1' "$(rows_of go 4 'gragas check' 2>/dev/null)"
same "the try runs the rows" 1 "$(grep -c '^for block in .* base_ref_rows try_page; do$' .github/ci/gragas-try-empty.sh)"

# The places are named in the pin of a gragas that takes tags, and in no other.
gg() { printf '%s\n' "${*:2}" >>"$work/gg.log"; }
mkdir -p "$work/places/.gragas"
echo '{"rulebooks":[{"name":"a"}]}' >"$work/places/.gragas/pin.json"
: >"$work/gg.log"
source=$work/old/source
name_places "$work/places"
same "an older gragas has no place named" '{"rulebooks":[{"name":"a"}]}' "$(cat "$work/places/.gragas/pin.json")"
same "and places nothing again" '' "$(cat "$work/gg.log")"
source=$work/new/source
name_places "$work/places"
same "the places named" '{"rulebooks":[{"name":"a","places":{"views":["src/views/**"],"routes":["src/routes/**"]}}]}' \
	"$(jq -c . "$work/places/.gragas/pin.json")"
same "the files placed again" 'preset --apply' "$(cat "$work/gg.log")"
name_places "$work/places" '{"event-readers":["src/consumers/**"]}'
same "the places a caller names" '{"rulebooks":[{"name":"a","places":{"event-readers":["src/consumers/**"]}}]}' \
	"$(jq -c . "$work/places/.gragas/pin.json")"
