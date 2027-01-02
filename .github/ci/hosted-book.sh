#!/usr/bin/env bash
# What hosted-add.sh and hosted-promote.sh share. Each writes the book on a hosted runner, prints what changed as one
# patch, which is read and then committed by hand, and pushes nothing. Sourced from the repository's root.

[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }

git checkout -q -- .
git clean -fdqx
[ -z "$(git status --porcelain)" ]
sha256sum -c .github/ci/hosted/SUMS

# add: each command file's own, in the order they run. A later one reads what an earlier one wrote.
add_all() {
  local name
  for name in report-rules tool-report-rules list-rules; do bash ".github/ci/hosted/$name.sh" add; done
  # For one trial run the conftest entries of agents.instructions.8 and .9 are left out: gragas does not yet prove
  # one tool at two targets. Both lines come back before the run whose patch is taken.
  for name in publint-entry release-conditions; do bash ".github/ci/hosted/$name.sh" add; done
}

# promote: the same files and order. Not one rule of a file whose pair isn't proven goes on: that file's line is
# changed here, in a new commit.
promote_all() {
  local name
  for name in report-rules tool-report-rules list-rules; do bash ".github/ci/hosted/$name.sh" promote; done
  for name in publint-entry release-conditions; do bash ".github/ci/hosted/$name.sh" promote; done
}

print_patch() {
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
}
