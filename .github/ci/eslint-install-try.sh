#!/usr/bin/env bash
# The page's own install commands on a release release.sh really built: an empty project for each of pnpm and npm, the
# page's whole eslint.config.js, the plugins and then the release by its
# tag's commit; then the page's gragas steps in the same project, read from the page, after which
# gragas has built the preset the config imports, and one good file is clean and one bad file found. Then
# the override the page gives for npm's plain ci.
# No package's install script runs. The release is read
# from a local repository that holds its tag, in the place of the public one. It runs on a hosted runner, from
# the repository's root.
#
# Every row's gragas steps name the version the build made, not the last published one the page names.
#
# usage: bash .github/ci/eslint-install-try.sh <bare repository with the release's tag> <the version the build made>
#   [<row>...]: the rows to run, of pnpm, npm and npm_override; with none, all three.
set -euo pipefail

# It approves plugins, which a person's or an agent's machine never does on its own: a runner made for the run
# alone may.
if [ "${GITHUB_ACTIONS:-}" != true ]; then
	echo "eslint-install-try.sh approves plugins, so it runs on GitHub Actions alone" >&2
	exit 1
fi
. .github/ci/release-checks.sh

tagged=$(cd "${1:?the repository that holds the release tag}" && pwd)
root=$PWD
page=docs/tools/eslint.md
built=${2:?the version the build made}
rows=("${@:3}")
[ "${#rows[@]}" != 0 ] || rows=(pnpm npm npm_override)
# The version the page names, which each of its commands is swapped from.
page_version=$(jq -r .version rulebook/rulebook.json)
git -C "$tagged" rev-parse -q --verify "refs/tags/v$built" >/dev/null ||
	{ echo "::error::$tagged holds no tag v$built"; exit 1; }
work=$(mktemp -d "${RUNNER_TEMP:?}/eslint-try.XXXXXX")
export GIT_AUTHOR_NAME=try GIT_AUTHOR_EMAIL=try@example.invalid
export GIT_COMMITTER_NAME=try GIT_COMMITTER_EMAIL=try@example.invalid

npm --prefix held/pnpm ci --ignore-scripts --no-audit --no-fund
pnpm=$root/held/pnpm/node_modules/@pnpm/exe.linux-x64/pnpm
bash .github/ci/gragas-build.sh "$work/build"
echo "gragas is built from $(grep '^gragas:' tools.yaml)"
echo "node $(node --version), npm $(npm --version), pnpm $("$pnpm" --version)"

