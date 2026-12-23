#!/usr/bin/env bash
# Example pairs through their real tools: each bad file is red, by golangci-lint with the expected message and by
# ESLint with its binding's rule alone, and each good file is clean. The pairs are rulebook/pairs/. It runs the tools itself, for the pairs gragas prove has not been shown
# to run: the golangci-lint pairs named below, and every ESLint binding's pair, which pairs-tools/eslint.mjs
# reads from the rulebook. The ESLint packages come from the lock
# file in pairs-tools/ with no install script run, and golangci-lint from its release, checked against the
# sha256 tools.yaml pins. Run from the repository's root by ci.yml, on the go and node tools.yaml pins.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
want=$(pin go)
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/pairs.XXXXXX")
failed=0

# golangci-lint, from its release.
golangci_lint "$work"
lint=$work/golangci-lint

# ESLint and its plugins, from the lock file.
mkdir "$work/node"
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json .github/ci/pairs-tools/eslint.mjs "$work/node/"
# The preset imports its plugins itself, so it is loaded from beside them.
cp presets/eslint/eslint.config.js "$work/node/"
npm ci --prefix "$work/node" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/

echo "commit $(git rev-parse HEAD)"
echo "golangci-lint $lint_version"
echo "node $(node --version), eslint $(node -p "require('$work/node/node_modules/eslint/package.json').version")," \
  "eslint-plugin-react $(node -p "require('$work/node/node_modules/eslint-plugin-react/package.json').version")," \
  "eslint-plugin-i18next $(node -p "require('$work/node/node_modules/eslint-plugin-i18next/package.json').version")"

# go_pair <rule> <pair> <pair_path> <linter> <expected message>: the preset as generated, that linter alone, over a
# module that holds one side of the pair at its pair_path.
go_pair() {
  local rule=$1 pair=$2 path=$3 linter=$4 expected=$5 side dir
  echo "$rule pair $pair, golangci-lint $linter"
  for side in bad good; do
    dir=$work/go/$rule/$pair/$side
    mkdir -p "$dir/$(dirname "$path")"
    printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
    cp presets/golangci-lint/.golangci.yml "$dir/.golangci.yml"
    cp "rulebook/pairs/$rule/$pair/$side.go" "$dir/$path"
    lint_side "$dir" "$side" "$linter" "$expected"
  done
}

# lint_side <module folder> <bad|good> <linter> <expected message>
lint_side() {
  local dir=$1 side=$2 linter=$3 expected=$4 code=0 found
  (cd "$dir" && GOTOOLCHAIN=local GOWORK=off GOLANGCI_LINT_CACHE="$work/lint-cache" \
    "$lint" run --config .golangci.yml --enable-only "$linter" --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
  if [ ! -s "$dir/out.json" ]; then
    echo "  $side: NO REPORT, exit $code"; cat "$dir/out.txt"; failed=1; return
  fi
  found=$(jq -r '.Issues // [] | map("\(.FromLinter) at \(.Pos.Filename):\(.Pos.Line): \(.Text)") | join(" | ")' "$dir/out.json")
  if [ "$side" = bad ]; then
    if [ "$code" = 1 ] && jq -e --arg linter "$linter" --arg want "$expected" '.Issues // [] | length > 0 and all(.FromLinter == $linter and (.Text | contains($want)))' "$dir/out.json" >/dev/null; then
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

# go_mod_pair <rule> <pair> <linter> <expected message>: the same for a pair whose sides are go.mod files. The linter
# reports at an import, so each side gets one file that imports every module its go.mod requires, each an empty
# package under vendor/: nothing is fetched.
go_mod_pair() {
  local rule=$1 pair=$2 linter=$3 expected=$4 side dir module version
  echo "$rule pair $pair, golangci-lint $linter"
  for side in bad good; do
    dir=$work/go/$rule/$pair/$side
    mkdir -p "$dir/internal/ledger" "$dir/vendor"
    sed "s/^go .*/go $want/" "rulebook/pairs/$rule/$pair/$side.mod" >"$dir/go.mod"
    cp presets/golangci-lint/.golangci.yml "$dir/.golangci.yml"
    : >"$dir/vendor/modules.txt"
    printf '// Package ledger imports what go.mod requires.\npackage ledger\n\n' >"$dir/internal/ledger/ledger.go"
    while read -r module version; do
      mkdir -p "$dir/vendor/$module"
      printf 'package stub\n' >"$dir/vendor/$module/stub.go"
      printf '# %s %s\n## explicit; go %s\n%s\n' "$module" "$version" "$want" "$module" >>"$dir/vendor/modules.txt"
      printf 'import _ "%s"\n' "$module" >>"$dir/internal/ledger/ledger.go"
    done < <(awk '$1 == "require" && NF == 3 { print $2, $3 }' "$dir/go.mod")
    lint_side "$dir" "$side" "$linter" "$expected"
  done
}

go_mod_pair supply.intake.1 1 gomodguard_v2 "github.com/spf13/cobra"
go_pair go.concurrency.4 1 internal/host/stop/stop.go forbidigo "go.concurrency.4: no syscall name"
go_pair go.style.5 2 internal/ledger/ledger_test.go depguard "github.com/stretchr/testify/assert"
go_pair tests.admission.5 1 internal/ledger/ledger_test.go forbidigo "tests.admission.5: a skip needs"
go_pair tests.isolation.6 1 internal/ledger/ledger_test.go forbidigo "tests.isolation.6: no sleep in a test"
go_pair tests.runners.4 1 internal/ledger/ledger_test.go paralleltest "missing the call to method parallel"
go_pair tests.runners.4 2 internal/ledger/ledger_test.go tparallel "subtests should call t.Parallel"
go_pair go.style.4 3 internal/ledger/ledger.go contextcheck 'context'
go_pair go.concurrency.1 2 internal/ledger/ledger.go contextcheck 'context'
go_pair code.size.4 1 internal/ledger/ledger.go revive "maximum number of arguments per function exceeded"
go_pair service.config.1 2 internal/ledger/ledger.go forbidigo "read the environment in the config package"

# Every ESLint binding's pair, taken from the rulebook.
node "$work/node/eslint.mjs" "$work/node/eslint.config.js" "$work/eslint" "$PWD" || failed=1

exit "$failed"
