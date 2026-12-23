#!/bin/sh
set -eu
go clean -cache
go test ./...
