#!/usr/bin/env bash
# Adds the rules and entries of .github/ci/hosted/ and held/conftest-instructions/ with the pinned gragas and prints
# the patch. Then, on this runner alone, promotes them and runs every pair with the repository's own proof scripts:
# gragas writes a tool's config for an active or a trial rule only, so a proposed rule's pair cannot run. The
# patch printed is the one before the promotion. By a push of one trial branch alone, never landed.
# usage: bash .github/ci/hosted-add.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
. .github/ci/hosted-book.sh

add_all
print_patch

echo '=== promoted on this runner alone, for the proof'
promote_all
gragas validate
git add -A
git commit -q -m 'the promotion, on this runner alone'

failed=()
for script in prove-lint prove-others prove-other; do
  git checkout -q -- .
  git clean -fdqx
  echo "=== $script.sh"
  timeout 20m bash ".github/ci/$script.sh" || failed+=("$script")
done
[ "${#failed[@]}" = 0 ] || { echo "::error::red: ${failed[*]}. The patch above is not to be taken."; exit 1; }
