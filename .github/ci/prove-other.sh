#!/usr/bin/env bash
# The example pairs of the tools no plugin runs: knip, jscpd, syncpack, stylelint, commitlint and publint from the lock
# file in other-tools/, squawk, lychee, goreleaser and changie from their releases, checked against the sha256 tools.yaml
# pins. Each side runs through the tool itself, held to the bound entry: the bad side must end non-zero or make
# the thing the rule asks for go missing, and the good side must not. The bindings and pairs are read from the
# rulebook, never listed here: those of active and trial must rules decide the job, and those of proposed must rules
# are run and reported without deciding it. A tool of an active must rule that no job runs is red, and one of a trial
# must rule is named. Run from the repository's root by ci.yml and pairs.yml, on the node tools.yaml pins. Nothing
# from the event reaches this script. publint judges a pack through the file gragas builds for a project, so gragas is
# built here too, and the pack is made here from the side's own files.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh

root=$PWD
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"
go_version=$(pin go)
export GOTOOLCHAIN="go$go_version" GOWORK=off

# Not $work/node, which holds the pinned Node where pinned_node had to fetch it.
mkdir "$work/npm"
cp .github/ci/other-tools/package.json .github/ci/other-tools/package-lock.json "$work/npm/"
npm ci --prefix "$work/npm" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
PATH=$work/npm/node_modules/.bin:$PATH
tools=$(jq -r 'select((.status | IN("active", "trial")) and .strength == "must") | .status as $status | .bindings[]?
	| select(.pair != null and .severity != "off" and .severity != "warn") | "\($status) \(.tool)"' rulebook/*/*/rules/*.jsonl | sort -u)
for tool in squawk lychee goreleaser changie; do
	case $tool in
	squawk) url='https://github.com/sbdchd/squawk/releases/download/v{v}/squawk-linux-x64' ;;
	lychee) url='https://github.com/lycheeverse/lychee/releases/download/lychee-v{v}/lychee-x86_64-unknown-linux-gnu.tar.gz' ;;
	goreleaser) url='https://github.com/goreleaser/goreleaser/releases/download/v{v}/goreleaser_Linux_x86_64.tar.gz' ;;
	changie) url='https://github.com/miniscruff/changie/releases/download/v{v}/changie_{v}_linux_amd64.tar.gz' ;;
	esac
	release_fetch "$work" "$tool" "$url"
	PATH=$(dirname "$fetched"):$PATH
done

# side <folder> <good or bad> <tool> <entry> <value> <pair_path>: lays the side in the folder and runs the tool
# there. Sets code and out.txt, and found, which is yes when the tool reports what the bound entry asks for.
side() {
	local folder=$1 which=$2 tool=$3 entry=$4 value=$5 path=$6 src
	mkdir -p "$folder/$(dirname "$path")"
	# A side is one file, or a folder that holds the files by their paths.
	if [ -d "$pair_folder/$which" ]; then
		cp -R "$pair_folder/$which/." "$folder/"
	else
		src=$(find "$pair_folder" -maxdepth 1 -name "$which.*")
		cp "$src" "$folder/$path"
	fi
	code=0 found=no
	cd "$folder"
	case $tool in
	knip)
		[ -f package.json ] || printf '{"name":"pair","version":"1.0.0","private":true}\n' >package.json
		[ -f src/index.ts ] || { mkdir -p src && echo 'export const size = 1;' >src/index.ts; }
		if jq -e '.dependencies or .devDependencies' package.json >/dev/null; then
			npm install --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ >/dev/null
		fi
		# knip reads dependencies only when `dependencies` is included, which reports the development ones too:
		# those are found by their own heading.
		local include=$entry heading=
		[ "$entry" != devDependencies ] || { include=dependencies heading='Unused devDependencies'; }
		knip --include "$include" --no-progress >out.txt 2>&1 || code=$?
		[ "$code" != 1 ] || ! grep -q -- "$heading" out.txt || found=yes
		;;
	jscpd)
		jscpd --threshold 0 --reporters console "$(dirname "$path")" >out.txt 2>&1 || code=$?
		! grep -q 'Clone found' out.txt || found=yes
		;;
	syncpack)
		syncpack lint >out.txt 2>&1 || code=$?
		[ "$code" = 0 ] || ! grep -q zod out.txt || found=yes
		;;
	stylelint)
		# A binding with no value turns the rule on. Stylelint reads null as off.
		jq -n --arg e "$entry" --argjson v "$value" '{rules: {($e): (if $v == null then true else $v end)}}' >config.json
		stylelint --config config.json "$path" >out.txt 2>&1 || code=$?
		! grep -q -- "$entry" out.txt || found=yes
		;;
	commitlint)
		jq -n --arg e "$entry" --argjson v "$value" '{rules: {($e): ([2] + $v)}}' >config.json
		commitlint --config "$folder/config.json" <"$path" >out.txt 2>&1 || code=$?
		! grep -q -- "$entry" out.txt || found=yes
		;;
	squawk)
		squawk "$path" >out.txt 2>&1 || code=$?
		! grep -q -- "$entry" out.txt || found=yes
		;;
	lychee)
		lychee --offline --include-fragments "$path" >out.txt 2>&1 || code=$?
		[ "$code" != 2 ] || found=yes
		;;
	goreleaser) goreleaser_side "$entry" ;;
	publint)
		# The side is tracked before the pack is made: the built file is red on a pack that git tracks.
		git init -q -b main .
		git add -A
		mkdir -p .gragas/pack .gragas/presets/publint
		cp "$root/presets/publint/run.mjs" .gragas/presets/publint/
		{ npm pack --ignore-scripts --pack-destination .gragas/pack &&
			ln -s "$work/npm/node_modules" node_modules &&
			node .gragas/presets/publint/run.mjs; } >out.txt 2>&1 || code=$?
		[ "$code" != 1 ] || ! grep -q -- "^publint: error $entry in " out.txt || found=yes
		;;
	changie)
		# A change note stands where the rule says notes wait. A release folds it in only if it reads that folder.
		mkdir -p .changes/unreleased
		printf 'body: the pair note\ntime: 2026-01-01T00:00:00Z\n' >.changes/unreleased/note.yaml
		changie batch 1.0.0 >out.txt 2>&1 || code=$?
		grep -qs 'the pair note' .changes/1.0.0.md || found=yes
		;;
	*)
		echo "no runner for $tool" >out.txt
		code=127
		;;
	esac
	cd "$root"
}

