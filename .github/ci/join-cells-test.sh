#!/usr/bin/env bash
# Tries join-cells.sh on a made-up book and made-up grids. release-checks-test.sh runs this.
# Run from the repository's root. It runs no tool and approves nothing.
set -euo pipefail
root=$PWD
work=$(mktemp -d "${TMPDIR:-/tmp}/join-test.XXXXXX")
mkdir -p "$work/book/.github/ci" "$work/book/plugins" "$work/book/rulebook/a/b/rules"
cp .github/ci/prove.sh .github/ci/join-cells.sh .github/ci/release-checks.sh "$work/book/.github/ci/"
mkdir "$work/book/.github/ci/pairs-tools"
echo '{"devDependencies":{"eslint":"1"}}' >"$work/book/.github/ci/pairs-tools/package.json"
cd "$work/book"
echo '{"plugins":[{"name":"eslint","version":"1"},{"name":"goreleaser","version":"1"}]}' >plugins/lock.json
mkdir -p plugins/eslint/1 plugins/goreleaser/1
echo '{"name":"eslint","provides":["plan","findings"]}' >plugins/eslint/1/plugin.json
echo '{"name":"goreleaser","provides":["plan","entries"]}' >plugins/goreleaser/1/plugin.json
# silent <status> <severity>: the rule of the tool whose plugin gives no findings.
silent() {
	printf '{"id":"x.y.4","status":"%s","strength":"must","bindings":[{"tool":"goreleaser","pair":1,"severity":"%s"}]}\n' "$@" \
		>rulebook/a/b/rules/d.jsonl
}
silent active error
echo goreleaser >.github/ci/no-findings.txt
echo '{"checker_proof":"sandboxed"}' >rulebook/rulebook.json
: >rulebook/checkers.jsonl
printf '{"id":"x.y.%s","status":"%s","bindings":[{"tool":"eslint","pair":1}]}\n' 1 active 2 trial 3 proposed >rulebook/a/b/rules/c.jsonl
git init -q .
git add -A
git -c user.name=tester -c user.email=tester@example.org commit -q -m book

# cell <rule> <result> [<tool version> [<level reached>]]
cell() { printf '{"binding":"%s#0","tool":"eslint","tool_version":"%s","result":"%s","reached_level":"%s"}' "$1" "${3:-1}" "$2" "${4:-isolated}"; }
# judge <0 or 1> <case> <cells of grid one> <cells of grid two>
judge() {
	local want=$1 name=$2 got=0
	rm -rf "$work/parts" "$work/out"
	mkdir -p "$work/parts/one" "$work/parts/two" "$work/out"
	printf '{"cells":[%s]}\n' "$3" >"$work/parts/one/grid.json"
	printf '{"cells":[%s]}\n' "$4" >"$work/parts/two/grid.json"
	PROOF_PARTS="$work/parts" PROOF_SOURCE=HEAD PROOF_OUT="$work/out" bash .github/ci/join-cells.sh >"$work/said" 2>&1 || got=1
	if [ "$got" != "$want" ]; then
		cat "$work/said"
		echo "::error::join-cells-test: case '$name' returned $got instead of $want"
		exit 1
	fi
	echo "join-cells-test: ok: $name"
}

judge 0 "every asked rule has its passing cell" "$(cell x.y.1 pass),$(cell x.y.3 fail)" "$(cell x.y.2 pass)"
if [ "$(jq -c '[.grid.cells[].binding]' "$work/out/proofs.json")" != '["x.y.1#0","x.y.2#0"]' ]; then
	echo "::error::join-cells-test: the joined grid holds $(jq -c '[.grid.cells[].binding]' "$work/out/proofs.json")"
	exit 1
fi
echo "join-cells-test: ok: a proposed rule's cell is not taken"
if ! grep -q -x -F "no cell asked, its plugin gives no findings: x.y.4 under goreleaser" "$work/said"; then
	cat "$work/said"; echo "::error::join-cells-test: the rule of a plugin that gives no findings was not named"; exit 1
fi
echo "join-cells-test: ok: a plugin that gives no findings is asked no cell, and its rule is named"
if [ "$(jq -c .unasked "$work/out/proofs.json")" != '[{"tool":"goreleaser","rule":"x.y.4","pairs":1}]' ]; then
	echo "::error::join-cells-test: proofs.json lists $(jq -c .unasked "$work/out/proofs.json") as unasked"
	exit 1
fi
echo "join-cells-test: ok: the pair with no cell stands beside the grid"
full="$(cell x.y.1 pass),$(cell x.y.2 pass)"
: >.github/ci/no-findings.txt
judge 1 "a tool without findings that is not named" "$full" ""
printf 'eslint\ngoreleaser\n' >.github/ci/no-findings.txt
judge 1 "a named tool that gives findings" "$full" ""
echo goreleaser >.github/ci/no-findings.txt
silent active warn
judge 1 "a pair with no cell that no job runs, by its severity" "$full" ""
silent trial error
judge 1 "a pair with no cell that no job runs, of a trial rule" "$full" ""
silent active error
judge 1 "an asked rule with no cell" "$(cell x.y.1 pass)" ""
judge 1 "an asked rule whose cell fails" "$(cell x.y.1 pass)" "$(cell x.y.2 fail)"
judge 1 "two grids that disagree on a cell" "$(cell x.y.1 pass),$(cell x.y.2 pass)" "$(cell x.y.1 fail)"
if ! grep -q -F "::error::grids disagree on: x.y.1#0" "$work/said"; then
	echo "::error::join-cells-test: the disagreeing cell was not named"
	exit 1
