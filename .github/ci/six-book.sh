#!/usr/bin/env bash
# Adds the rules and entries of .github/ci/hosted/ with the pinned gragas and prints the patch. Then, on this runner
# alone, promotes them and proves the pairs of the rules they touch, with the repository's own proof scripts held to
# those rules. The patch printed is the one before the promotion.
# usage: bash .github/ci/six-book.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
. .github/ci/six.sh

add_all
echo '=== gragas validate'
gragas validate
git add -A
git diff --cached --stat
git diff --cached --binary >"${RUNNER_TEMP:?}/book.patch"
echo "== patch of $(git rev-parse HEAD), sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'
git commit -q -m 'the patch, on this runner alone'

echo '=== promoted on this runner alone, for the proof'
promote_all
gragas validate

# The rules the command files touch, the new one found by its statement. The proof scripts judge these alone.
new=$(jq -r 'select(.statement | startswith("Give no two TypeScript files")) | .id' rulebook/base/gates/rules/tracked.jsonl)
cat >>.github/ci/prove.sh <<OVERRIDE
deal() { provable "\$1" | { grep -x -E 'code[.]naming[.]2|arch[.]layers[.]4|dynamodb[.]writes[.]4|web[.]structure[.]1|react[.]testing[.]1|web[.]testing[.]15|${new//./[.]}' || true; }; }
eval "prove_all\$(declare -f prove_tool | sed '1s/^prove_tool//')"
prove_tool() {
	[ -n "\$(deal "\$1")" ] || { echo "\$1: none of these rules"; return 0; }
	prove_all "\$@"
}
OVERRIDE
git add -A
git commit -q -m 'the promotion and the proof, on this runner alone'

failed=()
for script in "prove-ast-grep 1 1" "prove-eslint 1 1" "prove-cruiser" "prove-lint"; do
	git checkout -q -- .
	git clean -fdqx
	echo "=== $script"
	read -r -a words <<<"$script"
	RUNNER_TEMP=$(mktemp -d "${RUNNER_TEMP:?}/proof.XXXXXX") timeout 30m bash ".github/ci/${words[0]}.sh" "${words[@]:1}" || failed+=("${words[0]}")
done
[ "${#failed[@]}" = 0 ] || { echo "::error::red: ${failed[*]}. The patch above is not to be taken."; exit 1; }
