#!/bin/sh
set -eu
unset $(git rev-parse --local-env-vars)
git init -q "$1"
