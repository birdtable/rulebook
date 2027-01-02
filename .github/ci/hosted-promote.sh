#!/usr/bin/env bash
# Promotes what hosted-add.sh added, on a tree that holds its patch and whose pairs are proven, and prints the patch.
# By a push of one trial branch alone, never landed.
# usage: bash .github/ci/hosted-promote.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
. .github/ci/hosted-book.sh

promote_all
print_patch
