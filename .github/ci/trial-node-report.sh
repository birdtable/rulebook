#!/usr/bin/env bash
# A made-up project that declares node-test, on the release this commit would publish: its run line over Node's
# report is green for a fresh report of passing tests, and red where the report is absent, is older than a
# tracked file, or holds a failed test. Vitest's and Playwright's reports are asked for only where the project
# declares their mark: the dependency alone asks for nothing. It approves plugins, so it runs on a hosted runner alone.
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
# Node stands in a folder this job's account alone writes, first on PATH.
mkdir -m 755 "$work/safe"
install -m 755 "$(node -p process.execPath)" "$work/safe/node"
export PATH="$work/safe:$PATH"

step good 0 - "a fresh report, every test passed"
step absent 1 "is not there as a file" "the report is absent"
step older 1 "is older than" "the report is older than a file git tracks"
step failed 1 "the Node test report holds a failure" "a test in the report failed"
step undeclared 0 - "both test tools are dependencies, neither mark is declared, no report of theirs"
step vitest 1 "vitest.json is not there" "vitest-report is declared and its report is absent"
step playwright 1 "playwright.json is not there" "playwright-report is declared and its report is absent"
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

sed -i 's/1 + 1, 3/1 + 1, 2/' "$folder/scripts/add.test.mjs"
jq '.devDependencies += {"vitest": "3.2.4", "@playwright/test": "1.55.0"}' "$folder/package.json" >"$work/package.json"
cp "$work/package.json" "$folder/package.json"
gg "$folder" preset --apply
committed "$folder" dependencies
tests
run undeclared -
# declared <mark>: the project declares node-test and this mark, and writes Node's report alone.
declared() {
	jq -cS --arg mark "mark:$1" '.tags |= map(select(IN("mark:vitest-report", "mark:playwright-report") | not)) + [$mark]' \
		"$folder/.gragas/pin.json" >"$work/pin.json"
	cp "$work/pin.json" "$folder/.gragas/pin.json"
	gg "$folder" preset --apply
	committed "$folder" "$1"
	tests
}
# Each case runs though the one before it failed: its row then says so, and the other is still seen.
set +e
(set -e; declared vitest-report; run vitest "vitest.json is not there")
(set -e; declared playwright-report; run playwright "playwright.json is not there")
set -e
