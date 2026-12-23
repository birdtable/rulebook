#!/usr/bin/env bash
# A trial, not for main: one rule with one case, then a group of five, proven without --json, so the count of cases and the progress
# are printed, with a time on each step. The argument is the gragas version to prove with: the one
# tools.yaml pins (which prepare.sh put on PATH), or 0.3.0, fetched here by the pin main held for it.
set -eo pipefail
. .github/ci/prove.sh
want=${1:?the gragas version}

at=$SECONDS
step() {
  echo "=== $((SECONDS - at))s: $* ($(date -u +%T))"
  at=$SECONDS
}

work=$(mktemp -d "${RUNNER_TEMP:?}/trial.XXXXXX")
if [ "$(gragas version | awk 'NR==1 {print $2}')" != "v$want" ]; then
  [ "$want" = 0.3.0 ]
  mkdir "$work/pin"
  echo 'gragas: {version: 0.3.0, linux_amd64: "sha256:ea4e8cb4e5e1ab8c59bbb1e49d6bbd40ecb0c7f30b0f45cf410a6eece86e5968"}' >"$work/pin/tools.yaml"
  script=$PWD/.github/ci/gragas-release.sh
  (cd "$work/pin" && bash "$script" "$work/gragas")
  PATH=$work/gragas:$PATH
  step "fetched gragas 0.3.0"
  jq -r '.plugins[] | "\(.name)@\(.version) \(.digest)"' plugins/lock.json | while read -r ref digest; do
    gragas plugin approve "$ref" --digest "$digest" --apply </dev/null
  done
  step "approved the plugins with 0.3.0"
fi
gragas version

cp .github/ci/prove-tools/package.json .github/ci/prove-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
bin=$work/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
read -r _ version < <("$bin" --version)
name_tool ast-grep "$version" "$bin"
step "fetched ast-grep $version"

git log -1 --format='commit %H'
echo "refs $(git for-each-ref | wc -l), tracked files $(git ls-files | wc -l), shallow $(git rev-parse --is-shallow-repository)"

# prove <limit> <rules>: one prove without --json, each line with the seconds since it started, then what the
# run wrote down about its own steps. A cut or a failure here doesn't stop the next one.
code=0
prove() {
  local limit=$1 rc=0
  shift
  : >"$work/mark"
  at=$SECONDS
  timeout -k 10s "$limit" gragas prove "$@" --level isolated --apply 2>&1 |
    while IFS= read -r line; do printf '[%ss] %s\n' "$((SECONDS - at))" "$line"; done || rc=$?
  step "prove $*, exit $rc"
  find . "$HOME/.config/gragas" "$HOME/.local/state" "$HOME/.cache" -type f -path '*journal*' -newer "$work/mark" 2>/dev/null |
    while IFS= read -r f; do
      echo "--- $f ($(wc -l <"$f") lines)"
      head -c 40000 "$f"
    done || true
  step "printed the journal"
  [ "$rc" = 0 ] || code=$rc
}

prove 12m aws.iam.6
# The first group of five that was cut, the rule above among them.
prove 11m arch.ports.6 aws.iam.6 cli.commands.9 code.comments.2 dynamodb.keys.1
exit "$code"
