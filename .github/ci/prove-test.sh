#!/usr/bin/env bash
# Tries prove.sh's judgement with a stand-in for gragas that writes the grid each case gives it: a check made
# blind must turn its job red, and ci.yml's verdict must need those jobs. release-checks-test.sh runs this.
# Run from the repository's root. It runs no tool and approves nothing.
set -euo pipefail
root=$PWD
work=$(mktemp -d "${TMPDIR:-/tmp}/prove-test.XXXXXX")
mkdir -p "$work/bin" "$work/rulebook/a/b/rules" "$work/rulebook/proof"
printf '#!/bin/sh\n[ "$1" = prove ] || exit 0\ncp "$GRID" rulebook/proof/grid.json\n' >"$work/bin/gragas"
chmod +x "$work/bin/gragas"
mkdir -p "$work/.github/ci"
: >"$work/.github/ci/pairs-tools.sh"
cd "$work"
git init -q .
git -c user.name=tester -c user.email=tester@example.org commit -q --allow-empty -m first

# cell <rule> <tool> <result> [<reason>]
cell() { printf '{"binding":"%s#0","tool":"%s","tool_version":"1","result":"%s","reason":"%s"}' "$@"; }
# judge <0 or 1> <case> <tool> <cell>...
judge() {
	local want=$1 name=$2 tool=$3 got=0 cells
	shift 3
	cells=$(IFS=,; echo "$*")
	printf '{"cells":[%s]}\n' "$cells" >"$work/grid"
	printf '{"id":"x.y.1","status":"active","bindings":[{"tool":"%s","pair":1},{"tool":"%s"}]}\n' "$tool" "$tool" \
		>rulebook/a/b/rules/c.jsonl
	# A case named so has a second example.
	case $name in *"two examples"*)
		printf '{"id":"x.y.1","status":"active","bindings":[{"tool":"%s","pair":1},{"tool":"%s","pair":2}]}\n' "$tool" "$tool" \
			>rulebook/a/b/rules/c.jsonl ;;
	esac
	(PATH="$work/bin:$PATH" GRID="$work/grid" RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; set -e; prove_tool "$2"' _ "$root" "$tool") \
		>"$work/said" 2>&1 || got=1
	if [ "$got" != "$want" ]; then
		cat "$work/said"
		echo "::error::prove-test: case '$name' returned $got instead of $want"
		exit 1
	fi
	echo "prove-test: ok: $name"
}

for tool in golangci-lint tsc; do
	pass=$(cell x.y.1 "$tool" pass)
	none=$(cell x.y.1 "$tool" "not run" "no pair")
	judge 0 "$tool: every example passes, and a binding with no pair judges nothing" "$tool" "$pass" "$none"
	judge 1 "$tool: a blinded check, whose bad example passes" "$tool" "$(cell x.y.1 "$tool" fail)" "$none"
	judge 1 "$tool: an example that cannot be laid out" "$tool" "$(cell x.y.1 "$tool" "not run" "tool failed")"
	judge 1 "$tool: an example with no cell" "$tool" "$none"
	judge 1 "$tool: of two examples, one comes back as no pair" "$tool" "$pass" "$none"
done

# gragas runs a named rule's own examples alone, so ast-grep's run names every judged rule.
printf '#!/bin/sh\n[ "$1" = prove ] || exit 0\necho "$@" >"$RUNNER_TEMP/asked"\ncp "$GRID" rulebook/proof/grid.json\n' >"$work/bin/gragas"
printf '{"id":"x.y.%s","status":"active","bindings":[{"tool":"ast-grep","pair":1,"pair_path":"a.ts"}]}\n' 1 2 >rulebook/a/b/rules/c.jsonl
printf '{"cells":[%s,%s]}\n' "$(cell x.y.1 ast-grep pass)" "$(cell x.y.2 ast-grep pass)" >"$work/grid"
PATH="$work/bin:$PATH" GRID="$work/grid" RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; set -e; prove_tool ast-grep' _ "$root" >"$work/said" 2>&1 ||
	{ cat "$work/said"; echo "::error::prove-test: two placed ast-grep rules that pass came back red"; exit 1; }
if [ "$(cat "$work/asked")" != "prove x.y.1 x.y.2 --level isolated --apply" ]; then
	echo "::error::prove-test: ast-grep's run did not name every judged rule: $(cat "$work/asked")"
	exit 1
fi
echo "prove-test: ok: ast-grep's run names every judged rule"

# A folder example leaves prove only when pairs-tools.sh names it, and prove keeps every other one.
mkdir -p rulebook/pairs/x.y.1/1/bad
for named in 1 0; do
	printf '{"id":"x.y.1","status":"active","bindings":[{"tool":"golangci-lint","pair":1}]}\n' >rulebook/a/b/rules/c.jsonl
	if [ "$named" = 1 ]; then echo 'go_pair x.y.1 1 a.go depguard "x.y.1: "'; else echo 'go_pair x.y.2 1 a.go depguard "x"'; fi >.github/ci/pairs-tools.sh
	RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; elsewhere golangci-lint' _ "$root" >"$work/said"
	if [ "$(grep -c '"pair"' rulebook/a/b/rules/c.jsonl)" != "$((1 - named))" ]; then
		echo "::error::prove-test: a folder example named by pairs-tools.sh ($named) was not left as it should"
		exit 1
	fi
done
echo "prove-test: ok: a folder example leaves prove only when pairs-tools.sh names it"

# prove-record.sh proves the record- pairs alone: every other gragas binding leaves the run.
printf '{"id":"x.y.1","bindings":[{"tool":"gragas","entry":"record-dry-run","pair":1},{"tool":"gragas","entry":"computed","pair":2},{"tool":"gragas","pair":3},{"tool":"tsc","pair":4}]}\n' >rulebook/a/b/rules/c.jsonl
RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; only_records' _ "$root"
if [ "$(jq -c '[.bindings[].pair]' rulebook/a/b/rules/c.jsonl)" != '[1,null,null,4]' ]; then
	echo "::error::prove-test: only_records kept $(jq -c '[.bindings[].pair]' rulebook/a/b/rules/c.jsonl)"
	exit 1
fi
echo "prove-test: ok: only the record- pairs of gragas stay in prove"

cd "$root"
if ! grep -q -E '^        part: \[.*[[ ]golangci-lint[],]' .github/workflows/ci.yml; then
	echo "::error file=.github/workflows/ci.yml::pairs-tools does not run its golangci-lint part"
	exit 1
fi
if ! grep -q -F 'validate: timeout 12m .github/ci/pairs-tools.sh golangci-lint' .github/workflows/pairs.yml; then
	echo "::error file=.github/workflows/pairs.yml::the release head does not run the folder examples"
	exit 1
fi
for job in golangci golangci-whole rule-gate tsc pairs-tools record-pairs; do
	if ! sed -n '/^  verdict:/,$p' .github/workflows/ci.yml | grep -E '^    needs: ' | grep -q -E "[[ ]${job}[],]"; then
		echo "::error file=.github/workflows/ci.yml::verdict does not need $job"
		exit 1
	fi
	echo "prove-test: ok: verdict needs $job"
done
