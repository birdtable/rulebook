#!/usr/bin/env bash
# Example pairs through their real tools: each bad file is red, by golangci-lint with the expected message and by
# ESLint with its binding's rule alone, and each good file is clean. The pairs are rulebook/pairs/. It runs the tools itself, for the pairs gragas prove has not been shown
# to run: the golangci-lint pairs named below, and every ESLint binding's pair, which pairs-tools/eslint.mjs
# reads from the rulebook. The ESLint packages come from the lock
# file in pairs-tools/ with no install script run, and golangci-lint from its release, checked against the
# sha256 tools.yaml pins. Run from the repository's root by ci.yml, on the go and node tools.yaml pins, which it
# sets up itself: the job it runs in sets up neither.
# The linter files are the ones gragas builds for a sample project, which takes approving its plugins, so this
# runs on a GitHub-hosted runner alone.
set -eo pipefail
. .github/ci/gragas-tries-lib.sh
guard pairs-tools.sh
# The push hook and the install try judge a built release: the folder RELEASE_DIR names, and where it names
# none, one release.sh builds here. Nothing is tagged or published, and the build reads no secret.
release=${RELEASE_DIR:-}
if [ -z "$release" ]; then
  release=$(mktemp -d "${RUNNER_TEMP:?}/pairs-release.XXXXXX")/release
  # The same release, tagged in a bare repository, is what the install try below reads.
  tagged=$(dirname "$release")/tagged
  TAG_INTO=$tagged bash .github/ci/release.sh folder "$release"
fi
# The push hook's whole judgement of that release, as built, beside its planted cases.
sh gate/pre-push-test.sh "$release"
# And of the tag gragas itself made for it, where one was made above: the tree, the modes and the messages a release
# push would hand the hook.
if [ -n "${tagged:-}" ] && [ -d "$tagged" ]; then
  sh gate/pre-push-test.sh "$tagged" "v$(jq -r .version "$release/rulebook.json")"
fi
. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
tools=$(mktemp -d "${RUNNER_TEMP:?}/pairs-tools.XXXXXX")
pinned_node "$tools"
root=$(GOTOOLCHAIN="go$(pin go)" go env GOROOT)
export PATH="$root/bin:$PATH" GOTOOLCHAIN=local
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
want=$(pin go)
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
# The projects whose built files are judged: samples of .github/ci/samples/, set up with every part that binds a
# rule to a tool of their language. The pairs run on the first two. The third is the Go sample again, as a daemon and
# no cli: an exemption for cli takes a rule out of a cli's built file, so only its linter list is read.
work=$(mktemp -d "${RUNNER_TEMP:?}/pairs-samples.XXXXXX")
(
  set -eu
  root=$PWD
  # gragas is built by the Go its own module asks for.
  export GOTOOLCHAIN=auto
  . .github/ci/gragas-project.sh
  . .github/ci/samples-lib.sh
  samples_setup
  sample go-cli go code,tests,go,cli,gates,supply,arch,store,daemon,service cli,daemon,service
  sample ts-server ts code,tests,ts,service,web,react,astro,gates,supply,arch service,web-app,site
  sample go-daemon go code,tests,go,gates,supply,arch,store,daemon,service daemon,service go-cli
)
go_built=$work/go-cli/.gragas/presets
daemon_built=$work/go-daemon/.gragas/presets
ts_built=$work/ts-server/.gragas/presets
for built in "$go_built/golangci-lint/.golangci.yml" "$daemon_built/golangci-lint/.golangci.yml" "$ts_built/eslint/eslint.config.mjs" "$ts_built/tsc/tsconfig.json"; do
  if [ ! -f "$built" ]; then
    echo "::error::$built is not there, so no pair can run"; exit 1
  fi
done
work=$(mktemp -d "${RUNNER_TEMP:?}/pairs.XXXXXX")
failed=0
ran=0

# golangci-lint, from its release.
golangci_lint "$work"
lint=$work/golangci-lint

# ESLint and its plugins, from the lock file.
mkdir "$work/node"
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json .github/ci/pairs-tools/eslint.mjs .github/ci/pairs-tools/loaded.mjs "$work/node/"
# The preset imports its plugins itself, so it is loaded from beside them.
cp "$ts_built/eslint/eslint.config.mjs" "$work/node/"
npm ci --prefix "$work/node" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/

echo "commit $(git rev-parse HEAD)"
echo "golangci-lint $lint_version"
echo "node $(node --version), eslint $(node -p "require('$work/node/node_modules/eslint/package.json').version")," \
  "eslint-plugin-react $(node -p "require('$work/node/node_modules/eslint-plugin-react/package.json').version")," \
  "eslint-plugin-i18next $(node -p "require('$work/node/node_modules/eslint-plugin-i18next/package.json').version")"

