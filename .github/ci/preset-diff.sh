#!/usr/bin/env bash
# The generated presets, held to the tables: gragas preset --apply, and the job is red where a file under
# presets/ is then new, gone or different. Writing a preset loads the plugins, so it is done here. The
# difference is printed as a patch in base64, between two marker lines and beside its sha256, so the log's
# line prefixes cannot damage it. From the saved log:
#
#   awk '/END PRESET PATCH/{f=0} f{print $NF} /BEGIN PRESET PATCH/{f=1}' job.log | base64 -d >preset.patch
#   sha256sum preset.patch
#
# Whoever lands it holds that sum to the one the job printed and reads the patch BEFORE git apply: it is
# what a run wrote, not a reviewed change. A file changed outside presets/ is red too, and named. Run from
# the repository's root by ci.yml. Nothing from the event reaches this script.
set -euo pipefail
bash .github/ci/prepare.sh now
PATH="${RUNNER_TEMP:?}/gragas:$PATH"
gragas preset --apply
failed=0
git add -A -- presets
patch=$(mktemp "${RUNNER_TEMP:?}/preset-diff.XXXXXX")
git diff --cached --binary --no-renames --no-ext-diff --no-textconv -- presets >"$patch"
if [ -s "$patch" ]; then
  echo "::error::presets/ is not what the book generates"
  git diff --cached --stat --no-renames -- presets
  sum=$(sha256sum "$patch")
  echo "sha256 ${sum%% *}"
  echo "-----BEGIN PRESET PATCH-----"
  base64 "$patch"
  echo "-----END PRESET PATCH-----"
  failed=1
fi
outside=$(git status --porcelain --untracked-files=all -- . ':(exclude)presets')
if [ -n "$outside" ]; then
  echo "::error::gragas preset --apply changed files outside presets/"
  printf '%s\n' "$outside"
  failed=1
fi
if [ "$failed" = 0 ]; then
  echo "presets/ is what the book generates"
fi
exit "$failed"
