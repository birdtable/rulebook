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

# A rule netblock.txt names is proven apart, with the sandbox set for that run alone.
printf '#!/bin/sh\n[ "$1" = prove ] || exit 0\necho "$2 $(jq -r ".sandbox // \\"unset\\"" "$HOME/.config/gragas/settings.json")" >>"$RUNNER_TEMP/asked"\ncp "$GRID.$2" rulebook/proof/grid.json\n' >"$work/bin/gragas"
mkdir -p "$work/home/.config/gragas"
echo '{"version":1}' >"$work/home/.config/gragas/settings.json"
printf '{"id":"x.y.%s","status":"active","bindings":[{"tool":"eslint","pair":1}]}\n' 1 2 >rulebook/a/b/rules/c.jsonl
echo 'eslint x.y.2' >.github/ci/netblock.txt
printf '{"cells":[%s]}\n' "$(cell x.y.1 eslint pass)" >"$work/grid.x.y.1"
printf '{"cells":[%s]}\n' "$(cell x.y.2 eslint pass)" >"$work/grid.x.y.2"
rm -rf dist "$work/asked"
HOME="$work/home" PATH="$work/bin:$PATH" GRID="$work/grid" RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; set -e; prove_tool eslint' _ "$root" >"$work/said" 2>&1 ||
	{ cat "$work/said"; echo "::error::prove-test: a rule proven with the sandbox set came back red"; exit 1; }
if [ "$(tr '\n' ' ' <"$work/asked")" != "x.y.1 unset x.y.2 netblock " ] ||
	[ "$(jq -r .sandbox "$work/home/.config/gragas/settings.json")" != none ] ||
	[ "$(jq '.cells | length' dist/grid/grid.json)" != 2 ]; then
	cat "$work/said"; echo "::error::prove-test: the sandbox was not set for the named rule alone: $(cat "$work/asked")"
	exit 1
fi
echo "prove-test: ok: a rule netblock.txt names is proven apart, with the sandbox set, and its cells join the rest"
# A run behind the block that writes no grid is red, and the cells proven before it are still handed on.
rm -rf dist "$work/asked" "$work/grid.x.y.2"
printf '#!/bin/sh\n[ "$1" = prove ] || exit 0\n[ -f "$GRID.$2" ] || exit 1\ncp "$GRID.$2" rulebook/proof/grid.json\n' >"$work/bin/gragas"
blocked() {
	HOME="$work/home" PATH="$work/bin:$PATH" GRID="$work/grid" RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; set -e; prove_tool eslint' _ "$root" >"$work/said" 2>&1
}
if blocked || [ "$(jq '.cells | length' dist/grid/grid.json)" != 1 ]; then
	cat "$work/said"; echo "::error::prove-test: a blocked run with no grid lost the other cells, or was green"; exit 1
fi
echo "prove-test: ok: a blocked run with no grid is red, and the other cells are handed on"
# An example no-cell.txt lists owes no pass while it is not run, and does once it fails.
printf '{"cells":[%s]}\n' "$(cell x.y.2 eslint 'not run')" >"$work/grid.x.y.2"
echo 'eslint x.y.2#0 1 https://example.org/run it cannot be run' >.github/ci/no-cell.txt
rm -rf dist
blocked || { cat "$work/said"; echo "::error::prove-test: a listed example that is not run came back red"; exit 1; }
printf '{"cells":[%s]}\n' "$(cell x.y.2 eslint fail)" >"$work/grid.x.y.2"
rm -rf dist
if blocked; then cat "$work/said"; echo "::error::prove-test: a listed example that fails came back green"; exit 1; fi
echo "prove-test: ok: a listed example is excused while it is not run, and not once it fails"
rm .github/ci/no-cell.txt
echo 'eslint x.y.9' >.github/ci/netblock.txt
if blocked; then cat "$work/said"; echo "::error::prove-test: netblock.txt naming no rule came back green"; exit 1; fi
echo "prove-test: ok: netblock.txt naming no rule is red"
rm .github/ci/netblock.txt
printf '#!/bin/sh\n[ "$1" = prove ] || exit 0\ncp "$GRID" rulebook/proof/grid.json\n' >"$work/bin/gragas"