# go_pair <rule> <pair> <pair_path> <linter> <expected message>: the Go sample's built config, that linter alone, over a
# module that holds one side of the pair at its pair_path.
go_pair() {
  local rule=$1 pair=$2 path=$3 linter=$4 expected=$5 side dir
  echo "$rule pair $pair, golangci-lint $linter"
  for side in bad good; do
    dir=$work/go/$rule/$pair/$side
    mkdir -p "$dir/$(dirname "$path")"
    printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
    # A side that is a folder is a module of its own, with its go.mod and stand-ins; a file lies at path.
    local from=rulebook/pairs/$rule/$pair/$side to=$dir/$path
    if [ -d "$from" ]; then from=$from/. to=$dir; else from=$from.go; fi
    if ! cp -R "$from" "$to"; then
      echo "  $side: NO PAIR FILE"; failed=1; return
    fi
    # After the side, so that no side brings a config of its own.
    cp "$go_built/golangci-lint/.golangci.yml" "$dir/.golangci.yml"
    # The preset counts its paths from the git root, so each side is a repository of its own.
    if ! git init --quiet "$dir"; then
      echo "  $side: NO REPOSITORY"; failed=1; return
    fi
    lint_side "$dir" "$side" "$linter" "$expected"
  done
  ran=$((ran + 1))
}

