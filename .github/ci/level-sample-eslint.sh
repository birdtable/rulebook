#!/usr/bin/env bash
# Whether a project's own line of `level` makes ESLint itself end red, on the config gragas placed in it: a made-up
# React app, each case's bad and good example pair, first without the lines and then with them. It approves
# plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/level-sample-eslint.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard level-sample-eslint.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh

# <rule> <pair> <entry>: two rules in force whose entry warns, and one on trial.
cases="react.lint.2 21 @eslint-react/no-array-index-key
react.lint.4 9 react-hooks/set-state-in-effect
react.lint.5 1 react-refresh/only-export-components"

# Every entry of react.lint.2 and react.lint.4 that the book holds at warning, and the trial one.
raised="$(printf '@eslint-react/%s ' no-array-index-key no-children-count no-children-for-each no-children-map \
	no-children-only no-children-to-array no-clone-element no-context-provider no-forward-ref \
	no-set-state-in-component-did-mount no-unnecessary-use-prefix no-use-context jsx-no-leaked-dollar \
	dom-no-flush-sync dom-no-use-form-state web-api-no-leaked-event-listener)react-hooks/set-state-in-effect react-refresh/only-export-components"

# ends_red <exit code> <eslint's json> <entry>: the bad side under the line: exit 1, and the entry at error.
ends_red() {
	[ "$1" = 1 ] && jq -e --arg rule "$3" '[.[].messages[] | select(.ruleId == $rule and .severity == 2)] | length > 0' "$2" >/dev/null
}
# The plants: a warning, and another rule's error, are no red of the entry.
for planted in '[{"messages":[{"ruleId":"a/b","severity":1}]}]' '[{"messages":[{"ruleId":"a/c","severity":2}]}]'; do
	! ends_red 1 <(echo "$planted") a/b || { echo "::error::a planted finding passed as red"; exit 1; }
done
ends_red 1 <(echo '[{"messages":[{"ruleId":"a/b","severity":2}]}]') a/b || { echo "::error::the planted red did not pass"; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:?}/level.XXXXXX")
root=$PWD
. .github/ci/pins.sh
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

# lint <when> <rule> <pair> <entry> <bad|good>: the example at src/index.tsx, ESLint's own exit code and findings.
lint() {
	local code=0 out=$work/$1-$2-$5.json
	cp "rulebook/pairs/$2/$3/$5.tsx" "$folder/src/index.tsx"
	in_project "$folder" "$home" node_modules/.bin/eslint --format json src/index.tsx >"$out" || code=$?
	echo "$1, $2 pair $3, $5: eslint ended $code: $(jq -r '[.[].messages[] | "\(.ruleId) severity \(.severity) line \(.line)"] | join(" | ")' "$out")"
	rm "$folder/src/index.tsx"
	[ "$1" = with ] || return 0
	if [ "$5" = bad ]; then
		ends_red "$code" "$out" "$4" || { echo "::error::$2: the bad side did not end red by $4"; failed=1; }
	elif [ "$code" != 0 ]; then
		echo "::error::$2: the good side did not end green"
		failed=1
	fi
}

# all <without|with>: every case, both sides.
all() {
	local rule pair entry side
	while read -r rule pair entry; do
		for side in bad good; do lint "$1" "$rule" "$pair" "$entry" "$side"; done
	done <<<"$cases"
}

cp "$folder/.gragas/pin.json" "$work/pin.before"
echo 'export const answer = 42;' >"$folder/src/index.tsx"
levels "$work/levels.without"
all without

jq '.level = [{"for":"rule:react.lint.2","is":"error"},{"for":"rule:react.lint.4","is":"error"},{"for":"rule:react.lint.5","is":"error"}]' \
	"$work/pin.before" >"$folder/.gragas/pin.json"
echo "the lines the project adds to .gragas/pin.json:"
jq -c '.level' "$folder/.gragas/pin.json"
gg "$folder" preset --apply
echo 'export const answer = 42;' >"$folder/src/index.tsx"
levels "$work/levels.with"
all with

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
