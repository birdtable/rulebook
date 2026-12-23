#!/usr/bin/env bash
set -euo pipefail
check() {
  [ -f ledger.txt ] && wc -l ledger.txt
}
check
