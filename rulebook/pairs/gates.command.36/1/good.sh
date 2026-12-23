#!/bin/sh
set -eu
GOCACHE="$(go env GOCACHE)"
echo "cache: $GOCACHE"
go test -count=1 ./...
