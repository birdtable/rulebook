#!/usr/bin/env bash
# Adds three workflow rules and three lockfile entries with the pinned gragas, prints that patch, promotes on this
# runner, and proves the ast-grep and Conftest pairs of the rules named below. The second patch, the one with the promotion, is printed only once
# every pair has passed. By a push of one trial branch alone, never landed; it pushes nothing.
# usage: bash .github/ci/hosted-workflow-pairs.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }
. .github/ci/prove.sh

print_patch() {
  git add -A
  git diff --cached --stat
  git diff --cached --binary >"${RUNNER_TEMP:?}/book.patch"
  echo "== patch of $(git rev-parse HEAD), sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
  echo '== patch, gzip and base64'
  gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
  echo '== end of patch'
  git commit -q -m "$1"
}

echo '=== add'
bash .github/ci/hosted/workflow-job-rules.sh add
node .github/ci/hosted/lockfiles.mjs
gragas validate --apply
gragas validate
print_patch 'the added rules, on this runner alone'

echo '=== promoted on this runner'
bash .github/ci/hosted/workflow-job-rules.sh promote
git add -A
git commit -q -m 'the promotion, on this runner alone'

# supply.install.1 is promoted for its proof alone: its other entries are not written yet, so it goes in neither patch.
cat >>rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["supply.install.1"],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-proof-only","position":null,"rejected":[],"text":"On the runner alone, so that the pairs of the rule can be proved.","title":"For one proof","who":"hand edit"}
ROW
gragas rule edit supply.install.1 --source own-book-rows-second --apply
gragas rule promote supply.install.1 --decision decide-proof-only --apply

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
mkdir -p node_modules/@ast-grep
cp -R "$work/node_modules/@ast-grep/cli" node_modules/@ast-grep/
bin=$work/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
read -r _ version < <("$bin" --version)
name_tool ast-grep "$version" "$bin"

mapfile -t added < <(jq -r 'select(any(.bindings[]?; .entry | startswith("workflow-"))) | .id' \
  rulebook/base/gates/rules/command.jsonl rulebook/base/supply/rules/workflows.jsonl)
[ "${#added[@]}" = 3 ] || { echo "::error::expected three added rules, found ${#added[@]}"; exit 1; }

release_tool "$work" conftest 'https://github.com/open-policy-agent/conftest/releases/download/v{v}/conftest_{v}_Linux_x86_64.tar.gz'

# The proof of the repository's own script, over these rules alone. Every tool is run, and the job is red if one is.
provable() {
  case $1 in
  conftest) echo supply.install.1 ;;
  *) printf '%s\n' tests.flakes.1 supply.install.1 supply.install.10 "${added[@]}" | LC_ALL=C sort ;;
  esac
}
failed=0
for tool in ast-grep conftest; do
  set +e
  (set -e; prove_tool "$tool")
  code=$?
  set -e
  [ "$code" = 0 ] || failed=1
done
[ "$failed" = 0 ]

echo '=== the promotion, on top of the patch above'
git checkout -q -- .
git clean -fdqx
git reset -q --soft HEAD~1
git diff --cached --stat
git diff --cached --binary | gzip -9 -n -c | base64 -w 100
echo '== end of patch'
