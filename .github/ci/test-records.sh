#!/usr/bin/env bash
# Makes the recorded runs of the test-records writers' example pairs: each side's own row is run on a copy of it, and
# the record is written below $RUNNER_TEMP/records. A side that has a history.sh, or a golden
# that is read from HEAD, gets a repository of its own. A throwaway workflow on a trial branch runs it: the tree that
# is released holds none. On a hosted runner alone.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "test-records: runs on a hosted runner alone" >&2; exit 2; }
root=$PWD
bin=$RUNNER_TEMP/test-records-bin
mkdir -p "$bin"
(cd checkers/test-records && go build -o "$bin/" ./cmd/...)
export PATH="$bin:$PATH" RECORD_COMMIT=$GITHUB_SHA

failed=0
for side in checkers/test-records/testdata/rules/*/pairs/1/{good,bad}; do
  to=${side#checkers/test-records/testdata/rules/}
  work=$(mktemp -d "$RUNNER_TEMP/side.XXXXXX")
  cp -R "$root/$side/." "$work"
  # Not tested by the if itself: that would switch set -e off inside the brackets.
  set +e
  (
    set -e
    cd "$work"
    if [ -f history.sh ]; then
      sh history.sh
    else
      git init -q
      git add .
      git -c user.name=example -c user.email=example@example.invalid commit -q -m 'the side'
    fi
    read -r -a command < <(jq -r '.checks[0].command' .gragas/checks.json)
    "${command[@]}"
  )
  status=$?
  set -e
  if [ "$status" -ne 0 ]; then
    echo "::error::$to: its writer made no record"
    failed=1
    continue
  fi
  mkdir -p "$RUNNER_TEMP/records/$to/.gragas"
  cp -R "$work/.gragas/runs" "$RUNNER_TEMP/records/$to/.gragas/runs"
  # An example's run names no tree: gragas refuses one that does.
  for run in "$RUNNER_TEMP/records/$to"/.gragas/runs/*/run.json; do
    jq -c 'del(.tree)' "$run" >"$run.new"
    mv "$run.new" "$run"
  done
  echo "== $to"
  cat "$work"/.gragas/runs/*/record.jsonl
done
exit "$failed"