# spectral is asked for the level sandboxed with the network blocked, and the next tool for neither.
printf '#!/bin/sh\n[ "$1" = prove ] || exit 0\necho "$* $(jq -r .sandbox "$HOME/.config/gragas/settings.json")" >>"$RUNNER_TEMP/asked"\ncp "$GRID" rulebook/proof/grid.json\n' >"$work/bin/gragas"
printf '{"id":"x.y.1","status":"active","bindings":[{"tool":"spectral","pair":1},{"tool":"eslint","pair":1}]}\n' >rulebook/a/b/rules/c.jsonl
printf '{"cells":[%s,%s]}\n' "$(cell x.y.1 spectral pass)" "$(cell x.y.1 eslint pass)" >"$work/grid"
echo '{"version":1,"sandbox":"none"}' >"$work/home/.config/gragas/settings.json"
rm -rf dist "$work/asked"
HOME="$work/home" PATH="$work/bin:$PATH" GRID="$work/grid" RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; set -e; prove_tool spectral; prove_tool eslint' _ "$root" >"$work/said" 2>&1 ||
	{ cat "$work/said"; echo "::error::prove-test: spectral and the tool after it came back red"; exit 1; }
if [ "$(tr '\n' ';' <"$work/asked")" != "prove x.y.1 --level sandboxed --apply --json netblock;prove x.y.1 --level isolated --apply --json none;" ]; then
	echo "::error::prove-test: spectral's level and sandbox are not its own alone: $(cat "$work/asked")"
	exit 1
fi
echo "prove-test: ok: spectral alone is asked for sandboxed, with the network blocked"
printf '#!/bin/sh\n[ "$1" = prove ] || exit 0\ncp "$GRID" rulebook/proof/grid.json\n' >"$work/bin/gragas"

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

# A shard names its rules to prove and writes no rule file: the proof is of the tree as committed.
printf '{"id":"x.y.%s","status":"active","bindings":[{"tool":"eslint","pair":1}]}\n' 1 2 >rulebook/a/b/rules/c.jsonl
cp rulebook/a/b/rules/c.jsonl "$work/committed"
printf '{"cells":[%s]}\n' "$(cell x.y.2 eslint pass)" >"$work/grid"
PATH="$work/bin:$PATH" GRID="$work/grid" RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; set -e; prove_tool eslint 2 2' _ "$root" >"$work/said" 2>&1 ||
	{ cat "$work/said"; echo "::error::prove-test: a shard whose rule passes came back red"; exit 1; }
if [ "$(cat "$work/asked")" != "prove x.y.2 --level isolated --apply --json" ]; then
	echo "::error::prove-test: a shard did not name its own rules alone: $(cat "$work/asked")"
	exit 1
fi
if ! cmp -s rulebook/a/b/rules/c.jsonl "$work/committed"; then
	echo "::error::prove-test: a shard wrote a rule file"
	exit 1
fi
echo "prove-test: ok: a shard names its rules and writes no rule file"

