#!/usr/bin/env bash
# The third try: a whole release of this rulebook by the gragas tools.yaml names, made by release.sh with no
# argument, so nothing is pushed. release.sh also ends 0 where there is nothing to release, which proves
# nothing, so its release.txt has to hold a version, a tree and the gragas asked for. Only that file is printed.
#
# usage, from the repository's root: .github/ci/gragas-try-release.sh
set -euo pipefail

bash .github/ci/release.sh

said=release-out/release.txt
cat "$said"
for line in 'version [0-9]+\.[0-9]+\.[0-9]+' 'tree [0-9a-f]{40}' 'gragas 11cf0fe95ade83870388ad8887500595cb32f86e'; do
	if ! grep -q -E -x "$line" "$said"; then
		echo "::error::release.sh made no release by the gragas asked for: release.txt lacks a line '$line'"
		exit 1
	fi
done
