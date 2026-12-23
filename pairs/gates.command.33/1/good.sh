#!/usr/bin/env bash
set -euo pipefail
check() {
  if [ -f ledger.txt ]; then wc -l ledger.txt; fi
}
check
