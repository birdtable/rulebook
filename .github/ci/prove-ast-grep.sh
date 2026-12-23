#!/usr/bin/env bash
# gragas prove for every rule with an ast-grep binding and a pair. ast-grep comes from the lock file in prove-tools/ with no
# install script run: the package's script only puts the platform package's binary in place, and this takes
# that binary itself, whose package npm checks against the lock's digest. Run from the repository's root by
# prove-ast-grep-<part>.sh, one extra check for each sixteenth of the rules, which names this script with its
# part and the count: ci.yml runs those, after prepare.sh, on the node tools.yaml pins. Nothing from the event
# reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
whole_parts prove-ast-grep "${2:?the count of parts}"
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
bin=$work/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
read -r _ version < <("$bin" --version)
echo "ast-grep $version"
name_tool ast-grep "$version" "$bin"

prove_tool ast-grep "${1:?the part}" "${2:?the count of parts}"
