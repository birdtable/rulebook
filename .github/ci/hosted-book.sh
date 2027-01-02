#!/usr/bin/env bash
# The book's changes that only the gragas tools.yaml pins can write, on a hosted runner (hosted-book.yml).
# It appends the decision rows, runs each command once, and prints what changed as one patch, which is read
# and then committed by hand. It pushes nothing. A command that is refused is named and the rest still run;
# with one refused the job is red and no patch is printed.
# usage: bash .github/ci/hosted-book.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail

[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }

cat >> rulebook/decisions.jsonl <<'ROWS'
{"cited_bindings":[],"cited_rules":["postgres.migrations.2"],"cited_sources":["own-book-rows-third"],"decided_on":"2027-01-01","decision_id":"decide-trial-postgres-migrations-2","position":null,"rejected":[],"text":"Code that the rulebook is to be used on is already held to this by a check that fails, so the rule may not ask less. Six shipped rules of the SQL linter hold it. They cannot read a plan, so a step that has one takes an exemption that names it. On trial the check counts; a release holds it on trial before it can be active.","title":"postgres.migrations.2 enters trial","who":"hand edit"}
{"cited_bindings":[],"cited_rules":["service.authz.10"],"cited_sources":["own-book-rows-third"],"decided_on":"2027-01-01","decision_id":"decide-trial-service-authz-10","position":null,"rejected":[],"text":"Two ast-grep rules hold it, each with a bad and a good example, so it enters trial.","title":"service.authz.10 enters trial","who":"hand edit"}
ROWS

refused=()
run() {
	echo "--- $*"
	"$@" || refused+=("$*")
}

run gragas rule promote postgres.migrations.2 --decision decide-trial-postgres-migrations-2 --apply
run gragas rule promote service.authz.10 --decision decide-trial-service-authz-10 --apply
run sh .github/ci/hosted/commands-service-contract-26.sh
run sh .github/ci/hosted/commands-lambda-runtime-2.sh

if [ "${#refused[@]}" -gt 0 ]; then
	echo '== refused'
	printf '%s\n' "${refused[@]}"
	exit 1
fi

git add -A
git diff --cached --stat
git diff --cached --binary >"$RUNNER_TEMP/book.patch"
echo "== patch of $(git rev-parse HEAD), sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'
