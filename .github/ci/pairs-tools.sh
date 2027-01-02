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
#
# usage: bash .github/ci/pairs-tools.sh [<part>]
# ci.yml runs the parts side by side, each a job of its own; with no part, all of them run in turn.
#   hook-folder, hook-tag  the push hook over the built release, and over its tag
#   golangci-lint          its pairs, what each preset loads, and the tsc mode files
#   eslint                 every ESLint binding's pair, and the load of our own checker
#   install-pnpm, install-npm, install-npm-override   one row each of the ESLint page's install try
set -eo pipefail
. .github/ci/gragas-tries-lib.sh
guard pairs-tools.sh
parts=(hook-folder hook-tag golangci-lint eslint install-pnpm install-npm install-npm-override)
part=${1:-all}
case " all ${parts[*]} " in
*" $part "*) ;;
*) echo "::error::pairs-tools.sh has no part $part"; exit 1 ;;
esac
# A part that ci.yml does not run would take its rows with it, and every job left would be green.
listed=$(printf '%s, ' "${parts[@]}")
grep -qxF "        part: [${listed%, }]" .github/workflows/ci.yml || {
  echo "::error file=.github/workflows/ci.yml::pairs-tools does not run exactly the parts pairs-tools.sh has"; exit 1
}
# has <part>...: whether this run holds one of those parts.
has() {
  local name
  for name in "$@"; do
    [ "$part" != all ] && [ "$part" != "$name" ] || return 0
  done
  return 1
}
# The push hook and the install try judge a built release: the folder RELEASE_DIR names, and where it names
# none, one release.sh builds here. Nothing is tagged or published, and the build reads no secret.
release=${RELEASE_DIR:-}
if [ -z "$release" ] && has hook-folder hook-tag install-pnpm install-npm install-npm-override; then
  release=$(mktemp -d "${RUNNER_TEMP:?}/pairs-release.XXXXXX")/release
  # The same release, tagged in a bare repository, is what the install try below reads.
  tagged=$(dirname "$release")/tagged
  TAG_INTO=$tagged bash .github/ci/release.sh folder "$release"
fi
# The push hook's whole judgement of that release, as built, beside its planted cases.
if has hook-folder; then sh gate/pre-push-test.sh "$release"; fi
# And of the tag gragas itself made for it, where one was made above: the tree, the modes and the messages a release
# push would hand the hook.
if has hook-tag; then
  if [ -n "${tagged:-}" ] && [ -d "$tagged" ]; then
    sh gate/pre-push-test.sh "$tagged" "v$(jq -r .version "$release/rulebook.json")"
  else
    echo "::notice::no release was tagged here, so the push hook judged no tag"
  fi
