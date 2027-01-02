#!/usr/bin/env bash
# Writes one rule with the pinned gragas, takes it to trial, validates the book and proves the rule's pair. No
# step stops the next: every fault is printed at the end, and the book's change is printed as a patch of a green
# run alone. By a push of one trial branch alone, never landed; it pushes nothing.
# usage: bash .github/ci/hosted-rerun.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-rerun.sh

failed=()
source='squawk-docs-robust-statements'
statement='Write each migration so that it can run again after a run that stopped part way.'
echo '=== the rule'
gragas rule new --concern postgres.migrations --statement "$statement" --strength should --source "$source" --apply ||
	failed+=("rule new")
id=$(node .github/ci/hosted-rerun.mjs "$statement") || failed+=("hosted-rerun.mjs")
echo "new rule: $id"
gragas validate --apply || failed+=("validate --apply")

echo '=== to trial'
slug="decide-trial-${id//./-}"
# The row of the decision the promotion names, in the form the book's other rows have.
jq -cnS --arg id "$id" --arg slug "$slug" --arg source "$source" '{cited_bindings: [], cited_rules: [$id],
	cited_sources: [$source], decided_on: "2027-01-02", decision_id: $slug, position: null, rejected: [],
	text: "\($id) is held on trial, so that projects meet it as a warning before it is in force.",
	title: "\($id) enters trial", who: "hand edit"}' >>rulebook/decisions.jsonl
gragas rule promote "$id" --decision "$slug" --apply || failed+=("promote")
echo '=== gragas validate'
gragas validate || failed+=("validate")

echo '=== the change to the book'
git add -A
git diff --cached --stat
git diff --cached --binary >"$RUNNER_TEMP/book.patch"
base=$(git rev-parse HEAD)
git commit -q -m 'the book after the rule is written, on this runner alone' || failed+=("commit")

. .github/ci/pins.sh
. .github/ci/prove.sh
provable() { bound "$1" '.status == "active" or .status == "trial"' | cut -d' ' -f1 | { grep -x -F "$id" || true; } | LC_ALL=C sort -u; }
deal() { provable "$1"; }

echo '=== prove squawk'
git checkout -q -- .
git clean -fdqx
set +e
(
	set -e
	work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
	pinned_node "$work"
	mkdir "$work/npm"
	node_tools .github/ci/other-tools "$work/npm"
	dir=$work/npm/node_modules/squawk-cli
	script=$(jq -er '.bin | if type == "string" then . else .squawk end' "$dir/package.json")
	name_tool squawk "$(jq -er .version "$dir/package.json")" "$dir/${script#./}"
	prove_tool squawk
)
code=$?
set -e
[ "$code" = 0 ] || failed+=("prove squawk")

[ "${#failed[@]}" = 0 ] || { printf '::error::failed: %s\n' "${failed[@]}"; exit 1; }
echo "== patch of $base, sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'
