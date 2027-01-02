#!/usr/bin/env bash
# ESLint loads one of the rulebook's own checks from a release pnpm installed by its tag, install scripts off.
#
# The release is not the rulebook's: it is one gragas makes here of a rulebook with no rule, which has one owner of its
# own who may publish checker code, asks for no second reviewer, and holds one checker, built from
# checkers/eslint-plugin as committed. Nothing in rulebook/ is read or changed. The tag is read from a local repository.
#
# It runs twice. First the checker is left out of the release, and ESLint has to stop because it finds no plugin
# there. Then the release holds it, and a config that sets a rule to warn has to be found by rulebook/no-warn-severity.
# No package's install script runs.
#
# usage: bash .github/ci/checker-load-try.sh, from the repository's root, on a hosted runner
set -euo pipefail
. .github/ci/pins.sh

fail() {
	echo "::error::$1"
	exit 1
}

root=$PWD
work=$(mktemp -d "${RUNNER_TEMP:?}/checker-load.XXXXXX")
name=gragas-checker-load
owner=checker-load
plugin=checkers/eslint-plugin/dist/plugin/index.js
git=$(command -v git)

pinned_node "$work"
npm --prefix held/pnpm ci --ignore-scripts --no-audit --no-fund
pnpm=$root/held/pnpm/node_modules/@pnpm/exe.linux-x64/pnpm
bash .github/ci/gragas-build.sh "$work/build"

# The checker, built away from the checkout and from the rulebook it is released in: README, package.json and dist/,
# as checkers-build.sh lays out a checker with a package.json.
mkdir "$work/source" "$work/built" "$work/built/eslint-plugin" "$work/home"
git archive HEAD checkers/eslint-plugin | tar -x -C "$work/source"
(
	cd "$work/source/checkers/eslint-plugin"
	npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
	npm run build
	cp -r README.md package.json dist "$work/built/eslint-plugin/"
)

# released <with|without>: a new rulebook released and tagged, with the checker or without it, and a bare repository
# at $work/<with|without>/tagged that holds the tag.
released() {
	local book=$work/$1/book checkers=()
	mkdir -p "$book" "$work/$1/releases"
	gragas() {
		(cd "$book" && env -i HOME="$work/home" PATH=/usr/bin:/bin GRAGAS_GIT="$git" "$work/build/gragas" "$@" </dev/null)
	}
	git -C "$book" init -q -b main
	git -C "$book" config user.name try
	git -C "$book" config user.email try@example.invalid
	gragas init --kind rulebook --name "$name" --owner "$owner" --apply
	if [ "$1" = with ]; then
		jq --arg owner "$owner" '.checker_second_reviewer = false
			| .owners |= map(if .owner_id == $owner then .checker_publishers = true else . end)' \
			"$book/rulebook.json" >"$work/$1/rulebook.json"
		cp "$work/$1/rulebook.json" "$book/rulebook.json"
		# A release refuses a row that names no committed tests, so the rulebook holds the checker's own.
		git archive HEAD checkers/eslint-plugin/test | tar -x -C "$book"
		# gragas holds the files it is given to those the rulebook has in the checker's folder, dist/ among them.
		cp -R "$work/built/eslint-plugin/." "$book/checkers/eslint-plugin/"
		printf '{"name":"eslint-plugin","tool":"eslint","publisher":"%s","tests":"test","licence":"Apache-2.0"}\n' "$owner" >"$book/checkers.jsonl"
		checkers=(--checkers ../../built)
	fi
	git -C "$book" add -A
	git -C "$book" commit -q -m book
	gragas release --releases ../releases "${checkers[@]}" --apply
	local made=("$work/$1/releases"/*)
	[ "${#made[@]}" = 1 ] && [ -f "${made[0]}/rulebook.json" ] || fail "$1: expected a single release folder"
	version=${made[0]##*/}
	gragas release tag "../releases/$version" --apply
	git clone -q --bare "$book" "$work/$1/tagged"
}

# installed <with|without>: a new project that installs that release by its tag, its ESLint config taking the plugin
# from the installed package, with one config file that is good and one that sets a rule to warn.
installed() {
	local app=$work/$1/app
	mkdir -p "$app/src"
	echo '{"name":"try","private":true,"type":"module"}' >"$app/package.json"
	cat >"$app/eslint.config.js" <<-EOF
		import { plugin } from "$name/$plugin";

		export default [{ files: ["src/**/*.js"], plugins: { rulebook: plugin }, rules: { "rulebook/no-warn-severity": "error" } }];
	EOF
	echo 'export default [{ rules: { "no-console": "error" } }];' >"$app/src/good.js"
	echo 'export default [{ rules: { "no-console": "warn" } }];' >"$app/src/bad.js"
	(cd "$app" && "$pnpm" add --save-dev --ignore-scripts "$name@git+file://$work/$1/tagged#v$version" "eslint@$(jq -r .devDependencies.eslint "$root/.github/ci/pairs-tools/package.json")")
}

echo "--- the checker left out of the release"
released without
installed without
if said=$(cd "$work/without/app" && node_modules/.bin/eslint src/bad.js 2>&1); then
	fail "ESLint passed with no plugin in the release"
fi
echo "$said"
grep -q -F "Cannot find module" <<<"$said" && grep -q -F "$name/$plugin" <<<"$said" ||
	fail "red without the checker, and not because the plugin is missing"
echo "red as expected: the installed package holds no plugin"

echo "--- the checker in the release"
released with
installed with
[ -f "$work/with/app/node_modules/$name/$plugin" ] || fail "the installed package holds no $plugin"
(cd "$work/with/app" && node_modules/.bin/eslint src/good.js) || fail "the good config is not clean"
if said=$(cd "$work/with/app" && node_modules/.bin/eslint src/bad.js 2>&1); then
	fail "the config that sets a rule to warn passed"
fi
echo "$said"
grep -q -F "rulebook/no-warn-severity" <<<"$said" || fail "the bad config is red, and not by rulebook/no-warn-severity"
echo "ESLint loaded rulebook/no-warn-severity from the installed release $version"
