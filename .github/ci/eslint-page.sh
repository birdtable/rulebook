#!/usr/bin/env bash
# The ESLint install commands of docs/tools/eslint.md are the line the locked ESLint plugin installs by
# (plugin.json, /wiring/install), with globals after it, and one more for each installer that installs
# the release by its tag's commit, which gragas init then takes by --installed. The page imports the
# preset from the file gragas builds. Red where any of these differ. Red too where README.md installs a gragas
# older than the book's min_engine, or none.
#
# usage: bash .github/ci/eslint-page.sh [command|release pnpm|npm], from the repository's root; with
# command it prints the page's install command of the plugins for that installer, with release the one
# of the release
set -euo pipefail

page=docs/tools/eslint.md
name=$(jq -r .name rulebook/rulebook.json)
version=$(jq -r .version rulebook/rulebook.json)
plugin=$(jq -r '.plugins[] | select(.name == "eslint") | .version' plugins/lock.json)
manifest=plugins/eslint/$plugin/plugin.json
globals=$(jq -r '.packages["node_modules/globals"].version' .github/ci/pairs-tools/package-lock.json)
packages=$(jq -r '[.wiring.install[] | select(test("@[0-9]+\\.[0-9]+\\.[0-9]+$"))] | join(" ")' "$manifest")

# command_of <page> <first word> [release]: the command of the page's sh block that begins with that word, as one line:
# the one that installs the release, by its git address, or else the one that does not.
command_of() {
	awk -v first="$2" -v release="${3:+1}" '
		/^```sh$/ { block = 1; line = ""; next }
		/^```$/ { if (block && index(line, first " ") == 1 && (index(line, "@git+") > 0) == (release == 1)) print line; block = 0; next }
		block { sub(/\\$/, ""); line = line " " $0; gsub(/[ \t]+/, " ", line); sub(/^ /, "", line); sub(/ $/, "", line) }
	' "$1" | tr -d '"' | head -n 1
}

case ${1:-} in
command)
	command_of "$page" "$2"
	exit
	;;
release)
	command_of "$page" "$2" release
	exit
	;;
esac

engine=$(jq -r .min_engine rulebook/rulebook.json)

# whole_lines <page>: the page with each continued line joined to the one before it.
whole_lines() {
	awk 'held != "" { sub(/^[ \t]+/, "") }
		sub(/[ \t]*\\$/, "") { held = held $0 " "; next }
		{ print held $0; held = "" }' "$1"
}

# agrees <page>: both commands, the gragas steps and every import of the preset are the expected ones.
agrees() {
	local got want imports
	for first in pnpm npm; do
		case $first in
		pnpm) want="pnpm add --save-dev --save-exact" ;;
		npm) want="npm install --save-dev --save-exact --legacy-peer-deps" ;;
		esac
		want="$want $name@git+https://github.com/birdtable/rulebook.git#<commit>"
		if [ "$(command_of "$1" "$first" release)" != "$want" ]; then
			echo "::error file=$page::the $first command that installs the release has to read: $want"
			return 1
		fi
		case $first in
		pnpm) want="pnpm add --save-dev --save-exact $packages globals@$globals" ;;
		npm) want="npm install --save-dev --save-exact --legacy-peer-deps $packages globals@$globals" ;;
		esac
		got=$(command_of "$1" "$first")
		if [ "$got" != "$want" ]; then
			echo "::error file=$page::the $first install command differs from $manifest. It has to read: $want"
			return 1
		fi
	done
	for want in "needs gragas $engine or later" "--version $version " \
		"gragas fetch --apply" "git ls-remote https://github.com/birdtable/rulebook 'refs/tags/v$version^{}'"; do
		if ! grep -q -F -e "$want" "$1"; then
			echo "::error file=$page::the page does not say: $want"
			return 1
		fi
	done
	# Approval is two lines, each whole: the plan, which is read, and the line that records it. A first set-up
	# approves by the release, then writes; CI and another machine approve by the lock.
	local release="gragas plugin approve --from https://github.com/birdtable/rulebook --version $version --content-hash t2:<hash>"
	for want in "$release" "$release --digest sha256:<digest> --apply" \
		"gragas init --kind project --rulebook $name --from https://github.com/birdtable/rulebook --version $version --tags part:ts,kind:cli --installed $name --publisher birdtable --apply" \
		"gragas init --kind project --rulebook $name --from https://github.com/birdtable/rulebook --version $version --tags part:ts,kind:cli --installed $name" \
		"gragas plugin approve --from-lock" "gragas plugin approve --from-lock --digest sha256:<digest> --apply"; do
		if ! grep -q -x -F -e "$want" <<<"$(whole_lines "$1")"; then
			echo "::error file=$page::the page has no line: $want"
			return 1
		fi
	done
	if grep -q -F "gragas plugin add" "$1"; then
		echo "::error file=$page::the page adds a plugin in a project, which gragas refuses"
		return 1
	fi
	imports=$(grep -o 'from "[^"]*/eslint/eslint.config.mjs"' "$1" | sort -u)
	if [ "$imports" != "from \"./.gragas/presets/eslint/eslint.config.mjs\"" ]; then
		echo "::error file=$page::the preset is imported from something other than the file gragas builds"
		return 1
	fi
}

