#!/bin/sh
set -eu
GOCACHE="$(go env GOCACHE)"
echo "cache: $GOCACHE"
go test -count=1 ./...
tmp=$(mktemp -d)
GOCACHE="$tmp/gocache" go build ./...
GOMODCACHE=/planted/mod env
