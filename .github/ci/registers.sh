#!/usr/bin/env bash
# The counts gragas validate does not make on the book's tables, among them one tag of layer, part and
# concern for each rule, and no pair number twice for a rule.
# The job's Go is the one tools.yaml pins, and go.mod's go line must equal it. Run from the repository's
# root by ci.yml.
set -eo pipefail
. .github/ci/pins.sh
want=$(pin go)
have=$(sed -n -E 's#^go ([0-9]+\.[0-9]+\.[0-9]+)$#\1#p' .github/ci/registers/go.mod)
if [ "$have" != "$want" ]; then
  echo "::error file=.github/ci/registers/go.mod::go is $have, not the $want tools.yaml pins"; exit 1
fi
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
cd .github/ci/registers
export GOTOOLCHAIN=local GOFLAGS=-mod=readonly GOWORK=off
go mod download
go mod verify
go mod tidy -diff
export GOPROXY=off
go vet ./...
go test -count=1 -v ./...