# installs <readme>: every gragas its install lines name reads this book, so none is older than min_engine.
installs() {
	local named version
	named=$(sed -n -E 's#^go install github\.com/birdtable/gragas/cmd/gragas@v([0-9]+\.[0-9]+\.[0-9]+)$#\1#p' "$1")
	if [ -z "$named" ]; then
		echo "::error file=README.md::no line installs gragas by a release's version"
		return 1
	fi
	for version in $named; do
		if [ "$(printf '%s\n' "$engine" "$version" | sort -t. -k1,1n -k2,2n -k3,3n | head -n 1)" != "$engine" ]; then
			echo "::error file=README.md::README.md installs gragas $version and the book needs $engine or later"
			return 1
		fi
	done
}

# The plants: the check has to be red over each before its green over the page counts.
plant=$(mktemp -d "${TMPDIR:-/tmp}/eslint-page.XXXXXX")
sed 's/eslint-plugin-zod@5\.4\.0/eslint-plugin-zod@5.3.0/' "$page" >"$plant/version.md"
sed 's/ eslint-plugin-check-file@3\.3\.2//' "$page" >"$plant/missing.md"
sed "s#from \"./.gragas/presets#from \"@example/other/presets#" "$page" >"$plant/import.md"
sed '/^gragas plugin approve --from-lock /s/ --digest sha256:<digest> --apply$/ --apply/' "$page" >"$plant/digest.md"
sed '/^gragas plugin approve --from-lock$/d' "$page" >"$plant/plan.md"
sed '/^gragas fetch --apply$/d' "$page" >"$plant/fetch.md"
sed 's/^gragas fetch --apply$/&\ngragas plugin add x --apply/' "$page" >"$plant/add.md"
sed '/^  --content-hash t2:<hash>$/d' "$page" >"$plant/release-plan.md"
sed 's/^  --content-hash t2:<hash> --digest sha256:<digest> --apply$/  --content-hash t2:<hash>/' "$page" >"$plant/release-apply.md"
sed 's/^\(  --tags part:ts,kind:cli .*\) --apply$/\1/' "$page" >"$plant/init.md"
sed '/--publisher birdtable --apply$/s/ --installed gragas-rules//' "$page" >"$plant/installed.md"
sed '/^  --tags part:ts,kind:cli --installed gragas-rules$/s/ --installed gragas-rules//' "$page" >"$plant/installed-plan.md"
sed '/^pnpm add .*@git+/d' "$page" >"$plant/release-pnpm.md"
sed 's/^\(npm install .*@git+.*#\)<commit>$/\1v7.0.0/' "$page" >"$plant/release-npm.md"
sed '/^git ls-remote /d' "$page" >"$plant/release-commit.md"
sed '/^  --tags part:ts,kind:cli /s/ --publisher birdtable//' "$page" >"$plant/publisher.md"
for case in version missing import digest release-plan release-apply init publisher plan fetch add installed installed-plan release-pnpm release-npm release-commit; do
	if agrees "$plant/$case.md" >/dev/null; then
		echo "::error::the plant passed: $case"
		exit 1
	fi
done
sed -E 's#(cmd/gragas@v)[0-9.]+$#\10.0.1#' README.md >"$plant/readme-old.md"
sed '/cmd\/gragas@v/d' README.md >"$plant/readme-none.md"
for case in readme-old readme-none; do
	if installs "$plant/$case.md" >/dev/null; then
		echo "::error::the plant passed: $case"
		exit 1
	fi
done

agrees "$page"
installs README.md
