#!/bin/sh
set -e
CGO_ENABLED=0 go test -shuffle=on -count=1 ./...
echo 'go test ./...'
echo "then run go test ./..."
