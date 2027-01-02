#!/usr/bin/env bash
# Runs one command file, .github/ci/hosted/<set>.sh, over the book with the pinned gragas, proves the pairs it adds, and
# judges a made-up project with the mark of its rules and without it (hosted-documents-sample.sh). By a push of one
# trial branch alone, never landed; it pushes nothing.
#
# No part stops the next one. A part that needs one that failed is named as not run. Every fault is printed again at
# the end, which is then red, and the book's change is printed as a patch only where there is none.
#
# usage, from the repository's root after .github/ci/prepare.sh: bash .github/ci/hosted-documents.sh readme|contract
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-documents.sh
. .github/ci/pins.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

set=${1:?say readme or contract}
file=.github/ci/hosted/$set.sh
# sum: the command file as it was read. rows: where its rules stand. wanted: how many pairs it brings.
case $set in
readme)
	sum=28c345d38c697b2404cc00af48368612fb56d773930bf1046099ca75ba728165
	new=(ts.packages.2) rows=rulebook/lang/ts/rules/packages.jsonl wanted=2
	;;
contract)
	sum=3509b1a5c1804b62312205f2ef598de5ae88f1bb718a4bda982b2872305e29ff
	new=(service.contract.27 service.contract.28) rows=rulebook/program/service/rules/contract.jsonl wanted=3
	;;
*)
	echo "::error::no set is called $set"
	exit 1
	;;
esac
patch=${RUNNER_TEMP:?}/book.patch

# In place of prove.sh's own two: the rules the command file adds, where they are in force.
provable() {
	bound "$1" '.status == "active" or .status == "trial"' | cut -d' ' -f1 |
		{ grep -x -F -f <(printf '%s\n' "${new[@]}") || true; } | LC_ALL=C sort -u
}
deal() { provable "$1"; }

passed=" " faults=() skipped=()
# part <name> <function> [<part it needs>]...: runs the function in a shell of its own and notes how it ended.
part() {
	local name=$1 run=$2 need code line
	shift 2
	echo "=== $name"
	for need; do
		case $passed in
		*" $need "*) ;;
		*)
			echo "not run: it needs $need"
			skipped+=("$name, which needs $need")
			return 0
			;;
		esac
	done
	set +e
	(
		set -e
		"$run"
	) 2>&1 | tee "$RUNNER_TEMP/part.log"
	code=${PIPESTATUS[0]}
	set -e
	echo "=== $name ended $code, wanted 0"
	if [ "$code" = 0 ]; then
		passed="$passed$name "
		return 0
	fi
	faults+=("$name: ended $code, wanted 0")
	# What the part itself called wrong, for the list at the end.
	while IFS= read -r line; do
		faults+=("$name: ${line#*::}")
	done < <(sed -n -E 's/^::error[^:]*(::.*)$/\1/p; s/^(NOT PROVEN: .*)$/::\1/p' "$RUNNER_TEMP/part.log")
}

# clean: the book as it is committed, with nothing an earlier part left.
clean() {
	git checkout -q -- .
	git clean -fdqx
}

add() {
	echo "$sum  $file" | sha256sum --check
	bash "$file" add
	gragas validate
}

# The book with the change, committed on this runner alone: a proof and a release are of a tree as committed.
book() {
	git add -u
	git add -- rulebook
	git diff --cached --stat
	local left
	left=$(git status --porcelain | grep -v '^[AMDR]  ' || true)
	[ -z "$left" ] || { echo "::error::the command file left more than the book's change: $left"; return 1; }
	git diff --cached --binary >"$patch"
	[ -s "$patch" ] || { echo "::error::the command file changed nothing"; return 1; }
	git commit -q -m 'the book after the command file, on this runner alone'
}

# gragas writes a tool's config for active and trial rules alone, so the new rules enter trial here, for the proof.
# The patch is the book before this. A rule that the file did not reach is tried by itself, so both answers are seen.
promote() {
	clean
	local id code=0
	bash "$file" promote || code=$?
	if [ "$code" != 0 ]; then
		for id in "${new[@]}"; do
			grep -h -F "\"id\":\"$id\"" "$rows" | grep -q -F '"status":"proposed"' || continue
			echo "--- $id by itself"
			gragas rule promote "$id" --decision "decide-trial-${id//./-}" --apply || true
		done
	fi
	git add -u
	git add -- rulebook
	git commit -q --allow-empty -m 'the new rules on trial, on this runner alone'
	return "$code"
}

# Every pair of the new rules, and as many as the command file brings.
pairs() {
	clean
	local work is ended code=0
	local -a rules
	work=$(mktemp -d "$RUNNER_TEMP/prove.XXXXXX")
	release_tool "$work" conftest 'https://github.com/open-policy-agent/conftest/releases/download/v{v}/conftest_{v}_Linux_x86_64.tar.gz'
	mapfile -t rules < <(provable conftest)
	is=$(cases conftest "${rules[@]}")
	echo "conftest: pairs of rules in force: $is, wanted $wanted (${rules[*]})"
	[ "$is" = "$wanted" ] || { echo "::error::conftest: $is pairs can be proven, wanted $wanted"; code=1; }
	# In a shell of its own, so that set -e holds inside it.
	set +e
	(
		set -e
		prove_tool conftest
	)
	ended=$?
	set -e
	[ "$ended" = 0 ] || code=1
	return "$code"
}

sample() {
	clean
	bash .github/ci/hosted-documents-sample.sh "$set"
}

# gragas starts no program from a folder that others can write, as a runner's own may be: node stands in one that only
# this account can, first on PATH.
tools=$(mktemp -d "$RUNNER_TEMP/tools.XXXXXX")
pinned_node "$tools"
mkdir "$tools/bin"
install -m 755 "$(node -p process.execPath)" "$tools/bin/node"
export PATH="$tools/bin:$PATH"
echo "node $(node --version), $(command -v node)"
ls -ld "$tools" "$tools/bin" "$tools/bin/node"

part add add
part book book add
part promote promote book
part pairs pairs book
part sample sample promote

echo "=== the end"
echo "passed:$passed"
for each in ${skipped[@]+"${skipped[@]}"}; do echo "::error::not run: $each"; done
for each in ${faults[@]+"${faults[@]}"}; do echo "::error::$each"; done
[ "${#faults[@]}" = 0 ] && [ "${#skipped[@]}" = 0 ] || { echo "no patch: the run is red"; exit 1; }

echo "== patch on $(git rev-parse HEAD~2), before the promotion, sha256 $(sha256sum "$patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$patch" | base64 -w 100
echo '== end of patch'