fi
case $part in hook-*) exit 0 ;; esac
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
failed=0
if has golangci-lint eslint; then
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
  # go-cli is the Go sample's source, so go-daemon is copied from it.
  if has golangci-lint; then
    sample go-cli go code,tests,go,cli,gates,supply,arch,store,daemon,service cli,daemon,service
  fi
  sample ts-server ts code,tests,ts,cli,service,web,react,astro,gates,supply,arch cli,service,web-app,site
  # The layer rows are in a preset only where the layers are named: here as the pair of arch.layers.1 lies.
  name_places "$work/ts-server" '{"views":["src/views/**"],"routes":["src/routes/**"],"layers":{"core":["internal/core/**"],"domain":["internal/model/**"]},"rendering":["internal/ui/**"]}' 2>&1 | tee "$work/ts-server.places"
  # arch.layers.1 has the preset import a resolver that the ESLint page installs by a command of its own. gragas has
  # to ask for it here, and to stop asking once that command ran; ESLint then loads the project's own config.
  if has eslint; then
    if ! grep -q -F 'needs the package eslint-import-resolver-typescript,' <<<"$(tr -s '[:space:]' ' ' <"$work/ts-server.places")"; then
      echo "::error::gragas did not ask for eslint-import-resolver-typescript where the layers were named"
      exit 1
    fi
    line=$(bash .github/ci/eslint-page.sh layers npm)
    read -r -a words <<<"$line"
    [ "${words[0]:-}" = npm ] || { echo "::error file=docs/tools/eslint.md::no npm command for the layers"; exit 1; }
    (cd "$work/ts-server" && "${words[@]}" --ignore-scripts --no-audit --no-fund)
  fi
  every_library ts-server 2>&1 | tee "$work/ts-server.libraries"
  if has eslint; then
    if grep -q -F eslint-import-resolver-typescript "$work/ts-server.libraries"; then
      echo "::error::gragas still names eslint-import-resolver-typescript after the page's command installed it"
      exit 1
    fi
    (cd "$work/ts-server" && node_modules/.bin/eslint --print-config src/server.ts >/dev/null)
    echo "ESLint loads the ts-server's config with the resolver the page's command installed"
  fi
  if has golangci-lint; then
    sample go-daemon go code,tests,go,gates,supply,arch,store,daemon,service daemon,service go-cli
    # The Go library pairs run on a sample of their own, so the others run without the libraries.
    sample go-libs go code,tests,go,cli,gates,supply,arch,store,daemon,service cli,daemon,service go-cli
    every_library go-libs
  fi
)
go_built=$work/go-cli/.gragas/presets
daemon_built=$work/go-daemon/.gragas/presets
libs_built=$work/go-libs/.gragas/presets
ts_built=$work/ts-server/.gragas/presets
wanted=("$ts_built/eslint/eslint.config.mjs" "$ts_built/tsc/tsconfig.json")
if has golangci-lint; then wanted+=("$go_built/golangci-lint/.golangci.yml" "$daemon_built/golangci-lint/.golangci.yml" "$libs_built/golangci-lint/.golangci.yml"); fi
for built in "${wanted[@]}"; do
  if [ ! -f "$built" ]; then
    echo "::error::$built is not there, so no pair can run"; exit 1
  fi
done
work=$(mktemp -d "${RUNNER_TEMP:?}/pairs.XXXXXX")

# golangci-lint, from its release.
if has golangci-lint; then
  golangci_lint "$work"
  lint=$work/golangci-lint
fi

# ESLint and its plugins, from the lock file.
mkdir "$work/node"
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json .github/ci/pairs-tools/eslint.mjs .github/ci/pairs-tools/loaded.mjs "$work/node/"
# The preset imports its plugins itself, so it is loaded from beside them.
cp "$ts_built/eslint/eslint.config.mjs" "$work/node/"
npm ci --prefix "$work/node" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
# The preset imports the rulebook's own checker through the rulebook's package. It is built as a release holds it
# and set beside the other packages, after npm ci, which empties node_modules.
bash .github/ci/checkers-build.sh "$work/node-checkers"
mkdir "$work/node/node_modules/gragas-rules"
cp package.json "$work/node/node_modules/gragas-rules/"
cp -R "$work/node-checkers" "$work/node/node_modules/gragas-rules/checkers"

echo "commit $(git rev-parse HEAD)"
if has golangci-lint; then echo "golangci-lint $lint_version"; fi
echo "node $(node --version), eslint $(node -p "require('$work/node/node_modules/eslint/package.json').version")," \
  "eslint-plugin-react $(node -p "require('$work/node/node_modules/eslint-plugin-react/package.json').version")," \
  "eslint-plugin-i18next $(node -p "require('$work/node/node_modules/eslint-plugin-i18next/package.json').version")"
fi
ran=0