# whole_list reads the shards of the job it is asked about, not of any job.
printf 'jobs:\n  one:\n    strategy:\n        shard: [1, 2]\n  two:\n    strategy:\n        shard: [1, 2, 3]\n' >"$work/flow.yml"
whole() { RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; whole_list eslint 2 success "$2" "$3"' _ "$root" "$work/flow.yml" "$1" >"$work/said" 2>&1; }
whole one || { cat "$work/said"; echo "::error::prove-test: a job's own shards came back red"; exit 1; }
if whole two; then
	echo "::error::prove-test: another job's shards passed for this job's"
	exit 1
fi
echo "prove-test: ok: the whole list is held to its own job's shards"

# ESLint's rules are dealt by their number of examples: every rule in one shard, and one with more than all the
# others together stands alone.
printf '{"id":"x.y.%s","status":"active","bindings":[{"tool":"eslint","pair":1}]}\n' 1 2 4 5 >rulebook/a/b/rules/c.jsonl
printf '{"id":"x.y.3","status":"trial","bindings":[%s]}\n' "$(printf '{"tool":"eslint","pair":%s},' 1 2 3 4)"'{"tool":"eslint","pair":5}' >>rulebook/a/b/rules/c.jsonl
dealt() { bash -c '. "$1/.github/ci/prove.sh"; deal eslint "$2" 2' _ "$root" "$1" | tr '\n' ' '; }
if [ "$(dealt 1)/$(dealt 2)" != "x.y.3 /x.y.1 x.y.2 x.y.4 x.y.5 " ]; then
	echo "::error::prove-test: ESLint's rules were dealt as $(dealt 1)/$(dealt 2)"
	exit 1
fi
echo "prove-test: ok: ESLint's rules are dealt by their examples, each to one shard"

# prove-record.sh proves the record- pairs alone: every other gragas binding leaves the run.
printf '{"id":"x.y.1","bindings":[{"tool":"gragas","entry":"record-dry-run","pair":1},{"tool":"gragas","entry":"computed","pair":2},{"tool":"gragas","pair":3},{"tool":"tsc","pair":4}]}\n' >rulebook/a/b/rules/c.jsonl
RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; only_records' _ "$root"
if [ "$(jq -c '[.bindings[].pair]' rulebook/a/b/rules/c.jsonl)" != '[1,null,null,4]' ]; then
	echo "::error::prove-test: only_records kept $(jq -c '[.bindings[].pair]' rulebook/a/b/rules/c.jsonl)"
	exit 1
fi
echo "prove-test: ok: only the record- pairs of gragas stay in prove"

# What a job hands out holds the cells of every grid its tools wrote.
keep() { RUNNER_TEMP="$work" bash -c '. "$1/.github/ci/prove.sh"; keep_grid "$2"' _ "$root" "$1" >"$work/said" 2>&1; }
rm -rf dist
printf '{"pin":"a","cells":[%s]}\n' "$(cell x.y.1 zizmor pass)" >"$work/one"
printf '{"pin":"a","cells":[%s]}\n' "$(cell x.y.1 agnix pass)" >"$work/two"
printf '{"pin":"b","cells":[]}\n' >"$work/other"
if ! keep "$work/one" || ! keep "$work/two" || [ "$(jq -r '[.cells[].tool] | join(" ")' dist/grid/grid.json)" != "zizmor agnix" ]; then
	echo "::error::prove-test: the job's grid does not hold the cells of both its tools"
	exit 1
fi
if keep "$work/other"; then
	echo "::error::prove-test: a grid of another pin was joined to the job's grid"
	exit 1
fi
echo "prove-test: ok: a job's grid holds every tool's cells, and no grid of another tree"

# drift <0 or 1> <case> <awk program over ci.yml>
drift() {
	local want=$1 name=$2 got=0
	mkdir -p "$work/drift/.github/workflows"
	cp "$root/.github/workflows/proofs.yml" "$root/.github/workflows/release.yml" "$root/.github/workflows/release-dry.yml" \
		"$work/drift/.github/workflows/"
	[ -z "${4:-}" ] || { grep -v -F -- "$4" "$root/.github/workflows/release.yml" >"$work/drift/.github/workflows/release.yml"; }
	awk "$3" "$root/.github/workflows/ci.yml" >"$work/drift/.github/workflows/ci.yml"
	cp -R "$root/tools.yaml" "$root/plugins" "$root/rulebook" "$work/drift/"
	local lock
	for lock in pairs-tools other-tools prove-cruiser prove-tools; do
		mkdir -p "$work/drift/.github/ci/$lock"
		cp "$root/.github/ci/$lock/package.json" "$work/drift/.github/ci/$lock/"
	done
	if [ -n "${5:-}" ]; then
		jq "$5" "$root/.github/ci/other-tools/package.json" >"$work/drift/.github/ci/other-tools/package.json"
	fi
	(cd "$work/drift" && bash "$root/.github/ci/proofs-drift.sh") >"$work/said" 2>&1 || got=1
	if [ "$got" != "$want" ]; then
		cat "$work/said"
		echo "::error::prove-test: drift case '$name' returned $got instead of $want"
		exit 1
	fi
	echo "prove-test: ok: $name"
}
drift 0 "proofs.yml is ci.yml's proving jobs" '{ print }'
drift 1 "a proving command changed in ci.yml alone" '{ sub(/prove-record.sh$/, "prove-record.sh x"); print }'
drift 1 "a proving job of ci.yml that proofs.yml lacks" '{ print } /^jobs:$/ { print "  more:\n    with:\n      validate-artifact: dist/grid" }'
drift 1 "a shard the release does not name" '{ print }' 'eslint (3) / validate'
drift 1 "a release that does not name the job of rulebook-checks' pairs" '{ print }' 'rulebook-checks-pairs / validate'
drift 1 "a release that does not name the job of the other pairs" '{ print }' 'other-pairs / validate'
drift 1 "a package locked at another version than its plugin pins" '{ print }' '' '.dependencies.knip = "0.0.0"'

cd "$root"
# lay_checkers builds in a clone and copies dist/ alone, for the checkers a binding names and no others. In a
# repository of their own, since it commits there.
(
	mkdir -p "$work/laybook/.github/ci" "$work/laybook/rulebook/a/b/rules" "$work/laybook/checkers/own" "$work/laybook/checkers/idle"
	cd "$work/laybook" || exit 1
	git init -q .
	printf '{"name":"own"}\n{"name":"idle"}\n' >rulebook/checkers.jsonl
	cat >.github/ci/checkers-build.sh <<'STUB'
mkdir -p "$1/own/dist" "$1/idle/dist"
echo built >"$1/own/dist/index.js"
echo built >"$1/idle/dist/index.js"
STUB
	git add .github/ci/checkers-build.sh
	git -c user.name=tester -c user.email=tester@example.org commit -q -m stub
	# lay <binding's checker>
	lay() {
		printf '{"id":"x.y.1","status":"active","bindings":[{"tool":"eslint","pair":1,"checker":"%s"}]}\n' "$1" >rulebook/a/b/rules/c.jsonl
		rm -rf "$work/lay"
		mkdir "$work/lay"
		bash -c '. "$1/.github/ci/release-checks.sh"; . "$1/.github/ci/prove.sh"; set -e; lay_checkers "$2"' _ "$root" "$work/lay" >"$work/said" 2>&1 ||
			{ cat "$work/said"; echo "::error::prove-test: lay_checkers failed"; exit 1; }
	}
	lay other
	[ ! -e checkers/own/dist ] && [ ! -e node_modules/gragas-rules ] && [ ! -e "$work/lay/checkers-src" ] ||
		{ echo "::error::prove-test: a checker was laid out that no binding names"; exit 1; }
	echo "prove-test: ok: no checker of our own, nothing is built"
	lay own
	[ -f checkers/own/dist/index.js ] && [ ! -e checkers/idle/dist ] && [ -f node_modules/gragas-rules/checkers/own/dist/index.js ] ||
		{ echo "::error::prove-test: the named checker is not laid out, or another one is"; exit 1; }
	echo "prove-test: ok: the named checker is built apart and reached through gragas-rules"
)
if ! grep -q -E '^        part: \[.*[[ ]golangci-lint[],]' .github/workflows/ci.yml; then
	echo "::error file=.github/workflows/ci.yml::pairs-tools does not run its golangci-lint part"
	exit 1
fi
if ! grep -q -F 'validate: timeout 12m .github/ci/pairs-tools.sh golangci-lint' .github/workflows/pairs.yml; then
	echo "::error file=.github/workflows/pairs.yml::the release head does not run the folder examples"
	exit 1
fi
for job in golangci golangci-whole eslint eslint-whole rule-gate tsc pairs-tools record-pairs cruiser others proofs-drift other-pairs rulebook-checks-pairs; do
	if ! sed -n '/^  verdict:/,$p' .github/workflows/ci.yml | grep -E '^    needs: ' | grep -q -E "[[ ]${job}[],]"; then
		echo "::error file=.github/workflows/ci.yml::verdict does not need $job"
		exit 1
	fi
	echo "prove-test: ok: verdict needs $job"
done
