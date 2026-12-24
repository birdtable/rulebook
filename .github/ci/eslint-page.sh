#!/usr/bin/env bash
# The ESLint install commands of docs/tools/eslint.md are the line the locked ESLint plugin installs by
# (plugin.json, /wiring/install), with the rulebook's own package at its tag before it and globals after it. The
# page imports the preset from the package by the rulebook's name. Red where any of these differ.
#
# usage: bash .github/ci/eslint-page.sh [command pnpm|npm], from the repository's root; with command, it prints the
# page's install command for that installer
set -euo pipefail

page=docs/tools/eslint.md
name=$(jq -r .name rulebook/rulebook.json)
version=$(jq -r .version rulebook/rulebook.json)
plugin=$(jq -r '.plugins[] | select(.name == "eslint") | .version' plugins/lock.json)
manifest=plugins/eslint/$plugin/plugin.json
globals=$(jq -r '.packages["node_modules/globals"].version' .github/ci/pairs-tools/package-lock.json)
packages=$(jq -r '[.wiring.install[] | select(test("@[0-9]+\\.[0-9]+\\.[0-9]+$"))] | join(" ")' "$manifest")
source="$name@github:birdtable/rulebook#v$version"

# command <page> <first word>: the command of the page's sh block that begins with that word, as one line.
command_of() {
	awk -v first="$2" '
		/^```sh$/ { block = 1; line = ""; next }
		/^```$/ { if (block && index(line, first " ") == 1) print line; block = 0; next }
		block { sub(/\\$/, ""); line = line " " $0; gsub(/[ \t]+/, " ", line); sub(/^ /, "", line); sub(/ $/, "", line) }
	' "$1" | tr -d '"' | head -n 1
}

if [ "${1:-}" = command ]; then
	command_of "$page" "$2"
	exit
fi

digest=$(jq -r '.plugins[] | select(.name == "eslint") | .digest' plugins/lock.json)
engine=$(jq -r .min_engine rulebook/rulebook.json)

# agrees <page>: both commands, the gragas steps and every import of the preset are the expected ones.
agrees() {
	local got want imports
	for first in pnpm npm; do
		case $first in
		pnpm) want="pnpm add --save-dev --save-exact $source $packages globals@$globals" ;;
		npm) want="npm install --save-dev --save-exact --legacy-peer-deps $source $packages globals@$globals" ;;
		esac
		got=$(command_of "$1" "$first")
		if [ "$got" != "$want" ]; then
			echo "::error file=$page::the $first install command differs from $manifest. It has to read: $want"
			return 1
		fi
	done
	for want in "needs gragas $engine or later" "--version $version " \
		"git clone --depth 1 --branch eslint/v$plugin https://github.com/birdtable/gragas-plugins ../gragas-plugins" \
		"gragas plugin add ../gragas-plugins/plugins/eslint/$plugin --apply" \
		"gragas plugin approve eslint@$plugin --digest $digest --apply"; do
		if ! grep -q -F -e "$want" "$1"; then
			echo "::error file=$page::the page does not say: $want"
			return 1
		fi
	done
	imports=$(grep -o 'from "[^"]*/presets/eslint/eslint.config.js"' "$1" | sort -u)
	if [ "$imports" != "from \"$name/presets/eslint/eslint.config.js\"" ]; then
		echo "::error file=$page::the preset is imported from something other than the package $name"
		return 1
	fi
}

# The plants: the check has to be red over each before its green over the page counts.
plant=$(mktemp -d "${TMPDIR:-/tmp}/eslint-page.XXXXXX")
sed 's/eslint-plugin-zod@5\.4\.0/eslint-plugin-zod@5.3.0/' "$page" >"$plant/version.md"
sed 's/ eslint-plugin-check-file@3\.3\.2//' "$page" >"$plant/missing.md"
sed "s#from \"$name/presets#from \"@example/other/presets#" "$page" >"$plant/import.md"
sed "s/--digest sha256:./--digest sha256:x/" "$page" >"$plant/digest.md"
for case in version missing import digest; do
	if agrees "$plant/$case.md" >/dev/null; then
		echo "::error::the plant passed: $case"
		exit 1
	fi
done

agrees "$page"
