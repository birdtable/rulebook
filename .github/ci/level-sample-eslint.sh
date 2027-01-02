#!/usr/bin/env bash
# Whether a project's own line of `level` makes ESLint itself end red, on the config gragas placed in it: a made-up
# React app, each case's bad and good example, first without the lines and then with them. Without them the bad
# example is a warning and ends green. It approves plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/level-sample-eslint.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard level-sample-eslint.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

# <rule> <entry>: two rules in force whose entry warns, and one on trial. Each has its folder in level-sample/eslint:
# the rulebook's own pairs give no return type, which another rule in force holds at error, so their good side is red.
cases="react.lint.2 @eslint-react/no-array-index-key
react.lint.4 react-hooks/set-state-in-effect
react.lint.5 react-refresh/only-export-components"

# Every entry of react.lint.2 and react.lint.4 that the book holds at warning, and the trial one.
raised="$(printf '@eslint-react/%s ' no-array-index-key no-children-count no-children-for-each no-children-map \
	no-children-only no-children-to-array no-clone-element no-context-provider no-forward-ref \
	no-set-state-in-component-did-mount no-unnecessary-use-prefix no-use-context jsx-no-leaked-dollar \
	dom-no-flush-sync dom-no-use-form-state web-api-no-leaked-event-listener)react-hooks/set-state-in-effect react-refresh/only-export-components"

# ended <exit code> <eslint's json> <entry>: "<exit code> <the entry's highest severity, or - where it says nothing>".
ended() {
	echo "$1 $(jq -r --arg rule "$3" '[.[].messages[] | select(.ruleId == $rule) | .severity] | max // "-"' "$2")"
}
# The plants: another rule's error is not the entry's, and the higher of two is taken.
planted='[{"messages":[{"ruleId":"a/b","severity":1},{"ruleId":"a/c","severity":2}]},{"messages":[{"ruleId":"a/c","severity":1}]}]'
[ "$(ended 1 <(echo "$planted") a/b),$(ended 1 <(echo "$planted") a/c),$(ended 0 <(echo "$planted") a/d)" = "1 1,1 2,0 -" ] ||
	{ echo "::error::the planted findings were misread"; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:?}/level.XXXXXX")
root=$PWD
pinned_node "$work"
samples_setup

folder=$work/react
set_up "$folder" react eslint
home=$work/home-react
failed=0

# levels <file>: the level of each entry in the config ESLint works out from what gragas placed, one a line.
levels() {
	in_project "$folder" "$home" node_modules/.bin/eslint --print-config src/index.tsx >"$work/config.json"
	jq -r '.rules | to_entries[] | "\(.key) \(if (.value | type) == "array" then .value[0] else .value end)"' \
		"$work/config.json" | sort >"$1"
}

# lint <when> <rule> <entry> <bad|good> <wanted>: the example at src/index.tsx, ESLint's own exit code and findings,
# held to what ended says of it.
lint() {
	local code=0 out=$work/$1-$2-$4.json is
	cp "$root/.github/ci/level-sample/eslint/$2/$4.tsx" "$folder/src/index.tsx"
	in_project "$folder" "$home" node_modules/.bin/eslint --format json src/index.tsx >"$out" || code=$?
	rm "$folder/src/index.tsx"
	echo "$1 the lines, $2, $4: eslint ended $code: $(jq -r '[.[].messages[] | "\(.ruleId) severity \(.severity) line \(.line)"] | join(" | ")' "$out")"
	is=$(ended "$code" "$out" "$3") || is="$code unread"
	[ "$is" = "$5" ] || { echo "::error::$1 the lines, $2, $4: ended with $3 as '$is', wanted '$5'"; failed=1; }
}

# all <without|with> <what the bad side is to give>: every case, both sides.
all() {
	local rule entry
	while read -r rule entry; do
		lint "$1" "$rule" "$entry" bad "$2"
		lint "$1" "$rule" "$entry" good "0 -"
	done <<<"$cases"
}

cp "$folder/.gragas/pin.json" "$work/pin.before"
echo 'export const answer = 42;' >"$folder/src/index.tsx"
levels "$work/levels.without"
all without "0 1"

jq '.level = [{"for":"rule:react.lint.2","is":"error"},{"for":"rule:react.lint.4","is":"error"},{"for":"rule:react.lint.5","is":"error"}]' \
	"$work/pin.before" >"$folder/.gragas/pin.json"
echo "the lines the project adds to .gragas/pin.json:"
jq -c '.level' "$folder/.gragas/pin.json"
gg "$folder" preset --apply
echo 'export const answer = 42;' >"$folder/src/index.tsx"
levels "$work/levels.with"
all with "1 2"

echo "each entry's level in the built config, without the lines and with them (1 warns, 2 errors, - not written):"
for entry in $raised; do
	before=$(awk -v e="$entry" '$1 == e { print $2 }' "$work/levels.without")
	after=$(awk -v e="$entry" '$1 == e { print $2 }' "$work/levels.with")
	echo "  $entry ${before:--} ${after:--}"
	[ "$after" = 2 ] || { echo "::error::$entry is not at error with the lines"; failed=1; }
done
echo "every entry whose level the lines changed (< without, > with):"
diff "$work/levels.without" "$work/levels.with" || true

exit "$failed"
