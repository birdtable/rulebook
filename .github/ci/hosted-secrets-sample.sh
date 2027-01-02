#!/usr/bin/env bash
# The mark strict-secret-scan on a made-up Go project set up as a user would, on the committed book: supply.secrets.6
# and supply.secrets.7 bind a project that declares the mark and no other. One bad state breaks those two rules alone.
# Without the mark Conftest ends 0 on it, with the mark it ends 1 and names all three refusals. ast-grep's finding is
# held in the same way; its exit code is only printed, since a rule on trial may warn.
#
# A green run without the mark must not come from policies that never ran. So each state also names the policies gragas
# placed, and one state breaks supply.secrets.1, which needs no mark: it is red without one.
#
# It approves plugins, so it runs on a hosted runner alone.
# usage, from the repository's root: bash .github/ci/hosted-secrets-sample.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-secrets-sample.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

# In place of gragas-project.sh's own: the sample follows the part that holds the rules.
follow_words() { echo "--tags part:go,part:gates,part:supply,kind:cli"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/secrets.XXXXXX")
root=$PWD
pairs=$root/rulebook/pairs
pinned_node "$work"
samples_setup

folder=$work/project
set_up "$folder" go "conftest ast-grep"
home=$work/home-project
pin=$folder/.gragas/pin.json
cp "$pin" "$work/pin.before"
failed=0

# held <what> <is> <wanted>: prints both, and notes a difference without an end.
held() {
	echo "$1: $2, wanted $3"
	[ "$2" = "$3" ] || { echo "::error::$1: $2, wanted $3"; failed=1; }
}
# says <file> <words>: yes where the tool's answer holds them, its lines joined.
says() {
	if tr -s '[:space:]' ' ' <"$1" | grep -q -F -- "$2"; then echo yes; else echo no; fi
}
# The plants: words broken over two lines are found, and others are not.
printf 'one two\n  three\n' >"$work/planted"
held "a planted answer" "$(says "$work/planted" "two three") $(says "$work/planted" "two four")" "yes no"

# lay <pair>...: each pair's files over the good state.
lay() {
	local pair
	for pair; do cp -R "$pairs/$pair/." "$folder/"; done
}
# state <name> <mark: with or without>: the pin of that state, and the presets gragas places for it.
state() {
	echo "== $1, $2 the mark"
	git -C "$folder" reset -q --hard base
	if [ "$2" = with ]; then
		jq '.tags += ["mark:strict-secret-scan"]' "$work/pin.before" >"$pin"
	else
		cp "$work/pin.before" "$pin"
	fi
	jq -c '{tags}' "$pin"
	gg "$folder" preset --apply
}
# placed <policy>: whether gragas placed it for this state.
placed() {
	if [ -f "$folder/.gragas/presets/conftest/$1.rego" ]; then echo yes; else echo no; fi
}
# judge <name> <conftest's end> <.6 allow> <.6 ignore file> <.7 depth> <.1 redact> <.6 in JavaScript>: both tools over
# the committed state, as a project's CI runs them, each answer held to what is wanted.
judge() {
	local name=$1 code=0 out=$work/conftest.out scan=$work/scan.json
	committed "$folder" "$name"
	in_project "$folder" "$home" sh .gragas/presets/conftest/run.sh >"$out" 2>&1 || code=$?
	cat "$out"
	held "$name, conftest ended" "$code" "$2"
	held "$name, .6 on allow comments" "$(says "$out" "supply.secrets.6: ./scripts/secrets.sh runs gitleaks without --ignore-gitleaks-allow")" "$3"
	held "$name, .6 on the ignore file" "$(says "$out" ".gitleaksignore switches secret findings off")" "$4"
	held "$name, .7 on the checkout" "$(says "$out" "supply.secrets.7: job secrets of")" "$5"
	held "$name, .1 on --redact" "$(says "$out" "supply.secrets.1: ./scripts/secrets.sh runs gitleaks without --redact")" "$6"
	code=0
	in_project "$folder" "$home" ast-grep scan --no-ignore hidden --json=stream >"$scan" 2>"$work/scan.err" || code=$?
	cat "$work/scan.err"
	echo "$name, ast-grep ended $code: $(jq -rs '[.[] | "\(.ruleId) \(.severity) \(.file)"] | join(" | ")' "$scan")"
	held "$name, .6 in JavaScript" "$(jq -rs 'if any(.[]; .ruleId == "supply-secrets-6-allow-js") then "yes" else "no" end' "$scan")" "$7"
}

bad() {
	lay supply.secrets.6/1/bad supply.secrets.6/2/bad
	cp "$pairs/supply.secrets.6/3/bad.mjs" "$folder/scripts/secrets.mjs"
	cp "$pairs/supply.secrets.7/1/bad/.github/workflows/secrets.yml" "$folder/.github/workflows/secrets.yml"
}
good() {
	lay supply.secrets.6/1/good supply.secrets.6/2/good
	cp "$pairs/supply.secrets.6/3/good.mjs" "$folder/scripts/secrets.mjs"
	cp "$pairs/supply.secrets.7/1/good/.github/workflows/secrets.yml" "$folder/.github/workflows/secrets.yml"
}
policies() {
	held "$1, policies of .1, .6 and .7 placed" \
		"$(placed supply_secrets_1_commit) $(placed supply_secrets_6_allow) $(placed supply_secrets_7_depth)" "$2"
}

state bad without
policies "bad, not declared" "yes no no"
bad
judge "bad, not declared" 0 no no no no no

state bad with
policies "bad, declared" "yes yes yes"
bad
judge "bad, declared" 1 yes yes yes no yes

state good with
good
judge "good, declared" 0 no no no no no

state "a scan without --redact" without
lay supply.secrets.1/4/bad
judge "no --redact, not declared" 1 no no no yes no

exit "$failed"
