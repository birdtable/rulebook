#!/bin/sh
set -eu
rm -f report.json || true
shellcheck scripts/*.sh
