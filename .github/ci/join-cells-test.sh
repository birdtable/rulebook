#!/usr/bin/env bash
# Tries join-cells.sh on a made-up book and made-up grids. release-checks-test.sh runs this.
# Run from the repository's root. It runs no tool and approves nothing.
set -euo pipefail
root=$PWD
work=$(mktemp -d "${TMPDIR:-/tmp}/join-test.XXXXXX")
mkdir -p "$work/book/.github/ci" "$work/book/plugins" "$work/book/rulebook/a/b/rules"
cp .github/ci/prove.sh .github/ci/join-cells.sh "$work/book/.github/ci/"
cd "$work/book"
echo '{"plugins":[{"name":"eslint"}]}' >plugins/lock.json
printf '{"id":"x.y.%s","status":"%s","bindings":[{"tool":"eslint","pair":1}]}\n' 1 active 2 trial 3 proposed >rulebook/a/b/rules/c.jsonl
git init -q .
git add -A
git -c user.name=tester -c user.email=tester@example.org commit -q -m book

# cell <rule> <result>
cell() { printf '{"binding":"%s#0","tool":"eslint","tool_version":"1","result":"%s"}' "$@"; }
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
if [ "$(jq -c '[.cells[].binding]' "$work/out/grid.json")" != '["x.y.1#0","x.y.2#0"]' ]; then
	echo "::error::join-cells-test: the joined grid holds $(jq -c '[.cells[].binding]' "$work/out/grid.json")"
	exit 1
fi
echo "join-cells-test: ok: a proposed rule's cell is not taken"
judge 1 "an asked rule with no cell" "$(cell x.y.1 pass)" ""
judge 1 "an asked rule whose cell fails" "$(cell x.y.1 pass)" "$(cell x.y.2 fail)"
judge 1 "two grids that disagree on a cell" "$(cell x.y.1 pass),$(cell x.y.2 pass)" "$(cell x.y.1 fail)"
if ! grep -q -F "::error::grids disagree on: x.y.1#0" "$work/said"; then
	echo "::error::join-cells-test: the disagreeing cell was not named"
	exit 1
fi
echo "join-cells-test: ok: the disagreeing cell is named"
cd "$root"
