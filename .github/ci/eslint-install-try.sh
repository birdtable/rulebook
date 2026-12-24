#!/usr/bin/env bash
# The page's own install commands on a release release.sh really built: an empty project for each of pnpm and npm, the
# page's whole eslint.config.js, one good file clean and one bad file found; then gragas init and check in the
# same project, which have to find the installed package. Then the lines the page gives for npm's plain ci and
# for pnpm with unhoisted plugins. No package's install script runs. The release is read
# from a local repository that holds its tag, in the place of the public one. It runs on a hosted runner, from
# the repository's root.
#
# usage: bash .github/ci/eslint-install-try.sh <bare repository with the release's tag>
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
version=$(jq -r .version rulebook/rulebook.json)
work=$(mktemp -d "${RUNNER_TEMP:?}/eslint-try.XXXXXX")

npm --prefix held/pnpm ci --ignore-scripts --no-audit --no-fund
pnpm=$root/held/pnpm/node_modules/@pnpm/exe.linux-x64/pnpm
bash .github/ci/gragas-build.sh "$work/build"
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

# Prints each package the files of a folder import by name.
imports='const fs = require("fs"), path = require("path"), seen = new Set();
for (const file of fs.readdirSync(process.argv[1], { recursive: true }).filter((name) => /\.[cm]?js$/.test(name))) {
	const text = fs.readFileSync(path.join(process.argv[1], file), "utf8");
	for (const [, from] of text.matchAll(/(?:\bfrom|\bimport\()\s*["\x27]([^./"\x27][^"\x27]*)["\x27]/g)) {
		if (!from.startsWith("node:")) seen.add(from.split("/").slice(0, from.startsWith("@") ? 2 : 1).join("/"));
	}
}
console.log([...seen].sort().join("\n"));'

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
	line=${line//github:birdtable\/rulebook#v$version/git+file://$tagged#v$version}
	[ -z "${3:-}" ] || line=${line// --legacy-peer-deps/}
	read -r -a words <<<"$line"
	[ "${words[0]}" = "$1" ] || { echo "::error file=$page::no $1 command"; return 1; }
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

# named <folder>: the installed package is the one the page's pnpm line names; it prints what the preset imports
# that the line leaves out.
named() {
	local installed extensions imported
	installed=$(jq -r .name "$1/node_modules/gragas-rules/package.json")
	extensions=$(block yaml packageExtensions) || return 1
	extensions=${extensions#packageExtensions: }
	jq -e --arg name "$installed" 'has($name)' <<<"$extensions" >/dev/null ||
		{ echo "::error file=$page::the packageExtensions line does not name the installed package, $installed"; return 1; }
	node -e "$imports" "$1/node_modules/$installed/presets/eslint" | while read -r imported; do
		jq -e --arg name "$installed" --arg peer "$imported" '.[$name].peerDependencies | has($peer)' \
			<<<"$extensions" >/dev/null || echo "::warning::the preset imports $imported, which the line does not name"
	done
}

# checked <row> <folder>: gragas init and check in the project find the installed package.
checked() {
	gragas() {
		(cd "$folder" && env -i HOME="$work/home-$row" PATH="$PATH" GRAGAS_GIT="$(command -v git)" "$work/build/gragas" "$@")
	}
	local row=$1 folder=$2 ref digest said bad code=0
	mkdir "$work/home-$row"
	git init -q "$folder"
	gragas init --kind project --rulebook gragas-rules --from "$tagged" --version "$version" \
		--parts ts --kinds cli --apply
	gragas fetch --apply
	# The plugins the release was built with, at the digests the job's own release.sh approved them by. One the
	# project does not lock is refused, which the check below then has no use for.
	while read -r ref digest; do
		gragas plugin approve "$ref" --digest "$digest" --apply </dev/null || echo "not approved here: $ref"
	done <<<"$pins"
	said=$(gragas check 2>&1) || code=$?
	echo "$said"
	echo "gragas check ended $code"
	[ "$code" -le 1 ] || { echo "::error::$row: gragas check ended $code"; return 1; }
	for bad in 'no installed build of release' 'was not held to the lock'; do
		if grep -q -F "$bad" <<<"$said"; then
			echo "::error::$row: gragas check says '$bad'"
			return 1
		fi
	done
}

# The rows. Each runs in a shell of its own, so that a red one hides none of the others.
row_pnpm() {
	local project=$work/pnpm
	scaffold "$project"
	add pnpm "$project"
	(cd "$project" && ran "$pnpm" install --frozen-lockfile --ignore-scripts)
	linted pnpm "$project"
	named "$project"
	echo "--- installed packages that declare an install script"
	(cd "$project" && node -e "$scripted")
	checked pnpm "$project"
}

# What the page says of npm with the flag: a plain npm ci stops. And the override written afterwards, reported.
row_npm() {
	local project=$work/npm
	scaffold "$project"
	add npm "$project"
	cp -r "$project" "$work/npm-after"
	! (cd "$project" && ran npm ci --ignore-scripts) ||
		echo "::warning file=$page::a plain npm ci is green after an install with the flag, which the page denies"
	(cd "$project" && ran npm ci --ignore-scripts --legacy-peer-deps)
	linted npm "$project"
	checked npm "$project"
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
	linted npm-override "$project"
}

# pnpm with the plugins not hoisted, in a workspace, with the page's line.
row_pnpm_unhoisted() {
	local space=$work/unhoisted extensions
	scaffold "$space/packages/app"
	echo '{"name":"root","private":true}' >"$space/package.json"
	extensions=$(block yaml packageExtensions)
	printf 'packages:\n  - packages/*\nhoist: false\npublicHoistPattern: []\n%s\n' "$extensions" >"$space/pnpm-workspace.yaml"
	add pnpm "$space/packages/app"
	(cd "$space" && ran "$pnpm" install --frozen-lockfile --ignore-scripts)
	linted pnpm-unhoisted "$space/packages/app"
}

# pnpm with the global virtual store, with the page's line. It counts only if the package lies outside the project.
row_pnpm_store() {
	local project=$work/store real extensions
	scaffold "$project"
	extensions=$(block yaml packageExtensions)
	printf 'enableGlobalVirtualStore: true\n%s\n' "$extensions" >"$project/pnpm-workspace.yaml"
	add pnpm "$project"
	real=$(realpath "$project/node_modules/gragas-rules")
	case $real in
	"$project"/*) echo "::error::pnpm-store: the package still lies inside the project, so nothing was tried"; return 1 ;;
	esac
	(cd "$project" && ran "$pnpm" install --frozen-lockfile --ignore-scripts)
	linted pnpm-store "$project"
}

for row in pnpm npm npm_override pnpm_unhoisted pnpm_store; do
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
