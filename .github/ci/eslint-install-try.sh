#!/usr/bin/env bash
# The page's own install commands on a release release.sh really built: an empty project, pnpm and then npm, the
# page's whole eslint.config.js, one good file clean and one bad file found; then gragas init and check in the
# same project, which have to find the installed package. No package's install script runs. The release is read
# from a local repository that holds its tag, in the place of the public one. It runs on a hosted runner, from
# the repository's root.
#
# usage: bash .github/ci/eslint-install-try.sh <bare repository with the release's tag>
set -euo pipefail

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

# ran <command>: prints the command and its exit code.
ran() {
	local code=0
	echo "\$ $*"
	"$@" || code=$?
	echo "exit $code: $*"
	return "$code"
}

# override: in an npm project installed with the flag, writes the override for the one range that needs the flag
# into package.json and finds what has to run before a plain npm ci is green.
override() {
	jq '.overrides = {"eslint-plugin-react": {"eslint": "$eslint"}}' package.json >package.json.new
	mv package.json.new package.json
	! ran npm ci --ignore-scripts || return 0
	ran npm install --ignore-scripts || ran npm install --ignore-scripts --legacy-peer-deps || true
	ran npm ci --ignore-scripts
}

for installer in pnpm npm; do
	echo "--- $installer"
	project=$work/$installer
	mkdir -p "$project/src"
	echo '{"name":"try","private":true,"type":"module"}' >"$project/package.json"
	echo '{"compilerOptions":{"strict":true,"module":"nodenext","target":"es2024"},"include":["src"]}' >"$project/tsconfig.json"
	cp "$work/eslint.config.js" "$project/"
	echo 'export const answer = 42;' >"$project/src/answer.ts"
	echo 'export const held: any = 1;' >"$project/src/held.ts"
	git init -q "$project"

	line=$(bash .github/ci/eslint-page.sh command "$installer")
	line=${line//github:birdtable\/rulebook#v$version/git+file://$tagged#v$version}
	read -r -a words <<<"$line"
	[ "${words[0]}" = "$installer" ] || { echo "::error file=$page::no $installer command"; exit 1; }
	[ "$installer" != pnpm ] || words[0]=$pnpm
	(cd "$project" && "${words[@]}" --ignore-scripts)
	# What a project's CI runs: the install again from the lock file, with none of the flags of the first one.
	if [ "$installer" = npm ]; then
		cp -r "$project" "$work/npm-override"
		# Red does not end the script: the override below and what follows are read either way.
		(cd "$project" && ran npm ci --ignore-scripts) || { echo "::error::npm: a plain npm ci is red"; failed=1; }
		echo "--- npm with the override"
		(cd "$work/npm-override" && override) || echo "::warning::npm: no plain npm ci is green with the override"
		# The rest of the npm rows read an installed project, however the plain npm ci ended.
		(cd "$project" && ran npm ci --ignore-scripts --legacy-peer-deps)
	else
		(cd "$project" && "$pnpm" install --frozen-lockfile --ignore-scripts)
	fi

	(cd "$project" && node_modules/.bin/eslint src/answer.ts) ||
		{ echo "::error::$installer: the good file is not clean"; exit 1; }
	if said=$(cd "$project" && node_modules/.bin/eslint src/held.ts 2>&1); then
		echo "::error::$installer: the bad file passed"
		exit 1
	fi
	echo "$said"
	grep -q -F '@typescript-eslint/no-explicit-any' <<<"$said" ||
		{ echo "::error::$installer: the bad file is red for another reason"; exit 1; }

	gragas() {
		(cd "$project" && env HOME="$work/home-$installer" GRAGAS_GIT="$(command -v git)" "$work/build/gragas" "$@")
	}
	mkdir "$work/home-$installer"
	gragas init --kind project --rulebook gragas-rules --from "file://$tagged" --version "$version" \
		--parts ts --kinds cli --apply
	said=$(gragas check 2>&1) || true
	echo "$said"
	[ -n "$said" ] || { echo "::error::$installer: gragas check said nothing"; exit 1; }
	if grep -q -F 'no installed build of release' <<<"$said"; then
		echo "::error::$installer: gragas does not find the installed package"
		exit 1
	fi
done

exit "$failed"
