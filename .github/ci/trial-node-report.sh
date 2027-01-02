#!/usr/bin/env bash
# A made-up project that declares node-test, on the release this commit would publish: its run line over Node's
# report is green for a fresh report of passing tests, and red where the report is absent, is older than a
# tracked file, or holds a failed test. It approves plugins, so it runs on a hosted runner alone.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard trial-node-report.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/report.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
. .github/ci/pins.sh
pinned_node "$work"

step good 0 - "a fresh report, every test passed"
step absent 1 "is not there as a file" "the report is absent"
step older 1 "is older than" "the report is older than a file git tracks"
step failed 1 "the Node test report holds a failure" "a test in the report failed"
trap 'table || exit 1' EXIT
samples_setup

sample s151 ts code,tests,ts,service,gates,supply service ts-server
folder=$work/s151
jq -cS '.tags += ["mark:node-test"]' "$folder/.gragas/pin.json" >"$work/pin.json"
cp "$work/pin.json" "$folder/.gragas/pin.json"
gg "$folder" preset --apply
mkdir -p "$folder/scripts"
printf "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('adds', () => assert.equal(1 + 1, 2));\n" >"$folder/scripts/add.test.mjs"
echo 'reports/' >>"$folder/.gitignore"
committed "$folder" report
git -C "$folder" branch -f base
ls "$folder/.gragas/presets/conftest"

tests() {
	mkdir -p "$folder/reports"
	(cd "$folder" && node --test --test-reporter=junit --test-reporter-destination=reports/node.xml scripts/*.test.mjs) || true
}
# run <row> <words or ->: the preset's run line, its end code, and the words where it said them.
run() {
	local code=0 key=-
	(cd "$folder" && env PATH="$work/bin:$PATH" sh .gragas/presets/conftest/run.sh) >"$work/run.out" 2>&1 || code=$?
	cat "$work/run.out"
	if [ "$2" != - ] && grep -q -F -- "$2" "$work/run.out"; then key=$2; fi
	got "$1" "$code" "$key"
}

tests
run good -
rm -f "$folder/reports/node.xml"
run absent "is not there as a file"
tests
touch "$folder/scripts/add.test.mjs"
run older "is older than"
sed -i 's/1 + 1, 2/1 + 1, 3/' "$folder/scripts/add.test.mjs"
committed "$folder" failed
tests
run failed "the Node test report holds a failure"
