#!/usr/bin/env bash
# Adds three workflow rules and three lockfile entries with the pinned gragas, promotes on this
# runner, and proves the ast-grep and Conftest pairs of the rules named below. No part stops the next: every fault is
# printed together at the end and the job is red. The two patches, the rules and then the promotion, are printed only
# when there is none. By a push of one trial branch alone, never landed; it pushes nothing.
# usage: bash .github/ci/hosted-workflow-pairs.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }
. .github/ci/prove.sh

# node, for every step here, from a folder that only this job's account and root can write.
safe=$(mktemp -d "${RUNNER_TEMP:?}/bin.XXXXXX")
install -m 755 "$(command -v node)" "$safe/node"
PATH="$safe:$PATH"

export FAULTS
FAULTS=$(mktemp "${RUNNER_TEMP:?}/faults.XXXXXX")
fault() { printf '%s\n' "$1" >>"$FAULTS"; }
# part <name> <command>...: the command in a shell of its own that stops at its first failure, which is written down.
# Sets ok. Never call it in a condition or before || : bash would then not stop inside it.
part() {
  local name=$1 code
  shift
  set +e
  (set -e; "$@")
  code=$?
  set -e
  ok=yes
  if [ "$code" != 0 ]; then ok=; fault "failed with $code: $name"; fi
}
commit() { git add -A; git commit -q --allow-empty -m "$1"; }

start=$(git rev-parse HEAD)
echo '=== add'
part 'the three workflow rules and their pairs' bash .github/ci/hosted/workflow-job-rules.sh add
part 'the lockfile entries' node .github/ci/hosted/lockfiles.mjs
part 'validate --apply over the added rules' gragas validate --apply
part 'validate over the added rules' gragas validate
commit 'the added rules, on this runner alone'
first=$(git rev-parse HEAD)

echo '=== promoted on this runner'
part 'the promotion' bash .github/ci/hosted/workflow-job-rules.sh promote
commit 'the promotion, on this runner alone'
second=$(git rev-parse HEAD)

# supply.install.1 is promoted for its proof alone: its other entries are not written yet, so it goes in neither patch.
cat >>rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["supply.install.1"],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-proof-only","position":null,"rejected":[],"text":"On the runner alone, so that the pairs of the rule can be proved.","title":"For one proof","who":"hand edit"}
ROW
part 'the source of supply.install.1' gragas rule edit supply.install.1 --source own-book-rows-second --apply
part 'supply.install.1 to trial, for its proof' gragas rule promote supply.install.1 --decision decide-proof-only --apply

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
ast_grep() {
  cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$work/"
  npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
  mkdir -p node_modules/@ast-grep
  cp -R "$work/node_modules/@ast-grep/cli" node_modules/@ast-grep/
  bin=$work/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
  read -r _ version < <("$bin" --version)
  name_tool ast-grep "$version" "$bin"
}

mapfile -t added < <(jq -r 'select(any(.bindings[]?; .entry | startswith("workflow-"))) | .id' \
  rulebook/base/gates/rules/command.jsonl rulebook/base/supply/rules/workflows.jsonl)
[ "${#added[@]}" = 3 ] || fault "expected three added rules, found ${#added[@]}"

# The proof of the repository's own script, over these rules alone. Every tool is run.
provable() {
  case $1 in
  conftest) echo supply.install.1 ;;
  *) printf '%s\n' tests.flakes.1 supply.install.1 supply.install.10 "${added[@]}" | LC_ALL=C sort ;;
  esac
}
part 'the ast-grep program' ast_grep
if [ "$ok" ]; then part 'the ast-grep pairs' prove_tool ast-grep; else fault 'not run: the ast-grep pairs'; fi
part 'the Conftest program' release_tool "$work" conftest 'https://github.com/open-policy-agent/conftest/releases/download/v{v}/conftest_{v}_Linux_x86_64.tar.gz'
if [ "$ok" ]; then part 'the Conftest pairs' prove_tool conftest; else fault 'not run: the Conftest pairs'; fi

if [ -s "$FAULTS" ]; then
  echo '=== every fault of this run'
  cat "$FAULTS"
  echo 'No patch is given from a red run.'
  exit 1
fi

# print_patch <from> <to>
print_patch() {
  git diff --stat "$1" "$2"
  git diff --binary "$1" "$2" >"${RUNNER_TEMP:?}/book.patch"
  echo "== patch of $1, sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
  echo '== patch, gzip and base64'
  gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
  echo '== end of patch'
}
echo '=== the added rules'
print_patch "$start" "$first"
echo '=== the promotion, on top of the patch above'
print_patch "$first" "$second"
