#!/usr/bin/env bash
# The Go checkers: the go-analyzers module under checkers/ is downloaded and verified by its
# go.sum, and held to go mod tidy, which reads the tests of its dependencies too, so it runs with the module
# proxy on. Then it is built, tested and run with the proxy off, so a module the build lacks is red, as nothing
# more is fetched. A module holds exact versions, no replace and no go.work beside it (go.layout.3), its tests
# (the plants, the controls and the diff of surface.txt) pass, and its vet tool, run over its own module, finds
# nothing: the checker holds its own rules. cli-driver, the module beside it, takes the same steps, with
# go-analyzers' vet tool. test-records, the writers of recorded runs, takes them too.
# Each module stops at its own first red, all are run, and the end names each red one.
# The job's Go is the one tools.yaml pins (the content workflow installs it from the same file), and each go.mod's
# go line must equal it. Run from the repository's root by ci.yml.
set -eo pipefail
. .github/ci/pins.sh
root=$PWD
want=$(pin go)
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
export GOTOOLCHAIN=local GOFLAGS=-mod=readonly GOWORK=off
vettool=$RUNNER_TEMP/go-analyzers
rm -f "$vettool" # an older run's is never taken

# Each part is a plain ( ) with its exit code read on the next line. In an if, a !, a && or a || bash would switch
# set -e off inside it, and a red step in its middle would be passed over.
set +e
(
  set -eo pipefail
  have=$(sed -n -E 's#^go ([0-9]+\.[0-9]+\.[0-9]+)$#\1#p' checkers/go-analyzers/go.mod)
  if [ "$have" != "$want" ]; then
    echo "::error file=checkers/go-analyzers/go.mod::go is $have, not the $want tools.yaml pins"; exit 1
  fi
  cd checkers/go-analyzers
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
  go build -o "$vettool" ./cmd/go-analyzers
  go vet -vettool="$vettool" ./...
)
analyzers=$?
(
  set -eo pipefail
  have=$(sed -n -E 's#^go ([0-9]+\.[0-9]+\.[0-9]+)$#\1#p' checkers/cli-driver/go.mod)
  if [ "$have" != "$want" ]; then
    echo "::error file=checkers/cli-driver/go.mod::go is $have, not the $want tools.yaml pins"; exit 1
  fi
  cd checkers/cli-driver
  if [ -n "$(go mod edit -json | jq -c '.Replace // empty')" ]; then
    echo "::error file=checkers/cli-driver/go.mod::a replace directive; a checker module holds none (go.layout.3)"; exit 1
  fi
  # The look for a go.work is go-analyzers' part's: it is over the whole repository.
  go mod download
  go mod verify
  go mod tidy -diff
  export GOPROXY=off
  go test -count=1 ./...
  go build -o "$RUNNER_TEMP/cli-driver" ./cmd/cli-driver
  if [ "$analyzers" != 0 ] && [ ! -e "$vettool" ]; then
    echo "::warning::cli-driver was not vetted: go-analyzers was red before its vet tool was built"; exit 0
  fi
  go vet -vettool="$vettool" ./...
)
driver=$?
(
  set -eo pipefail
  have=$(sed -n -E 's#^go ([0-9]+\.[0-9]+\.[0-9]+)$#\1#p' checkers/test-records/go.mod)
  if [ "$have" != "$want" ]; then
    echo "::error file=checkers/test-records/go.mod::go is $have, not the $want tools.yaml pins"; exit 1
  fi
  cd checkers/test-records
  if [ -n "$(go mod edit -json | jq -c '.Replace // empty')" ]; then
    echo "::error file=checkers/test-records/go.mod::a replace directive; a checker module holds none (go.layout.3)"; exit 1
  fi
  # The look for a go.work is go-analyzers' part's: it is over the whole repository.
  go mod download
  go mod verify
  go mod tidy -diff
  export GOPROXY=off
  go test -count=1 ./...
  go build -o "$RUNNER_TEMP/test-records/" ./cmd/...
  if [ "$analyzers" != 0 ] && [ ! -e "$vettool" ]; then
    echo "::warning::test-records was not vetted: go-analyzers was red before its vet tool was built"; exit 0
  fi
  go vet -vettool="$vettool" ./...
)
writers=$?
set -e

red=0
if [ "$analyzers" != 0 ]; then
  echo "::error file=checkers/go-analyzers/go.mod::go-analyzers is red (exit $analyzers): see its first red step above"; red=1
fi
if [ "$driver" != 0 ]; then
  echo "::error file=checkers/cli-driver/go.mod::cli-driver is red (exit $driver): see its first red step above"; red=1
fi
if [ "$writers" != 0 ]; then
  echo "::error file=checkers/test-records/go.mod::test-records is red (exit $writers): see its first red step above"; red=1
fi
exit "$red"