# go_pair <rule> <pair> <pair_path> <linter> <expected message>: the Go sample's built config, that linter alone, over a
# module that holds one side of the pair at its pair_path. A library rule runs on the sample with the libraries chosen.
go_pair() {
  has golangci-lint || return 0
  local rule=$1 pair=$2 path=$3 linter=$4 expected=$5 side dir built=$go_built
  case $rule in go.libraries.*) built=$libs_built ;; esac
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
    cp "$built/golangci-lint/.golangci.yml" "$dir/.golangci.yml"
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
  has golangci-lint || return 0
  local dir=$work/go/root-main code=0 file fn
  echo "a root main.go, golangci-lint forbidigo"
  mkdir -p "$dir"
  printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
  cp "$go_built/golangci-lint/.golangci.yml" "$dir/.golangci.yml"
  for file in main helper; do
    fn=$file
    {
      printf 'package main\n\nimport (\n\t"context"\n\t"fmt"\n\t"log"\n\t"os"\n)\n\n'
      printf 'func %s() {\n' "$fn"
      printf '\tctx := context.Background()\n'
      printf '\tif os.Getenv("LEDGER_HOME") == "" {\n\t\tlog.Fatal("no home")\n\t}\n'
      printf '\tif ctx.Err() != nil {\n\t\tpanic("ended")\n\t}\n'
      printf '\tfmt.Println("done")\n'
      printf '\tos.Exit(1)\n}\n'
    } >"$dir/$file.go"
  done
  if ! git init --quiet "$dir"; then
    echo "  NO REPOSITORY"; failed=1; return
  fi
  (cd "$dir" && GOTOOLCHAIN=local GOWORK=off GOLANGCI_LINT_CACHE="$work/lint-cache" \
    "$lint" run --config .golangci.yml --enable-only forbidigo --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
  if [ "$code" = 1 ] && jq -e '.Issues as $all
    | ($all | all(.Pos.Filename == "helper.go"))
    and (["go.errors.3", "go.errors.4", "go.concurrency.1", "cli.config.3", "cli.errors.3"]
      | all(. as $rule | $all | any(.Text | contains($rule))))' "$dir/out.json" >/dev/null; then
    echo "  main.go clean, helper.go red for each rule"
  else
    echo "  NOT AS EXPECTED, exit $code"; cat "$dir/out.txt"; [ ! -f "$dir/out.json" ] || cat "$dir/out.json"; failed=1
  fi
  ran=$((ran + 1))
}

