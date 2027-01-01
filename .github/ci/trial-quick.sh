#!/usr/bin/env bash
# For a throwaway trial alone, never landed: six of ci.yml's quick checks in turn. Each runs whatever the one
# before it ended with, each is named with its end code, and the script is red if any of them is.
red=0
for check in registers subjects eslint-page release-pages version-row proofs-drift; do
  ".github/ci/$check.sh"
  code=$?
  echo "== $check.sh ended $code"
  [ "$code" = 0 ] || red=1
done
exit "$red"
