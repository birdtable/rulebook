#!/usr/bin/env bash
# Tries the files gragas-project.sh writes for a person and for a project: in the form the gragas under test
# reads, and in that form alone. It needs bash and jq, no gragas, no git and no network, and writes only below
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

# written <form>: both kinds of file, written for a gragas whose own exceptions are in that form.
written() {
	source=$work/$1/source
	mkdir -p "$source/gate"
	: >"$source/gate/exemptions.$1"
	machine "$work/$1/home"
	exempt_tiers "$work/$1/project"
}
# files <form>: the files that were written, by name.
files() { (cd "$work/$1" && find home project -type f | LC_ALL=C sort); }

config=home/.config/gragas
written json
same "JSON files alone" "$config/settings.json
$config/tools.json
project/gate/exemptions.json" "$(files json)"
same "the settings in JSON" '{"sandbox":"netblock","version":1}' "$(jq -cS . "$work/json/$config/settings.json")"
same "the tools in JSON" "$(printf '%s\n' 1 "actionlint@1.7.12 $work/bin/actionlint" "zizmor@1.32.0 $work/bin/zizmor" \
	"ast-grep@0.51.0 $work/bin/ast-grep" "eslint@10.16.0 $work/bin/npm/bin/eslint" "golangci-lint@2.0.0 $work/bin/golangci-lint" \
	"markdownlint-cli2@0.24.0 $work/bin/npm/bin/markdownlint-cli2" "tsc@6.0.3 $work/bin/npm/bin/tsc")" \
	"$(jq -r '.version, (.tools | to_entries[] | "\(.key) \(.value)")' "$work/json/$config/tools.json")"
same "the exception in JSON" '{"exemptions":[{"id":"gates-command-1","rule":"gates.command.1","path":".","reason":"a new project with no tiers yet; retired when go.mod gets its Taskfile","exit":"go.mod","owner":"try","expires":"2027-06-30"}]}' \
	"$(jq -c . "$work/json/project/gate/exemptions.json")"

written yaml
same "YAML files alone" "$config/settings.yaml
$config/tools.yaml
project/gate/exemptions.yaml" "$(files yaml)"
same "the settings in YAML" 'version: 1
sandbox: netblock' "$(cat "$work/yaml/$config/settings.yaml")"
same "the tools in YAML" "version: 1
tools:
  actionlint@1.7.12: $work/bin/actionlint
  zizmor@1.32.0: $work/bin/zizmor
  ast-grep@0.51.0: $work/bin/ast-grep
  eslint@10.16.0: $work/bin/npm/bin/eslint
  golangci-lint@2.0.0: $work/bin/golangci-lint
  markdownlint-cli2@0.24.0: $work/bin/npm/bin/markdownlint-cli2
  tsc@6.0.3: $work/bin/npm/bin/tsc" "$(cat "$work/yaml/$config/tools.yaml")"
same "the exception in YAML" 'exemptions:
  - id: gates-command-1
    rule: "gates.command.1"
    path: "."
    reason: "a new project with no tiers yet; retired when go.mod gets its Taskfile"
    exit: "go.mod"
    owner: "try"
    expires: "2027-06-30"' "$(cat "$work/yaml/project/gate/exemptions.yaml")"

# A person's file that stands is left as it is: samples.sh adds lines to one between two calls.
echo '{"version": 1}' >"$work/json/$config/settings.json"
machine "$work/json/home"
same "settings that stand are left" '{"version": 1}' "$(cat "$work/json/$config/settings.json")"
