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
same "the tools in JSON" "$(printf '%s\n' 1 "actionlint@1.7.12 $work/bin/actionlint" "zizmor@1.32.0 $work/bin/zizmor" \
	"ast-grep@0.51.0 $work/bin/ast-grep" "eslint@10.16.0 $work/bin/npm/bin/eslint" "golangci-lint@2.0.0 $work/bin/golangci-lint" \
	"markdownlint-cli2@0.24.0 $work/bin/npm/bin/markdownlint-cli2" "tsc@6.0.3 $work/bin/npm/bin/tsc")" \
	"$(jq -r '.version, (.tools | to_entries[] | "\(.key) \(.value)")' "$work/json/$config/tools.json")"
same "the exception in JSON" '{"exemptions":[{"id":"gates-command-1","rule":"gates.command.1","path":".","reason":"a new project with no tiers yet; retired when go.mod gets its Taskfile","exit":"go.mod","owner":"try","expires":"2027-06-30"}]}' \
	"$(jq -c . "$work/json/project/gate/exemptions.json")"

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

# What init and check are told and printed, by what the source of the gragas under test holds.
for form in old new; do
	mkdir -p "$work/$form/source/internal/cli/root" "$work/$form/source/internal/cli/cmd/check" "$work/$form/source/internal/core/api"
	: >"$work/$form/source/internal/cli/root/init.go"
	: >"$work/$form/source/internal/cli/cmd/check/project.go"
done
echo 'fl.StringSliceVar(&f.tags, "tags", nil, "")' >"$work/new/source/internal/cli/root/init.go"
echo 'const ciFlag = "ci"' >"$work/new/source/internal/cli/cmd/check/project.go"
echo 'const weakerRecordPath = ".gragas/baseline.jsonl"' >"$work/new/source/internal/core/api/weaker.go"

source=$work/old/source
same "what an older init is told" '--parts ts,react --kinds web-app' "$(follow_words ts,react web-app)"
same "the older CI line" 'gragas check' "$(check_line)"
if records_weaker; then same "an older gragas keeps no record" no yes; fi

source=$work/new/source
same "what init is told in tags" '--tags part:ts,part:react,kind:web-app' "$(follow_words ts,react web-app)"
same "one part and one kind in tags" '--tags part:go,kind:cli' "$(follow_words go cli)"
same "the CI line" 'gragas check --ci' "$(check_line)"
records_weaker || same "a record of weaker lines is kept" yes no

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
