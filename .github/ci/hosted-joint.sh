#!/usr/bin/env bash
# Runs the two command files of .github/ci/hosted/ in order with the pinned gragas, validates the book, proves
# every pair of the touched rules alone, and then lints two made-up projects (hosted-joint-sample.sh). No part
# stops the next one: every fault is named at the end. The book's change is printed as a patch only where there is
# none. By a push of one trial branch alone, never landed; it pushes nothing.
# usage: bash .github/ci/hosted-joint.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-joint.sh

echo '=== the command files, held to their sha256'
sha256sum --check <<'SUMS'
02b8687289f4c09fee099e74da30ae5c19df4762ca9cd9b732192413ed1652ed  .github/ci/hosted/first.sh
cf4740a24a246da3596445eecc7b358d50fb49c575c9631402b4fc4bf233105b  .github/ci/hosted/second.sh
SUMS

failed=()
before=${RUNNER_TEMP:?}/ids.before
cp rulebook/ids.lock "$before"
echo '=== first.sh'
bash .github/ci/hosted/first.sh || failed+=(first.sh)
echo '=== second.sh'
bash .github/ci/hosted/second.sh || failed+=(second.sh)
echo '=== gragas validate'
gragas validate || failed+=(validate)

mapfile -t new < <(LC_ALL=C comm -13 <(LC_ALL=C sort "$before") <(LC_ALL=C sort rulebook/ids.lock))
echo "new rules: ${new[*]}"
[ "${#new[@]}" = 3 ] || { echo "::error::expected three new rules, found ${#new[@]}"; failed+=(new-rules); }

# A pair that places a config file which loads code is proven at the sandboxed level, which prove_tool gives the
# rules netblock.txt names. The story tool's rule places one, so its line is part of the change.
for rule in "${new[@]}"; do
  [[ $rule != web.testing.* ]] ||
    ! jq -e --arg id "$rule" 'select(.id == $id and .status == "trial")' rulebook/*/*/rules/*.jsonl >/dev/null ||
    echo "eslint $rule" >>.github/ci/netblock.txt
done

echo '=== the change to the book'
base=$(git rev-parse HEAD)
git add -A
git diff --cached --stat
git diff --cached --binary >"$RUNNER_TEMP/book.patch"
git commit -q --allow-empty -m 'the book after both command files, on this runner alone'

touched=$RUNNER_TEMP/touched
printf '%s\n' "${new[@]}" arch.layers.1 react.routing.11 code.size.3 gates.exemptions.1 >"$touched"

. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# The proof of the repository's own scripts, over the touched rules alone.
provable() { bound "$1" '.status == "active" or .status == "trial"' | cut -d' ' -f1 | { grep -x -F -f "$touched" || true; } | LC_ALL=C sort -u; }
deal() { provable "$1"; }

# Every touched rule is in force, and every tool with a pair of one has its setup below.
while read -r rule; do
  status=$(jq -r --arg id "$rule" 'select(.id == $id) | .status' rulebook/*/*/rules/*.jsonl)
  [ "$status" = active ] || [ "$status" = trial ] ||
    { echo "::error::$rule is '$status', so its pairs are not run"; failed+=("status of $rule"); }
done <"$touched"
mapfile -t tools < <(jq -r --rawfile t "$touched" '($t | split("\n")) as $ids | select(.id as $i | $ids | index($i))
  | .bindings[]? | select(.pair != null) | .tool' rulebook/*/*/rules/*.jsonl | LC_ALL=C sort -u)
echo "tools with a pair of a touched rule: ${tools[*]}"

# The setups of prove-ast-grep.sh, prove-cruiser.sh, prove-eslint.sh and prove-golangci-lint.sh. arch.layers.1 is
# bound to dependency-cruiser too, which prove runs in golangci-lint's pass, so that pass sets it up as well: its
# node then stands in a folder others cannot write.
set_ast_grep() {
  cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$work/"
  npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
  mkdir -p node_modules/@ast-grep
  cp -R "$work/node_modules/@ast-grep/cli" node_modules/@ast-grep/
  local bin=$work/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep version
  read -r _ version < <("$bin" --version)
  name_tool ast-grep "$version" "$bin"
}
set_dependency_cruiser() {
  pinned_node "$work"
  cp .github/ci/prove-cruiser/package.json .github/ci/prove-cruiser/package-lock.json "$work/"
  npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
  mkdir -p node_modules
  cp -R "$work/node_modules/." node_modules/
  local bin=$work/node_modules/dependency-cruiser/bin/dependency-cruiser.mjs
  name_tool dependency-cruiser "$(node "$bin" --version)" "$bin"
  mkdir "$work/bin"
  install -m 755 "$(command -v node)" "$work/bin/node"
  PATH="$work/bin:$PATH"
}
set_eslint() {
  pinned_node "$work"
  node_tools .github/ci/pairs-tools "$work"
  lay_checkers "$work"
  name_tool eslint "$(jq -r .version "$work/node_modules/eslint/package.json")" "$work/node_modules/eslint/bin/eslint.js"
}
set_golangci_lint() {
  local want root
  set_dependency_cruiser
  want=$(pin go)
  root=$(GOTOOLCHAIN="go$want" go env GOROOT)
  cp -R "$root" "$work/go"
  chmod -R go-w "$work/go"
  unset GOROOT
  export PATH="$work/go/bin:$PATH" GOTOOLCHAIN=local GOWORK=off
  golangci_lint "$work"
  name_tool golangci-lint "$lint_version" "$work/golangci-lint"
}

for tool in "${tools[@]}"; do
  echo "=== prove $tool"
  git checkout -q -- .
  git clean -fdqx
  set +e
  (
    set -e
    work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
    case $tool in
    ast-grep | dependency-cruiser | eslint | golangci-lint) "set_${tool//-/_}" ;;
    *) echo "::error::no setup for $tool"; exit 1 ;;
    esac
    prove_tool "$tool"
  )
  code=$?
  set -e
  [ "$code" = 0 ] || failed+=("prove $tool")
done

git checkout -q -- .
git clean -fdqx
echo '=== the made-up projects'
# The first file's ts.lint rule is the lower number of the two, which is not the first by letters.
js=$(printf '%s\n' "${new[@]}" | grep '^ts\.lint\.' | sort -V | head -n 1)
bash .github/ci/hosted-joint-sample.sh "$js" || failed+=(samples)

[ "${#failed[@]}" = 0 ] || { printf '::error::red: %s\n' "${failed[@]}"; exit 1; }
echo 'every check passed'
echo "== patch of $base, sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'
