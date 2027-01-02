#!/usr/bin/env bash
# gragas prove for every rule with an actionlint, agnix, conftest or zizmor binding and a pair. Each tool comes from its
# release, checked against the sha256 tools.yaml pins. Run from the repository's root by ci.yml and pairs.yml.
# It calls prepare.sh itself, since in pairs.yml it is an extra check, where nothing else does. Every tool is run, and the script is red if any of them is. Nothing from the event reaches
# this script.
set -eo pipefail
. .github/ci/prove.sh
bash .github/ci/prepare.sh now
PATH="${RUNNER_TEMP:?}/gragas:$PATH"

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
release_tool "$work" actionlint 'https://github.com/rhysd/actionlint/releases/download/v{v}/actionlint_{v}_linux_amd64.tar.gz'
release_tool "$work" agnix 'https://github.com/agent-sh/agnix/releases/download/v{v}/agnix-x86_64-unknown-linux-gnu.tar.gz'
release_tool "$work" conftest 'https://github.com/open-policy-agent/conftest/releases/download/v{v}/conftest_{v}_Linux_x86_64.tar.gz'
release_tool "$work" zizmor 'https://github.com/zizmorcore/zizmor/releases/download/v{v}/zizmor-x86_64-unknown-linux-gnu.tar.gz'

failed=0
for tool in actionlint agnix conftest zizmor; do
  # The lock brings conftest before the first rule that binds it, and prove_tool is red with nothing to prove.
  if [ "$tool" = conftest ] && [ -z "$(provable conftest)" ]; then echo 'conftest: no rule binds it, so nothing is proven'; continue; fi
  set +e
  (set -e; prove_tool "$tool")
  code=$?
  set -e
  [ "$code" = 0 ] || failed=1
done
exit "$failed"
