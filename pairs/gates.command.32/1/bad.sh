#!/usr/bin/env bash
set -euo pipefail
if list_entries | grep -q 'ledger'; then echo found; fi