# lint_side <module folder> <bad|good> <linter, or several with commas> <expected message>
lint_side() {
  local dir=$1 side=$2 linter=$3 expected=$4 code=0 found
  (cd "$dir" && GOTOOLCHAIN=local GOWORK=off GOLANGCI_LINT_CACHE="$work/lint-cache" \
    "$lint" run --config .golangci.yml --enable-only "$linter" --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
  if ! jq -es 'length == 1' "$dir/out.json" >/dev/null 2>&1; then
    echo "  $side: NO REPORT, exit $code"; cat "$dir/out.txt"; failed=1; return
  fi
  found=$(jq -r '.Issues // [] | map("\(.FromLinter) at \(.Pos.Filename):\(.Pos.Line): \(.Text)") | join(" | ")' "$dir/out.json") || {
    echo "  $side: NO REPORT, exit $code"; cat "$dir/out.json"; failed=1; return
  }
  if [ "$side" = bad ]; then
    if [ "$code" = 1 ] && jq -e --arg linter "$linter" --arg want "$expected" '.Issues // [] | length > 0 and all((.FromLinter as $from | $linter | split(",") | index($from)) and (.Text | contains($want)))' "$dir/out.json" >/dev/null; then
      echo "  bad:  red $found"
    else
      echo "  bad:  NOT AS EXPECTED, exit $code: ${found:-no issue}"; cat "$dir/out.txt"; failed=1
    fi
  elif [ "$code" = 0 ] && [ -z "$found" ]; then
    echo "  good: clean"
  else
    echo "  good: NOT CLEAN, exit $code: ${found:-no issue}"; cat "$dir/out.txt"; failed=1
  fi
}

# go_root_main: what a main.go at the git root may do that a file beside it may not. Both hold the same calls, so a
# finding in main.go is an exception that is gone, and a rule with none in helper.go is one the exception widened.
go_root_main() {
  local dir=$work/go/root-main code=0 file fn
  echo "a root main.go, golangci-lint forbidigo and depguard"
  mkdir -p "$dir"
  printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
  cp "$go_built/golangci-lint/.golangci.yml" "$dir/.golangci.yml"
  for file in main helper; do
    fn=$file
    {
      printf 'package main\n\nimport (\n\t"context"\n\t"flag"\n\t"fmt"\n\t"log"\n\t"os"\n)\n\n'
      printf 'func %s() {\n' "$fn"
      printf '\tname := flag.String("name", "", "")\n'
      printf '\tflag.Parse()\n'
      printf '\tctx := context.Background()\n'
      printf '\tif os.Getenv("LEDGER_HOME") == "" {\n\t\tlog.Fatal("no home")\n\t}\n'
      printf '\tif ctx.Err() != nil {\n\t\tpanic("ended")\n\t}\n'
      printf '\tfmt.Println(*name)\n'
      printf '\tos.Exit(1)\n}\n'
    } >"$dir/$file.go"
  done
  if ! git init --quiet "$dir"; then
    echo "  NO REPOSITORY"; failed=1; return
  fi
  (cd "$dir" && GOTOOLCHAIN=local GOWORK=off GOLANGCI_LINT_CACHE="$work/lint-cache" \
    "$lint" run --config .golangci.yml --enable-only forbidigo,depguard --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
  if [ "$code" = 1 ] && jq -e '.Issues as $all
    | ($all | all(.Pos.Filename == "helper.go"))
    and (["go.errors.3", "go.errors.4", "go.concurrency.1", "cli.config.3", "cli.config.7", "cli.errors.3"]
      | all(. as $rule | $all | any(.Text | contains($rule))))' "$dir/out.json" >/dev/null; then
    echo "  main.go clean, helper.go red for each rule"
  else
    echo "  NOT AS EXPECTED, exit $code"; cat "$dir/out.txt"; [ ! -f "$dir/out.json" ] || cat "$dir/out.json"; failed=1
  fi
  ran=$((ran + 1))
}

# go_test_flags: a test file may define flags of its own; the same import in the file beside it is refused.
go_test_flags() {
  local dir=$work/go/test-flags code=0
  echo "a test file's own flags, golangci-lint depguard"
  mkdir -p "$dir/internal/ledger"
  printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
  cp "$go_built/golangci-lint/.golangci.yml" "$dir/.golangci.yml"
  printf 'package ledger\n\nimport "flag"\n\nvar Name = flag.String("name", "", "")\n' >"$dir/internal/ledger/ledger.go"
  printf 'package ledger\n\nimport (\n\t"flag"\n\t"testing"\n)\n\nvar update = flag.Bool("update", false, "")\n\nfunc TestName(t *testing.T) { t.Log(*update, *Name) }\n' >"$dir/internal/ledger/ledger_test.go"
  if ! git init --quiet "$dir"; then
    echo "  NO REPOSITORY"; failed=1; return
  fi
  (cd "$dir" && GOTOOLCHAIN=local GOWORK=off GOLANGCI_LINT_CACHE="$work/lint-cache" \
    "$lint" run --config .golangci.yml --enable-only depguard --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
  if [ "$code" = 1 ] && jq -e '.Issues | length == 1 and (.[0] | .Pos.Filename == "internal/ledger/ledger.go" and (.Text | contains("cli.config.7")))' "$dir/out.json" >/dev/null; then
    echo "  ledger_test.go clean, ledger.go red"
  else
    echo "  NOT AS EXPECTED, exit $code"; cat "$dir/out.txt"; [ ! -f "$dir/out.json" ] || cat "$dir/out.json"; failed=1
  fi
  ran=$((ran + 1))
}

# go_cap_pair <rule> <pair>: the sides are golangci-lint configs. Each lints a file with 51 findings; the bad config
# keeps the default cap and must report fewer of them, the good one all.
go_cap_pair() {
  local rule=$1 pair=$2 side dir n code found want_found
  echo "$rule pair $pair, golangci-lint issue cap"
  for side in bad good; do
    dir=$work/go/$rule/$pair/$side
    mkdir -p "$dir/internal/ledger"
    printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
    if ! cp "rulebook/pairs/$rule/$pair/$side.yml" "$dir/.golangci.yml"; then
      echo "  $side: NO PAIR FILE"; failed=1; return
    fi
    {
      printf 'package ledger\n\n// Post panics 51 times over.\nfunc Post(n int) {\n'
      for n in $(seq 51); do printf '\tif n == %s {\n\t\tpanic("n")\n\t}\n' "$n"; done
      printf '}\n'
    } >"$dir/internal/ledger/ledger.go"
    code=0
    (cd "$dir" && GOTOOLCHAIN=local GOWORK=off GOLANGCI_LINT_CACHE="$work/lint-cache" \
      "$lint" run --config .golangci.yml --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
    if ! jq -es 'length == 1' "$dir/out.json" >/dev/null 2>&1; then
      echo "  $side: NO REPORT, exit $code"; cat "$dir/out.txt"; failed=1; continue
    fi
    found=$(jq -r '.Issues // [] | length' "$dir/out.json")
    want_found=51
    if [ "$side" = bad ]; then want_found=50; fi
    if [ "$code" = 1 ] && [ "$found" = "$want_found" ]; then
      echo "  $side: $found of 51 reported"
    else
      echo "  $side: NOT AS EXPECTED, exit $code: $found of 51 reported"; cat "$dir/out.txt"; failed=1
    fi
  done
  ran=$((ran + 1))
}

# The last line counts the golangci-lint pairs that ran to their end against those named below, however the script
# ends: a pair that stops it would hide every pair after it.
given=$(grep -cE '^go_((cap_|project_)?pair |root_main$|test_flags$)' "$0")
tally() {
  local code=$?
  echo "golangci-lint pairs: $ran of $given ran"
  if [ "$ran" != "$given" ] && [ "$code" = 0 ]; then exit 1; fi
}
trap tally EXIT

go_pair go.concurrency.4 1 internal/host/stop/stop.go forbidigo "go.concurrency.4: no syscall name"
go_pair go.style.5 2 internal/ledger/ledger_test.go depguard "github.com/stretchr/testify/assert"
go_pair tests.admission.5 1 internal/ledger/ledger_test.go forbidigo "tests.admission.5: a skip needs"
# No binding names tests.admission.5 pair 11: the line below is what runs it.
go_pair tests.admission.5 11 internal/ledger/ledger_test.go forbidigo "tests.admission.5: a skip needs"
go_pair tests.runners.4 1 internal/ledger/ledger_test.go paralleltest "missing the call to method parallel"
go_pair tests.runners.4 2 internal/ledger/ledger_test.go tparallel "subtests should call t.Parallel"
go_pair go.style.4 3 internal/ledger/ledger.go contextcheck 'context'
go_pair go.concurrency.1 2 internal/ledger/ledger.go contextcheck 'context'
go_pair code.size.4 1 internal/ledger/ledger.go revive "maximum number of arguments per function exceeded"
go_pair service.config.1 2 internal/ledger/ledger.go forbidigo "read the environment in the config package"
go_pair cli.config.7 1 internal/ledger/ledger.go depguard "cli.config.7: flags are parsed in cmd/ and internal/cli/ only"
go_pair go.concurrency.1 1 internal/ledger/ledger.go forbidigo "go.concurrency.1: take the context from the caller"
go_pair go.concurrency.2 1 internal/ledger/ledger.go revive "WaitGroup"
go_pair go.concurrency.2 2 internal/ledger/ledger.go govet "WaitGroup.Add"
go_pair go.errors.3 1 internal/ledger/ledger.go forbidigo "go.errors.3: panic is for programmer errors"
go_pair go.errors.3 2 internal/ledger/ledger.go errcheck "is not checked"
go_pair supply.scans.6 1 internal/ledger/ledger.go gosec "G404"
# No binding names supply.scans.3 pairs 2 to 4: the lines below are what runs them. A path from a request stands in
# main.go, so that an exception for that file would turn it green here. A nolint is judged with both linters on: the
# good side shows that it quiets gosec.
go_pair supply.scans.3 2 main.go gosec "G703"
go_pair supply.scans.3 3 main.go gosec "G703"
go_pair supply.scans.3 4 main.go gosec,nolintlint "should provide explanation"
go_pair cli.process.2 1 internal/runner/runner.go noctx "os/exec.Command must not be called"
go_pair cli.config.1 1 internal/ledger/ledger.go forbidigo "read the environment in the config package"
go_pair code.comments.6 2 internal/ledger/ledger.go nolintlint "should provide explanation"
go_root_main
go_test_flags

# Every ESLint binding's pair, taken from the rulebook.
node "$work/node/eslint.mjs" "$work/node/eslint.config.mjs" "$work/eslint" "$PWD" || failed=1

# What each preset loads against what the book binds for its tool, as each tool prints its own config.
"$lint" linters --config "$go_built/golangci-lint/.golangci.yml" --json >"$work/linters.json" || failed=1
"$lint" linters --config "$daemon_built/golangci-lint/.golangci.yml" --json >"$work/linters-daemon.json" || failed=1
node "$work/node/loaded.mjs" "$work/node/eslint.config.mjs" "$PWD" "$work/linters.json" "$work/linters-daemon.json" || failed=1

# Each tsc module mode's file, compiled against the sample's built strict core by the typescript the ESLint checker
# locks.
npm ci --prefix checkers/eslint-plugin --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
TSC_PRESET_DIR=$ts_built/tsc node --test held/tsc/test/modes.test.mjs || failed=1

# The page's install commands on the release built above, with pnpm and npm. Where nothing changed since the
# last release, release.sh builds and tags none, and there is nothing new to try.
if [ -n "${tagged:-}" ] && [ -d "$tagged" ]; then
  bash .github/ci/eslint-install-try.sh "$tagged" "$(jq -r .version "$release/rulebook.json")" || failed=1
else
  echo "::notice::no release was tagged here, so the install try did not run"
fi

# ESLint loads one of our own checks from an installed release, of a rulebook made for this try alone.
bash .github/ci/checker-load-try.sh || failed=1

exit "$failed"
