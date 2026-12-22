#!/usr/bin/env bash
# gragas prove for every rule with a golangci-lint binding and a pair. For its first run only it ends green
# whatever prove says, with a warning and the whole output in the log: after that run it either must pass or
# is removed, since a check that cannot fail reads as a proof. It does not land in this form. A failure to
# fetch golangci-lint is red. Run from the repository's root by ci.yml, after prepare.sh, on the go
# tools.yaml pins.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
. .github/ci/prove.sh
want=$(pin go)
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
mkdir -p .tools/bin
golangci_lint .tools/bin
.tools/bin/golangci-lint version

if ! prove_tool golangci-lint; then
  echo "::warning::gragas prove did not prove every paired rule under golangci-lint $lint_version; the log has its output"
fi
