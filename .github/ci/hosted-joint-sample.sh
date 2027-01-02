#!/usr/bin/env bash
# Two things on a made-up React app set up as a user would, on the committed book: that an ESLint entry's paths
# reach the linter, so one text is red in a .cjs file and not in a .ts file; and that a project can hold
# code.size.3's complexity at 12 and raise it to error by its own lines, so a function of 13 is red and one of 12
# clean. The form is that of a sample of a project's own limits. It approves plugins, so it runs on a hosted runner
# alone.
#
# usage, from the repository's root: bash .github/ci/hosted-joint-sample.sh <the id of the first new ts.lint rule>
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-joint-sample.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh
new=$1

# ended <exit code> <eslint's json> <entry>: "<exit code> <the entry's highest severity, or - where it says nothing>".
# A file ESLint could not read says nothing of any entry, so it ends as unread.
ended() {
	jq -e '[.[].messages[] | select(.fatal)] | length == 0' "$2" >/dev/null || { echo "$1 unread"; return; }
	echo "$1 $(jq -r --arg rule "$3" '[.[].messages[] | select(.ruleId == $rule) | .severity] | max // "-"' "$2")"
}
planted='[{"messages":[{"ruleId":"a/b","severity":1},{"ruleId":"a/c","severity":2}]}]'
[ "$(ended 1 <(echo "$planted") a/b),$(ended 0 <(echo "$planted") a/d),$(ended 1 <(echo '[{"messages":[{"fatal":true}]}]') a/b)" = "1 1,0 -,1 unread" ] ||
	{ echo "::error::the planted findings were misread"; exit 1; }

# The bad text of the rule's first pair, with its stand-in base class.
bad_text() {
	cat "rulebook/pairs/$new/1/bad/src/item.cjs"
}
# branches <n>: one function of complexity n.
branches() {
	local i
	printf 'export function pick(value: number): number {\n'
	for ((i = 1; i < $1; i++)); do printf '\tif (value === %s) {\n\t\treturn %s;\n\t}\n' "$i" "$i"; done
	printf '\treturn 0;\n}\n'
}
[ "$(branches 13 | grep -c 'if (')" = 12 ] || { echo "::error::the function is not the complexity it says"; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:?}/joint.XXXXXX")
root=$PWD
pinned_node "$work"
samples_setup

folder=$work/react
set_up "$folder" react "eslint ast-grep"
home=$work/home-react
failed=0

# lint <when> <file> <entry> <wanted> <maker> [arg...]: the text at <file>, ESLint's own exit code and findings.
lint() {
	local when=$1 file=$2 entry=$3 wanted=$4 code=0 out=$work/lint.json is
	shift 4
	(cd "$root" && "$@") >"$folder/$file"
	in_project "$folder" "$home" node_modules/.bin/eslint --format json "$file" >"$out" || code=$?
	rm "$folder/$file"
	echo "$when, $file, $entry: eslint ended $code: $(jq -r '[.[].messages[] | "\(.ruleId) severity \(.severity): \(.message)"] | join(" | ")' "$out")"
	is=$(ended "$code" "$out" "$entry") || is="$code unread"
	# shellcheck disable=SC2053 # wanted is a pattern.
	[[ $is == $wanted ]] || { echo "::error::$when, $file, $entry: ended as '$is', wanted '$wanted'"; failed=1; }
}
# level <file> <entry>: the entry as ESLint works it out for that file.
level() {
	echo 'export const answer = 42;' >"$folder/$1"
	in_project "$folder" "$home" node_modules/.bin/eslint --print-config "$1" >"$work/config.json"
	rm "$folder/$1"
	echo "the built config for $1: $2 $(jq -c --arg rule "$2" '.rules[$rule]' "$work/config.json")"
}

echo "== $new: one bad text in a .cjs file and in a .ts file"
level src/item.cjs constructor-super
level src/item.ts constructor-super
lint "paths" src/item.cjs constructor-super "* [12]" bad_text
lint "paths" src/item.ts constructor-super "* -" bad_text

# typescript-eslint turns this entry off for TypeScript files by itself, so the .ts file alone does not show that
# paths arrived. The built preset does: each block that turns the entry on names files, and none a TypeScript one.
cat >"$folder/blocks.mjs" <<'JS'
import preset from './.gragas/presets/eslint/eslint.config.mjs';
const on = [preset].flat(Infinity).filter((block) => {
	const set = block.rules?.['constructor-super'];
	return set !== undefined && ![0, 'off'].includes([set].flat()[0]);
});
const files = on.map((block) => (block.files ?? []).flat());
console.log('blocks that turn constructor-super on, by their files:', JSON.stringify(files));
const typescript = (glob) => /[.{,]([cm]?ts|tsx)\b/.test(glob);
process.exit(on.length > 0 && files.every((globs) => globs.length > 0 && !globs.some(typescript)) ? 0 : 1);
JS
in_project "$folder" "$home" node blocks.mjs || { echo "::error::the built preset does not hold constructor-super to JavaScript files"; failed=1; }
rm "$folder/blocks.mjs"

echo "== code.size.3: complexity 12, at error, by the project's own lines"
pin=$folder/.gragas/pin.json
cp "$pin" "$work/pin.before"
lint "without the lines" src/index.tsx complexity "* -" branches 13
jq '.change = [{"rule":"code.size.3","tool":"eslint","key":"complexity","value":{"max":12},"reason":"our limit"}]
	| .level = [{"for":"rule:code.size.3","is":"error"}]' "$work/pin.before" >"$pin"
jq -c '{change, level}' "$pin"
gg "$folder" preset --apply
level src/index.tsx complexity
lint "with the lines" src/index.tsx complexity "1 2" branches 13
lint "with the lines" src/index.tsx complexity "* -" branches 12

exit "$failed"
