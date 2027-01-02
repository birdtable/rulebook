#!/usr/bin/env bash
# Writes three rules on trial with the pinned gragas, takes them and tests.isolation.3 to trial, validates the
# book, proves the touched rules' pairs and lints a made-up project (hosted-rules-places.sh). No step stops the
# next: every fault is printed at the end, and the book's change is printed as a patch of a green run alone. By a push of one trial branch alone, never landed; it pushes nothing.
# usage: bash .github/ci/hosted-rules.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-rules.sh

# The source of all four: the book's own decision on rules with a check and no public page that states them.
source='own-book-rows-third'
failed=()
new() { # concern statement
	gragas rule new --concern "$1" --statement "$2" --strength should --source "$source" --apply ||
		failed+=("rule new: $2")
}
echo '=== the three rules'
new arch.layers "Import nothing by a relative path in a folder that the project keeps to its import alias."
new arch.layers "Take no database client in a request handler that the project names, and read and write through a repository."
new tests.isolation "Start no container in a folder that the project names."
filled=${RUNNER_TEMP:?}/filled
node .github/ci/hosted-rules.mjs >"$filled" || failed+=("hosted-rules.mjs")
mapfile -t new_ids <"$filled"
# One place for each rule, empty where it was not written, so the later steps know which is which.
for i in 0 1 2; do new_ids[i]=${new_ids[i]:-}; done
written=()
for id in "${new_ids[@]}"; do [ -z "$id" ] || written+=("$id"); done
echo "new rules: ${written[*]}"
gragas validate --apply || failed+=("validate --apply")

echo '=== to trial'
for id in "${written[@]}" tests.isolation.3; do
	slug="decide-trial-${id//./-}"
	# The row of the decision the promotion names, in the form the book's other rows have.
	jq -cnS --arg id "$id" --arg slug "$slug" --arg source "$source" '{cited_bindings: [], cited_rules: [$id],
		cited_sources: [$source], decided_on: "2027-01-02", decision_id: $slug, position: null, rejected: [],
		text: "\($id) is held on trial, so that projects meet it as a warning before it is in force.",
		title: "\($id) enters trial", who: "hand edit"}' >>rulebook/decisions.jsonl
	gragas rule promote "$id" --decision "$slug" --apply || failed+=("promote $id")
done
echo '=== gragas validate'
gragas validate || failed+=("validate")

echo '=== the change to the book'
git add -A
git diff --cached --stat
git diff --cached --binary >"$RUNNER_TEMP/book.patch"
base=$(git rev-parse HEAD)
git commit -q -m 'the book after the rules are written, on this runner alone' || failed+=("commit")

touched=${RUNNER_TEMP:?}/touched
printf '%s\n' "${written[@]}" tests.isolation.3 arch.layers.1 arch.layers.10 >"$touched"

. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
. .github/ci/prove.sh
. .github/ci/release-checks.sh

# The proof of the repository's own scripts, over the touched rules alone. A rule that is not in force has no
# pair that can run, and the list says which.
provable() { bound "$1" '.status == "active" or .status == "trial"' | cut -d' ' -f1 | { grep -x -F -f "$touched" || true; } | LC_ALL=C sort -u; }
deal() { provable "$1"; }
while read -r rule; do
	echo "$rule: $(jq -r --arg id "$rule" 'select(.id == $id) | .status' rulebook/*/*/rules/*.jsonl)"
done <"$touched"

# The setups of prove-ast-grep.sh and prove-cruiser.sh.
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

for tool in ast-grep dependency-cruiser; do
	echo "=== prove $tool"
	git checkout -q -- .
	git clean -fdqx
	set +e
	(
		set -e
		work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
		"set_${tool//-/_}"
		prove_tool "$tool"
	)
	code=$?
	set -e
	[ "$code" = 0 ] || failed+=("prove $tool")
done
git checkout -q -- .
git clean -fdqx

echo '=== a made-up project: each place named and not'
bash .github/ci/hosted-rules-places.sh "${new_ids[@]}" || failed+=("places")

[ "${#failed[@]}" = 0 ] || { printf '::error::failed: %s\n' "${failed[@]}"; exit 1; }
echo "== patch of $base, sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'