# The page's whole eslint.config.js: the first js block that imports the preset as `rulebook`.
awk '/^```js$/ { block = 1; text = ""; next }
	/^```$/ { if (block && text ~ /import rulebook from/) { printf "%s", text; exit } block = 0; next }
	block { text = text $0 "\n" }' "$page" >"$work/eslint.config.js"
[ -s "$work/eslint.config.js" ] || { echo "::error file=$page::no eslint.config.js block"; exit 1; }

failed=0
pins=$(lock_pins "$root" folder)

# Prints each installed package whose own package.json names an install script.
scripted='const fs = require("fs"), path = require("path"), seen = new Set();
const walk = (at) => {
	for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
		const full = path.join(at, entry.name);
		if (entry.isDirectory()) walk(full);
		else if (entry.name === "package.json") {
			let read;
			try { read = JSON.parse(fs.readFileSync(full, "utf8")); } catch { continue; }
			const hooks = ["preinstall", "install", "postinstall"].filter((name) => read.scripts?.[name]);
			if (hooks.length && read.name) seen.add(read.name + "@" + read.version + ": " + hooks.join(", "));
		}
	}
};
walk("node_modules");
console.log([...seen].sort().join("\n") || "none");'

# ran <command>: prints the command and its exit code.
ran() {
	local code=0
	echo "\$ $*"
	"$@" || code=$?
	echo "exit $code: $*"
	return "$code"
}

# block <language> <text in it>: the page's block of that language that holds the text; red if there is none.
block() {
	awk -v open='```'"$1" -v want="$2" '$0 == open { inside = 1; text = ""; next }
		/^```$/ { if (inside && index(text, want)) { printf "%s", text; found = 1; exit } inside = 0; next }
		inside { text = text $0 "\n" }
		END { if (!found) { print "no " open " block with " want > "/dev/stderr"; exit 1 } }' "$root/$page"
}

# override: in an npm project installed with the flag, writes the page's override into package.json and finds what
# has to run before a plain npm ci is green. It only reports.
override() {
	local add
	add=$(block json overrides) || return 1
	jq --argjson add "$add" '. + $add' package.json >package.json.new
	mv package.json.new package.json
	! ran npm ci --ignore-scripts || return 0
	ran npm install --ignore-scripts || ran npm install --ignore-scripts --legacy-peer-deps || true
	ran npm ci --ignore-scripts
}

# scaffold <folder>: a new project with one good file and one bad file.
scaffold() {
	mkdir -p "$1/src"
	echo '{"name":"try","private":true,"type":"module"}' >"$1/package.json"
	echo '{"compilerOptions":{"strict":true,"module":"nodenext","target":"es2024"},"include":["src"]}' >"$1/tsconfig.json"
	cp "$work/eslint.config.js" "$1/"
	echo 'export const answer = 42;' >"$1/src/answer.ts"
	echo 'export const held: any = 1;' >"$1/src/held.ts"
}

# add <installer> <folder> [with no flag]: the page's own command in that folder.
add() {
	local line words
	line=$(bash .github/ci/eslint-page.sh command "$1")
	[ -z "${3:-}" ] || line=${line// --legacy-peer-deps/}
	read -r -a words <<<"$line"
	[ "${words[0]}" = "$1" ] || { echo "::error file=$page::no $1 command"; return 1; }
	[ "$1" != pnpm ] || words[0]=$pnpm
	(cd "$2" && "${words[@]}" --ignore-scripts) || return 1
	# The release by its tag's commit, from the repository that holds the built tag in the place of the public one.
	line=$(bash .github/ci/eslint-page.sh release "$1")
	[ -z "${3:-}" ] || line=${line// --legacy-peer-deps/}
	[[ $line == *" gragas-rules@git+https://github.com/birdtable/rulebook.git#<commit>" ]] ||
		{ echo "::error file=$page::no $1 command that installs the release by its commit"; return 1; }
	line=${line%git+https://*}git+file://$tagged#$(git -C "$tagged" rev-parse "v$built^{commit}")
	echo "swap: the release is installed from $tagged at the commit of v$built"
	read -r -a words <<<"$line"
	[ "$1" != pnpm ] || words[0]=$pnpm
	(cd "$2" && "${words[@]}" --ignore-scripts)
}

# linted <row> <folder>: the good file is clean and the bad file is red by the rule it breaks.
linted() {
	local said
	(cd "$2" && node_modules/.bin/eslint src/answer.ts) || { echo "::error::$1: the good file is not clean"; return 1; }
	if said=$(cd "$2" && node_modules/.bin/eslint src/held.ts 2>&1); then
		echo "::error::$1: the bad file passed"
		return 1
	fi
	echo "$said"
	grep -q -F '@typescript-eslint/no-explicit-any' <<<"$said" ||
		{ echo "::error::$1: the bad file is red for another reason"; return 1; }
}

# ended <row> <check's exit> <check's screen> <folder>: what the page promises of its steps alone. gragas built the
# preset, check ends 4, not ready, for eslint, ast-grep, tsc, dependency-cruiser and rulebook-checks and no other
# tool (gragas starts no program below the project, the page installs none outside it and sets no network block), and
# it says nothing of an installed build.
ended() {
	local row=$1 code=$2 joined bad tools
	# gragas breaks its screen at a width, piped too, so the words are joined before they are searched.
	joined=$(tr -s '[:space:]' ' ' <<<"$3")
	echo "gragas check ended $code"
	[ "$code" = 4 ] || { echo "::error::$row: gragas check ended $code, not 4"; return 1; }
	tools=$(grep -o -e '[a-z0-9_-]*: [0-9]* bindings\{0,1\} not judged' <<<"$joined" | sed 's/:.*//' | LC_ALL=C sort |
		tr '\n' ' ') || tools=""
	[ "$tools" = "ast-grep dependency-cruiser eslint rulebook-checks tsc " ] ||
		{ echo "::error::$row: gragas check did not judge '$tools', not 'ast-grep dependency-cruiser eslint rulebook-checks tsc '"; return 1; }
	[ -f "$4/.gragas/presets/eslint/eslint.config.mjs" ] ||
		{ echo "::error::$row: init built no .gragas/presets/eslint/eslint.config.mjs"; return 1; }
	for bad in 'no installed build of release' 'was not held to the lock'; do
		if grep -q -F "$bad" <<<"$joined"; then
			echo "::error::$row: gragas check says '$bad'"
			return 1
		fi
	done
}

# checked <row> <folder>: the page's own gragas steps in the project, after which check ends as the page says.
# Only the sources they read from are swapped, each named in the output.
checked() {
	gragas() {
		(cd "$folder" && env -i HOME="$home" PATH="$PATH" GRAGAS_GIT="$(command -v git)" "$work/build/gragas" "$@")
	}
	local row=$1 folder=$2 ref digest init release apply approve ci commit home said="" hash="" at="" code=unrun shown="" joined="" one="" doc="" shipped=""
	mkdir "$work/home-$row" "$work/home-$row-ci"
	home=$work/home-$row
	# A release ships two files of each plugin, so a project's digests are over those, not the lock's.
	shipped=$(shipped_pins "$root" "$pins") || return 1
	read -r ref digest <<<"$(grep '^eslint@' <<<"$shipped")"
	[ -n "$ref" ] && [ -n "$digest" ] || { echo "::error::$row: the lock pins no eslint"; return 1; }
	grep -q -F '`node_modules/` in `.gitignore`' "$page" ||
		{ echo "::error file=$page::the page does not say to keep node_modules out of git"; return 1; }
	echo 'node_modules/' >"$folder/.gitignore"
	init=$(block sh 'gragas init') || return 1
	release=$(block sh 'gragas plugin approve --from https') || return 1
	apply=$(block sh '--digest sha256:<digest> --apply') || return 1
	ci=$(block sh 'gragas plugin approve --from-lock') || return 1
	approve=$(block sh 'gragas plugin approve --from-lock --digest') || return 1
	commit=$(block sh 'gragas check') || return 1
	echo "swap: the release repository https://github.com/birdtable/rulebook is $tagged"
	# One text of every block, in the page's order; a line that starts with ci: is run on a second machine.
	init=$init$'\n'$release$'\n'$apply$'\n'ci:$'\n'$ci$'\n'$approve$'\n'$commit
	init=${init//https:\/\/github.com\/birdtable\/rulebook /$tagged }
	echo "swap: the page names version $page_version, and the build made $built"
	init=${init//--version $page_version /--version $built }
	grep -q -F -e "--version $built " <<<"$init" ||
		{ echo "::error file=$page::the release's version was not swapped"; return 1; }
	grep -q -F -e "--from $tagged " <<<"$init" ||
		{ echo "::error file=$page::the release repository was not swapped"; return 1; }
	# The digest comes from the plan's last line unread. That is for this try alone: a throwaway hosted runner, a
	# state folder of the run's own, no secret in the job. A project's own workflow holds the digest a person read.
	# Without -r, read joins the lines a backslash continues.
	# shellcheck disable=SC2162
	while read line; do
		if [ "$line" = ci: ]; then
			home=$work/home-$row-ci one=""
			continue
		fi
		if [[ $line == *'t2:<hash>'* ]]; then
			[ -n "$hash" ] || {
				release_differs "$folder" "$tagged" "v$built"
				echo "::error::$row: the plan of init printed no hash"; return 1; }
			line=${line/'t2:<hash>'/$hash}
		fi
		if [[ $line == *'sha256:<digest>'* ]]; then
			[ -n "$one" ] || { echo "::error::$row: no plan was read before this line"; return 1; }
			line=${line/'sha256:<digest>'/$one}
		fi
		read -r -a words <<<"$line"
		echo "\$ $line"
		case $line in
		"gragas check")
			code=0
			said=$(gragas check 2>&1) || code=$?
			;;
		"gragas plugin approve --from-lock")
			shown=$(gragas plugin approve --from-lock 2>&1 </dev/null) || { echo "$shown"; return 1; }
			echo "$shown"
			# gragas breaks its screen at a width, piped too, so the words are joined before they are searched.
			joined=$(tr -s '[:space:]' ' ' <<<"$shown")
			one=$(grep -o -e 'gragas plugin approve --from-lock --digest sha256:[0-9a-f]\{64\} --apply' <<<"$joined" | tail -n 1 |
				grep -o -e 'sha256:[0-9a-f]\{64\}') || one=""
			[ -n "$one" ] || { echo "::error::$row: the plan printed no line with a digest"; return 1; }
			# Every plugin that the one approval covers is held to the lock, read as fields, before it is recorded.
			doc=$(gragas plugin approve --from-lock --json </dev/null) || { echo "$doc"; return 1; }
			shown_pinned "$doc" "$shipped" || return 1
			# The plant: with one digit of one pin changed, the same answer is refused.
			! shown_pinned "$doc" "${shipped/"$digest"/"${digest%?}x"}" >/dev/null ||
				{ echo "::error::$row: a changed pin passed"; return 1; }
			;;
		"gragas plugin approve --from-lock "*)
			shown=$(gragas "${words[@]:1}" 2>&1 </dev/null) || { echo "$shown"; return 1; }
			echo "$shown"
			joined=$(tr -s '[:space:]' ' ' <<<"$shown")
			grep -q -F "$ref approved as $digest" <<<"$joined" ||
				{ echo "::error::$row: $ref was not approved as $digest, the sum of the files a release ships"; return 1; }
			;;
		"gragas plugin approve --from "*)
			shown=$(gragas "${words[@]:1}" 2>&1 </dev/null) || { echo "$shown"; return 1; }
			echo "$shown"
			at=$(tr -s '[:space:]' ' ' <<<"$shown" | grep -o -e '--digest sha256:[0-9a-f]\{64\} --apply' | tail -n 1) || at=""
			[ -z "$at" ] || one=$(grep -o -e 'sha256:[0-9a-f]\{64\}' <<<"$at")
			;;
		"gragas init "*)
			shown=$(gragas "${words[@]:1}" 2>&1 </dev/null) || [[ $line != *--apply ]] ||
				{ echo "$shown"; release_differs "$folder" "$tagged" "v$built"; return 1; }
			echo "$shown"
			[ -n "$hash" ] || hash=$(grep -o -e 't2:[0-9a-f]\{64\}' <<<"$(tr -s '[:space:]' ' ' <<<"$shown")" | head -n 1) || hash=""
			;;
		"gragas "*) gragas "${words[@]:1}" </dev/null ;;
		"git "*) (cd "$folder" && "${words[@]}" </dev/null) ;;
		*) echo "::error file=$page::a step that is neither git's nor gragas's: $line"; return 1 ;;
		esac
	done <<<"$init"
	echo "$said"
	ended "$row" "$code" "$said" "$folder"
}

# The rows. Each runs in a shell of its own, so that a red one hides none of the others.
row_pnpm() {
	local project=$work/pnpm/app
	scaffold "$project"
	add pnpm "$project"
	(cd "$project" && ran "$pnpm" install --frozen-lockfile --ignore-scripts)
	echo "--- installed packages that declare an install script"
	(cd "$project" && node -e "$scripted")
	checked pnpm "$project"
	linted pnpm "$project"
}

# What the page says of npm with the flag: a plain npm ci stops. And the override written afterwards, reported.
row_npm() {
	local project=$work/npm/app
	scaffold "$project"
	add npm "$project"
	cp -r "$project" "$work/npm-after"
	! (cd "$project" && ran npm ci --ignore-scripts) ||
		echo "::warning file=$page::a plain npm ci is green after an install with the flag, which the page denies"
	(cd "$project" && ran npm ci --ignore-scripts --legacy-peer-deps)
	checked npm "$project"
	linted npm "$project"
	echo "--- npm, the override added after the install"
	(cd "$work/npm-after" && override) || echo "::warning::npm: no plain npm ci is green with the override added after"
}

# The page's way: the override before the install, no flag, then a plain npm ci.
row_npm_override() {
	local project=$work/npm-override add_
	scaffold "$project"
	add_=$(block json overrides)
	jq --argjson add "$add_" '. + $add' "$project/package.json" >"$project/package.json.new"
	mv "$project/package.json.new" "$project/package.json"
	add npm "$project" without-the-flag
	(cd "$project" && ran npm ci --ignore-scripts)
	checked npm_override "$project"
	linted npm-override "$project"
}

for row in "${rows[@]}"; do
	echo "--- $row"
	# Not under || or if: the shell would then not stop the row at its first error.
	set +e
	(
		set -e
		"row_$row"
	)
	code=$?
	set -e
	echo "row $row ended $code"
	[ "$code" = 0 ] || failed=1
done

exit "$failed"
