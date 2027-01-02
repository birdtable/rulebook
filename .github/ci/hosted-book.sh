#!/usr/bin/env bash
# The book's changes that only the gragas tools.yaml pins can write, on a hosted runner (hosted-book.yml).
# It proves the pairs of the rules that are to become active, runs each command once, and prints what changed as
# one patch, which is read and then committed by hand. It pushes nothing. A pair that is not proven ends it before
# anything is written. A command that is refused ends its group, the other groups still run, the job is red and no
# patch is printed. So it is when gragas validate has findings after the last write.
# usage: bash .github/ci/hosted-book.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail

[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }

echo '=== the pairs of the four rules that become active'
bash .github/ci/hosted-prove.sh
# The proof leaves its grid and its tools' packages in the checkout: the book is written on the tree as committed.
git checkout -q -- .
git clean -fdqx
[ -z "$(git status --porcelain)" ]

tests=.github/ci/hosted/commands-web-tests.sh
active='(web\.parts\.22|tests\.generated\.3|web\.speed\.4|docs\.glossary\.1) '

refused=()
run() {
	echo "--- $1"
	sh -e -x "$2" || refused+=("$1")
}

grep -E -- "$active" "$tests" >"${RUNNER_TEMP:?}/active.sh"
grep -v -E -- "$active" "$tests" >"$RUNNER_TEMP/trial.sh"
run 'four rules become active' "$RUNNER_TEMP/active.sh"
run 'two test rules enter trial' "$RUNNER_TEMP/trial.sh"
run 'two token rules enter trial' .github/ci/hosted/commands-web-style.sh
run 'four rules enter trial and one comes into force' .github/ci/hosted/commands-web-content.sh

cat >"$RUNNER_TEMP/sentences.sh" <<'SENTENCES'
gragas rule edit docs.markdown.1 --statement "Markdown structure, from headings, lists and code fences to links, images and tables, follows one shipped lint configuration." --apply
gragas rule edit go.errors.3 --statement "Panic only for a programmer error (a state the code's own invariants rule out, a value fixed at build time that fails to load, or a panic you raise again), never let a panic cross a package's API, and use no unchecked type assertion." --apply
SENTENCES
run 'two statements' "$RUNNER_TEMP/sentences.sh"

if [ "${#refused[@]}" -gt 0 ]; then
	echo '== refused'
	printf '%s\n' "${refused[@]}"
	exit 1
fi

# A command writes with findings in the book: no patch of such a book is printed.
echo '=== gragas validate'
gragas validate

git add -A
git diff --cached --stat
git diff --cached --binary >"$RUNNER_TEMP/book.patch"
echo "== patch of $(git rev-parse HEAD), sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'
