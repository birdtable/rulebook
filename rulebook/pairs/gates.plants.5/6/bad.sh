#!/bin/sh
set -eu
if ! command -v shellcheck >/dev/null; then
  echo 'shellcheck is not here'
  exit 0
fi
shellcheck scripts/*.sh
