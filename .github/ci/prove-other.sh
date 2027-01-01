#!/usr/bin/env bash
# The example pairs of the tools no plugin runs: knip, jscpd, syncpack, stylelint and commitlint from the lock file
# in other-tools/, squawk, lychee, goreleaser and changie from their releases, checked against the sha256 tools.yaml
# pins, and the Go analyzers of checkers/go-analyzers, built from this commit. Each side runs through the tool itself, held to the bound entry: the bad side must end non-zero or make
# the thing the rule asks for go missing, and the good side must not. The bindings and pairs are read from the
# rulebook, never listed here: those of active must rules, and a tool of theirs that no job runs is red. Run from the repository's root by ci.yml and
# pairs.yml, on the node tools.yaml pins. Nothing from the event reaches this script.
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
tools=$(jq -r 'select(.status == "active" and .strength == "must") | .bindings[]?
	| select(.pair != null and .severity != "off" and .severity != "warn") | .tool' rulebook/*/*/rules/*.jsonl | sort -u)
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
	if [ -d "$pair_folder/$which" ]; then
		cp -R "$pair_folder/$which/." "$folder"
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
		jq -n --arg e "$entry" --argjson v "$value" '{rules: {($e): $v}}' >config.json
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
	changie)
		# A change note stands where the rule says notes wait. A release folds it in only if it reads that folder.
		mkdir -p .changes/unreleased
		printf 'body: the pair note\ntime: 2026-01-01T00:00:00Z\n' >.changes/unreleased/note.yaml
		changie batch 1.0.0 >out.txt 2>&1 || code=$?
		grep -qs 'the pair note' .changes/1.0.0.md || found=yes
		;;
	go)
		# The analyzers as this commit holds them, with each flag a binding fills given its place's example, as
		# gragas fills it from a project's place. A report names its rule.
		[ -x "$work/go-analyzers" ] ||
			(cd "$root/checkers/go-analyzers" && GOFLAGS=-mod=readonly go build -o "$work/go-analyzers" ./cmd/go-analyzers)
		cat "$root"/rulebook/*/*/rules/*.jsonl | jq -s --arg entry "$entry" --slurpfile places "$root/rulebook/places.jsonl" \
			'{on: [$entry], flags: ([.[].bindings[]? | select(.tool == "go" and .entry == $entry) | .fills // {} | to_entries[]
				| .value as $place | {key: "\($entry).\(.key | ltrimstr("/flags/"))",
					value: ($places[] | select(.place_id == $place) | .example | join(","))}] | from_entries)}' >go-analyzers.json
		"$work/go-analyzers" ./... >out.txt 2>&1 || code=$?
		local rule=${pair_folder%/*}
		! grep -qF "(${rule##*/})" out.txt || found=yes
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

list=$(jq -r 'select(.status == "active" and .strength == "must") | .id as $rule | .bindings[]?
	| select(.pair != null and .severity != "off" and .severity != "warn")
	| select(.tool | IN("knip", "jscpd", "syncpack", "stylelint", "commitlint", "squawk", "lychee", "goreleaser", "changie", "go"))
	| "\($rule) \(.tool) \(.pair) \(.entry) \(.pair_path) \(.value | tojson)"' rulebook/*/*/rules/*.jsonl)

failed=0 ran=0
# On a descriptor of its own, so that no tool reads the rest of the list as its input.
while read -r rule tool pair entry path value <&3; do
	ran=$((ran + 1))
	pair_folder=$root/rulebook/pairs/$rule/$pair
	head="$rule pair $pair $tool $entry:"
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
			failed=1
		fi
	done
done 3<<<"$list"

# Every bound tool is run by some job: a new one with no runner is red here.
for tool in $tools; do
	case $tool in
	ast-grep | eslint | golangci-lint | tsc | review | gragas | actionlint | agnix | zizmor | rulebook-checks | dependency-cruiser) ;;
	knip | jscpd | syncpack | stylelint | commitlint | squawk | lychee | goreleaser | changie | go) ;;
	*) echo "NOT PROVEN: no job runs the pairs of $tool"; failed=1 ;;
	esac
done
echo "pairs run: $ran"
listed=$(grep -c . <<<"$list") || true
[ "$ran" -gt 0 ] && [ "$ran" = "$listed" ] || { echo "::error::$ran of $listed pairs were read"; exit 1; }
exit "$failed"
