#!/usr/bin/env bash
# gragas prove for every rule with a gragas record- binding and a pair: a pair holds recorded runs, which check
# refuses where git tracks them, so prove alone judges it. Each cell has to pass, and as many as the book holds.
# A book with no such binding has nothing to prove. Run from the repository's root by ci.yml and pairs.yml, after
# prepare.sh. Nothing from the event reaches this script.
set -eo pipefail
. .github/ci/prove.sh

only_records
mapfile -t rules < <(provable gragas)
if [ "${#rules[@]}" = 0 ]; then
  echo "the book holds no record- pair"
  exit 0
fi
prove_tool gragas