fi
echo "join-cells-test: ok: the disagreeing cell is named"

both="$(cell x.y.1 pass)"
judge 1 "a cell of another tool version than the pin" "$both" "$(cell x.y.2 pass 2)"
judge 1 "a cell that did not reach its level" "$both" "$(cell x.y.2 pass 1 none)"

judge 0 "a sandboxed cell serves where isolated is asked" "$both" "$(cell x.y.2 pass 1 sandboxed)"

# Our own checkers load at isolated alone, so that is what their cells owe; another rulebook's owes the book's level.
printf '{"name":"mine"}\n{"name":"theirs","from":"other"}\n' >rulebook/checkers.jsonl
checked() {
	printf '{"id":"x.y.%s","status":"%s","bindings":[{"tool":"eslint","pair":1%s}]}\n' 1 active '' 2 trial ",\"checker\":\"$1\"" 3 proposed '' >rulebook/a/b/rules/c.jsonl
}
checked mine
judge 0 "an isolated cell of our own checker passes" "$both" "$(cell x.y.2 pass)"
checked theirs
judge 1 "an isolated cell of another rulebook's checker does not" "$both" "$(cell x.y.2 pass)"
checked mine

echo 'eslint x.y.2#0 1 https://example.org/run it cannot be run' >.github/ci/no-cell.txt
judge 1 "a list entry whose cell fails" "$both" "$(cell x.y.2 fail)"
judge 0 "a listed example needs no passing cell" "$both" "$(cell x.y.2 "not run")"
if [ "$(jq -c '[.grid.cells[].binding]' "$work/out/proofs.json")" != '["x.y.1#0"]' ]; then
	echo "::error::join-cells-test: the listed cell was carried"
	exit 1
fi
judge 1 "a list entry that is not needed" "$both" "$(cell x.y.2 pass)"
judge 1 "a list entry no grid holds a cell for" "$both" ""
rm .github/ci/no-cell.txt

# The release takes the file for its own source commit alone.
. .github/ci/release-checks.sh
judge 0 "the file for the release" "$both" "$(cell x.y.2 pass)"
sha=$(jq -r .source "$work/out/proofs.json")
if ! proofs_grid "$work/out/proofs.json" "$sha" "$work/carried" >"$work/said" 2>&1; then
	cat "$work/said"; echo "::error::join-cells-test: the release refused its own proofs"; exit 1
fi
if proofs_grid "$work/out/proofs.json" other "$work/carried" >"$work/said" 2>&1; then
	echo "::error::join-cells-test: proofs of another source commit were taken"; exit 1
fi
if proofs_grid "$work/none" "$sha" "$work/carried" >"$work/said" 2>&1; then
	echo "::error::join-cells-test: a release without proofs was taken"; exit 1
fi
echo "join-cells-test: ok: the release takes the proofs of its own source alone"
printf '{"cells":[%s]}\n' "$both" >"$work/short"
if ! proofs_carried "$work/carried" "$work/carried" >"$work/said" 2>&1 || proofs_carried "$work/short" "$work/carried" >"$work/said" 2>&1; then
	echo "::error::join-cells-test: a release that lacks a cell it was handed was not told from one that holds all"; exit 1
fi
echo "join-cells-test: ok: a release that drops a cell is red"

# Each job's grid proposes the tested set of its own tools alone.
# of_tool <folder> <tool> <minimum engine> <cell>
of_tool() {
	mkdir -p "$work/parts/$1"
	printf '{"cells":[%s],"tested_set":{"minimum_engine":"%s","tools":[{"tool":"%s","version":"1"}]}}\n' "$4" "$3" "$2" >"$work/parts/$1/grid.json"
}
# joined_sets <engine of the second grid>
joined_sets() {
	rm -rf "$work/parts" "$work/out" && mkdir -p "$work/out"
	of_tool one eslint 0.0.0 "$(cell x.y.1 pass)"
	of_tool two other "$1" "$(cell x.y.2 pass)"
	PROOF_PARTS="$work/parts" PROOF_SOURCE=HEAD PROOF_OUT="$work/out" bash .github/ci/join-cells.sh >"$work/said" 2>&1
}
if ! joined_sets 0.0.0 || [ "$(jq -c '[.grid.tested_set.tools[].tool]' "$work/out/proofs.json")" != '["eslint","other"]' ]; then
	cat "$work/said"; echo "::error::join-cells-test: grids of two tools were not joined with both in the tested set"; exit 1
fi
echo "join-cells-test: ok: grids of two tools join, and the tested set names both"
if joined_sets 9.0.0; then
	echo "::error::join-cells-test: grids of two minimum engines were joined"; exit 1
fi
echo "join-cells-test: ok: grids of two minimum engines are red"
if ! ages_compared "nothing to say" || ages_compared "- the age of eslint's proofs was not compared: no eslint" 2>"$work/said"; then
	echo "::error::join-cells-test: a plan that did not compare an age was not told from one that did"; exit 1
fi
echo "join-cells-test: ok: a plan that did not compare an age is red"
cd "$root"
