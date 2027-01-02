#!/usr/bin/env bash
# The book's part: gragas validate on the committed rules, code.duplication.4 taken to trial, the knip pairs of
# three rules proven, one rule a run, and what the promote changed printed as one patch, by a green job alone.
# No part stops the next one: every fault is listed at the end. It pushes nothing.
# usage: bash .github/ci/numbers-book.sh, from the repository's root, after .github/ci/prepare.sh
set -uo pipefail

faults=()
fault() {
	echo "::error::$1"
	faults+=("$1")
}

echo '=== gragas validate, as committed'
gragas validate || fault 'gragas validate, as committed'

base=$(git rev-parse HEAD)
patch=${RUNNER_TEMP:?}/book.patch
rules=(code.deadcode.1 supply.install.8)
if bash .github/ci/numbers-promote.sh; then
	echo '=== gragas validate, with the promote'
	gragas validate || fault 'gragas validate, with the promote'
	# Committed on this runner alone, so that the proof reads a committed tree.
	git add -A && git diff --cached --stat && git diff --cached --binary >"$patch" &&
		git commit -q -m 'the patch, on this runner alone' || fault 'the promote was not committed'
	rules+=(code.duplication.4)
else
	fault 'the promote of code.duplication.4'
	fault 'not run: prove code.duplication.4, which needs the promote'
	git checkout -q -- .
fi

for rule in "${rules[@]}"; do
	echo "=== prove $rule, knip"
	bash .github/ci/numbers-prove.sh "$rule" || fault "prove $rule, knip"
done

if [ "${#faults[@]}" != 0 ]; then
	echo "== ${#faults[@]} faults, and a red job gives no patch:"
	printf '%s\n' "${faults[@]}"
	exit 1
fi
echo "== patch of $base, sha256 $(sha256sum "$patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$patch" | base64 -w 100
echo '== end of patch'