# go_cap_pair <rule> <pair>: the sides are golangci-lint configs. Each lints a file with 51 findings; the bad config
# keeps the default cap and must report fewer of them, the good one all.
go_cap_pair() {
  has golangci-lint || return 0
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
given=$(grep -cE '^go_((cap_|project_)?pair |root_main$)' "$0")
tally() {
  local code=$?
  echo "golangci-lint pairs: $ran of $given ran"
  if [ "$ran" != "$given" ] && [ "$code" = 0 ]; then exit 1; fi
}
if has golangci-lint; then trap tally EXIT; fi

go_pair arch.ports.11 1 internal/ledger/ledger.go depguard "arch.ports.11: "
go_pair arch.shared.7 1 internal/ledger/ledger.go depguard "arch.shared.7: "
go_pair cli.look.1 1 internal/ledger/ledger.go depguard "cli.look.1: "
go_pair code.idioms.2 2 internal/ledger/ledger.go exptostd "golang.org/x/exp/slices"
go_pair tests.doubles.2 1 internal/ledger/ledger_test.go depguard "tests.doubles.2: "
go_pair tests.journeys.2 1 internal/store/store_test.go depguard "tests.journeys.2: "
go_pair go.layout.3 1 go.mod gomoddirectives "local replacement are not allowed"
go_pair go.concurrency.4 1 internal/host/stop/stop.go forbidigo "go.concurrency.4: no syscall name"
go_pair go.style.5 2 internal/ledger/ledger_test.go depguard "github.com/stretchr/testify/assert"
go_pair go.libraries.1 1 internal/ledger/ledger.go depguard "go.libraries.1: "
go_pair go.libraries.2 1 internal/ledger/ledger.go depguard "go.libraries.2: "
go_pair go.libraries.3 1 internal/ledger/ledger.go depguard "go.libraries.3: "
go_pair go.libraries.4 1 internal/ledger/ledger.go depguard "go.libraries.4: "
go_pair go.libraries.5 1 internal/ledger/ledger.go depguard "go.libraries.5: "
go_pair go.libraries.8 1 internal/ledger/ledger.go depguard "go.libraries.8: "
go_pair go.libraries.10 1 internal/ledger/ledger.go depguard "go.libraries.10: "
go_pair go.libraries.11 1 internal/ledger/ledger.go depguard "go.libraries.11: "
go_pair go.libraries.12 1 internal/ledger/ledger.go depguard "go.libraries.12: "
go_pair go.libraries.13 1 internal/ledger/ledger.go depguard "go.libraries.13: "
go_pair go.libraries.14 1 internal/ledger/ledger.go depguard "go.libraries.14: "
go_pair go.libraries.18 1 internal/ledger/ledger.go depguard "go.libraries.18: "
go_pair go.libraries.21 1 internal/ledger/ledger.go depguard "go.libraries.21: "
go_pair go.libraries.24 1 internal/ledger/ledger.go forbidigo "no syscall name"
go_pair go.libraries.25 1 internal/ledger/ledger.go depguard "go.libraries.25: "
go_pair go.libraries.27 1 internal/ledger/ledger.go depguard "go.libraries.27: "
go_pair go.libraries.28 1 internal/ledger/ledger.go depguard "go.libraries.28: "
go_pair go.libraries.29 1 internal/ledger/ledger.go depguard "go.libraries.29: "
go_pair go.libraries.30 1 internal/ledger/ledger.go depguard "go.libraries.30: "
go_pair go.libraries.31 1 internal/ledger/ledger.go depguard "go.libraries.31: "
go_pair go.libraries.32 1 internal/ledger/ledger.go depguard "go.libraries.32: "
go_pair go.libraries.34 1 internal/ledger/ledger.go depguard "go.libraries.34: "
go_pair go.libraries.35 1 internal/ledger/ledger.go depguard "go.libraries.35: "
go_pair go.libraries.37 1 internal/ledger/ledger.go depguard "go.libraries.37: "
go_pair go.libraries.51 1 internal/ledger/ledger.go depguard "go.libraries.51: "
go_pair tests.admission.5 1 internal/ledger/ledger_test.go forbidigo "tests.admission.5: a skip needs"
# No binding names tests.admission.5 pair 11: the line below is what runs it.
go_pair tests.admission.5 11 internal/ledger/ledger_test.go forbidigo "tests.admission.5: a skip needs"
go_pair tests.runners.4 1 internal/ledger/ledger_test.go paralleltest "missing the call to method parallel"
go_pair tests.runners.4 2 internal/ledger/ledger_test.go tparallel "subtests should call t.Parallel"
go_pair go.style.4 3 internal/ledger/ledger.go contextcheck 'context'
go_pair go.concurrency.1 2 internal/ledger/ledger.go contextcheck 'context'
go_pair code.size.4 1 internal/ledger/ledger.go revive "maximum number of arguments per function exceeded"
go_pair service.config.1 2 internal/ledger/ledger.go forbidigo "read the environment in the config package"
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

# Every ESLint binding's pair, taken from the rulebook.
if has eslint; then
  node "$work/node/eslint.mjs" "$work/node/eslint.config.mjs" "$work/eslint" "$PWD" || failed=1
fi

if has golangci-lint; then
  # What each preset loads against what the book binds for its tool, as each tool prints its own config.
  "$lint" linters --config "$go_built/golangci-lint/.golangci.yml" --json >"$work/linters.json" || failed=1
  "$lint" linters --config "$daemon_built/golangci-lint/.golangci.yml" --json >"$work/linters-daemon.json" || failed=1
  node "$work/node/loaded.mjs" "$work/node/eslint.config.mjs" "$PWD" "$work/linters.json" "$work/linters-daemon.json" || failed=1

  # Each tsc module mode's file, compiled against the sample's built strict core by the typescript the ESLint checker
  # locks.
  npm ci --prefix checkers/eslint-plugin --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
  TSC_PRESET_DIR=$ts_built/tsc node --test held/tsc/test/modes.test.mjs || failed=1
fi

# The page's install commands on the release built above, with pnpm and npm. Where nothing changed since the
# last release, release.sh builds and tags none, and there is nothing new to try.
rows=()
if has install-pnpm; then rows+=(pnpm); fi
if has install-npm; then rows+=(npm); fi
if has install-npm-override; then rows+=(npm_override); fi
if [ "${#rows[@]}" != 0 ]; then
  if [ -n "${tagged:-}" ] && [ -d "$tagged" ]; then
    bash .github/ci/eslint-install-try.sh "$tagged" "$(jq -r .version "$release/rulebook.json")" "${rows[@]}" || failed=1
  else
    echo "::notice::no release was tagged here, so the install try did not run"
  fi
fi

# ESLint loads one of our own checks from an installed release, of a rulebook made for this try alone.
if has eslint; then bash .github/ci/checker-load-try.sh || failed=1; fi

exit "$failed"