# goreleaser_side <entry>: a release of a module of its own, tagged, published nowhere. archives: found when an
# archive lacks LICENSE or NOTICE. changelog.disable: found when the release writes no change list.
goreleaser_side() {
	printf 'module example.test/pair\n\ngo %s\n' "$go_version" >go.mod
	printf 'package main\n\nfunc main() {}\n' >main.go
	echo licence >LICENSE
	echo notice >NOTICE
	# What this run itself writes here would leave the tree dirty, and goreleaser releases no dirty tree.
	printf 'dist/\nout.txt\nlist.txt\n' >.gitignore
	git init -q -b main .
	git remote add origin https://github.com/example/pair.git
	git -c user.name=pair -c user.email=pair@example.test add -A
	git -c user.name=pair -c user.email=pair@example.test commit -qm 'first'
	git tag v0.0.1
	echo 'a change' >>LICENSE
	git -c user.name=pair -c user.email=pair@example.test commit -qam 'a change for the list'
	git tag v0.0.2
	goreleaser release --clean --skip=publish,announce >out.txt 2>&1 || code=$?
	[ "$code" = 0 ] || return 0
	case $1 in
	archives)
		local archive
		for archive in dist/*.tar.gz; do
			tar -tzf "$archive" >list.txt
			grep -qx LICENSE list.txt && grep -qx NOTICE list.txt || found=yes
		done
		;;
	changelog.disable) grep -qs 'a change for the list' dist/CHANGELOG.md || found=yes ;;
	esac
}

list=$(jq -r 'select((.status | IN("active", "trial", "proposed")) and .strength == "must") | .status as $status | .id as $rule | .bindings[]?
	| select(.pair != null and .severity != "off" and .severity != "warn")
	| select(.tool | IN("knip", "jscpd", "syncpack", "stylelint", "commitlint", "squawk", "lychee", "goreleaser", "changie", "publint"))
	| "\($status) \($rule) \(.tool) \(.pair) \(.entry) \(.pair_path) \(.value | tojson)"' rulebook/*/*/rules/*.jsonl)

# This rulebook keeps no generated preset, so this thrown-away checkout is told to keep them. Only now, so that the
# list is read from the rulebook as committed.
if grep -q -E '^[a-z]+ [^ ]+ publint ' <<<"$list"; then
	bash .github/ci/prepare.sh now
	jq '.presets_in_tree = true' rulebook/rulebook.json >"$work/rulebook.json"
	cp "$work/rulebook.json" rulebook/rulebook.json
	PATH="${RUNNER_TEMP:?}/gragas:$PATH"
	gragas preset --apply
	[ -s presets/publint/run.mjs ] || { echo "::error::gragas built no presets/publint/run.mjs"; exit 1; }
fi

failed=0 ran=0 decided=0 reported=0
# On a descriptor of its own, so that no tool reads the rest of the list as its input.
while read -r status rule tool pair entry path value <&3; do
	ran=$((ran + 1))
	pair_folder=$root/rulebook/pairs/$rule/$pair
	head="$rule pair $pair $tool $entry:"
	if [ "$status" = proposed ]; then
		reported=$((reported + 1)) head="(proposed, not deciding) $head"
	else
		decided=$((decided + 1))
	fi
	for which in bad good; do
		folder=$work/sides/$rule/$pair/$which
		side "$folder" "$which" "$tool" "$entry" "$value" "$path"
		want=no
		[ "$which" = good ] || want=yes
		# A tool that reported nothing and ended badly did not run.
		if [ "$found" = "$want" ] && { [ "$which" = bad ] || [ "$code" = 0 ]; }; then
			echo "$head proven, $which side"
		else
			echo "NOT PROVEN: $head $which side ends $code, reported: $found"
			cat "$folder/out.txt"
			[ "$status" = proposed ] || failed=1
		fi
	done
done 3<<<"$list"

# Every tool bound to an active must rule is run by some job: a new one with no runner is red here. One bound to a
# trial rule alone is named and does not decide.
while read -r status tool; do
	case $tool in
	ast-grep | eslint | go | golangci-lint | tsc | review | gragas | actionlint | agnix | conftest | zizmor | rulebook-checks | dependency-cruiser | spectral | html-validate) ;;
	knip | jscpd | syncpack | stylelint | commitlint | squawk | lychee | goreleaser | changie | publint) ;;
	*)
		echo "NOT PROVEN: no job runs the pairs of $tool, bound to a must rule that is $status"
		[ "$status" = trial ] || failed=1
		;;
	esac
done <<<"$tools"
echo "pairs run: $ran ($decided of active and trial rules, which decide; $reported of proposed rules, which do not)"
listed=$(grep -c . <<<"$list") || true
[ "$ran" -gt 0 ] && [ "$ran" = "$listed" ] || { echo "::error::$ran of $listed pairs were read"; exit 1; }
exit "$failed"
