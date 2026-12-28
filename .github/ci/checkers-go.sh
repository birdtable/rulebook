#!/usr/bin/env bash
# The Go checkers: the go-analyzers module under checkers/ is downloaded and verified by its
# go.sum, and held to go mod tidy, which reads the tests of its dependencies too, so it runs with the module
# proxy on. Then it is built, tested and run with the proxy off, so a module the build lacks is red, as nothing
# more is fetched. A module holds exact versions, no replace and no go.work beside it (go.layout.3), its tests
# (the plants, the controls and the diff of surface.txt) pass, and its vet tool, run over its own module, finds
# nothing: the checker holds its own rules. cli-driver, the module beside it, then takes the same steps, with
# go-analyzers' vet tool. The first red ends the job.
# The job's Go is the one tools.yaml pins (the content workflow installs it from the same file), and each go.mod's
# go line must equal it. Run from the repository's root by ci.yml.
set -eo pipefail
. .github/ci/pins.sh
root=$PWD
proxy=$(go env GOPROXY)
want=$(pin go)
have=$(sed -n -E 's#^go ([0-9]+\.[0-9]+\.[0-9]+)$#\1#p' checkers/go-analyzers/go.mod)
if [ "$have" != "$want" ]; then
  echo "::error file=checkers/go-analyzers/go.mod::go is $have, not the $want tools.yaml pins"; exit 1
fi
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
cd checkers/go-analyzers
export GOTOOLCHAIN=local GOFLAGS=-mod=readonly GOWORK=off
if [ -n "$(go mod edit -json | jq -c '.Replace // empty')" ]; then
  echo "::error file=checkers/go-analyzers/go.mod::a replace directive; a checker module holds none (go.layout.3)"; exit 1
fi
if [ -n "$(git -C "$root" ls-files -- '*go.work' '*go.work.sum')" ]; then
  echo "::error::a go.work in the repository; a checker module is built alone (go.layout.3)"; exit 1
fi
go mod download
go mod verify
go mod tidy -diff
export GOPROXY=off
go test -count=1 ./...
go build -o "$RUNNER_TEMP/go-analyzers" ./cmd/go-analyzers
go vet -vettool="$RUNNER_TEMP/go-analyzers" ./...

cd "$root/checkers/cli-driver"
have=$(sed -n -E 's#^go ([0-9]+\.[0-9]+\.[0-9]+)$#\1#p' go.mod)
if [ "$have" != "$want" ]; then
  echo "::error file=checkers/cli-driver/go.mod::go is $have, not the $want tools.yaml pins"; exit 1
fi
if [ -n "$(go mod edit -json | jq -c '.Replace // empty')" ]; then
  echo "::error file=checkers/cli-driver/go.mod::a replace directive; a checker module holds none (go.layout.3)"; exit 1
fi
# The look for a go.work above is over the whole repository, so it holds for this module too.
export GOPROXY=$proxy
go mod download
go mod verify
go mod tidy -diff
export GOPROXY=off
go test -count=1 ./...
go build -o "$RUNNER_TEMP/cli-driver" ./cmd/cli-driver
go vet -vettool="$RUNNER_TEMP/go-analyzers" ./...
