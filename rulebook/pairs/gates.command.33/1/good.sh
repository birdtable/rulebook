#!/usr/bin/env bash
set -euo pipefail
inside() {
  [ -n "$1" ] && [[ $1 != /* ]] && ! [[ $1 =~ (^|/)\.\.(/|$) ]]
}
check() {
  if [ -f ledger.txt ]; then wc -l ledger.txt; fi
}
check
