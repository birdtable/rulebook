#!/usr/bin/env bash
set -euo pipefail
entries="$(list_entries)"
if grep -q 'ledger' <<<"$entries"; then echo found; fi
echo "first: $(list_entries | head -n 1)"
