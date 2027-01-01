#!/usr/bin/env bash
set -euo pipefail
app="build/Ledger.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp build/ledger "$app/Contents/MacOS/ledger"
./scripts/notices.sh > "$app/Contents/Resources/ThirdPartyNotices.txt"
codesign --force --sign - "$app"
