#!/usr/bin/env bash
# Example pairs through their real tools: each bad file is red with the expected message, each good file is
# clean. The pairs are rulebook/pairs/, and each rule's options are the generated preset's entry. It runs the
# tools itself, for the pairs gragas prove has not been shown to run. The ESLint packages come from the lock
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
  local rule=$1 pair=$2 path=$3 linter=$4 expected=$5 side dir code found
  echo "$rule pair $pair, golangci-lint $linter"
  for side in bad good; do
    dir=$work/go/$rule/$pair/$side
    mkdir -p "$dir/$(dirname "$path")"
    printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
    cp presets/golangci-lint/.golangci.yml "$dir/.golangci.yml"
    cp "rulebook/pairs/$rule/$pair/$side.go" "$dir/$path"
    code=0
    (cd "$dir" && GOTOOLCHAIN=local GOWORK=off GOLANGCI_LINT_CACHE="$work/lint-cache" \
      "$lint" run --config .golangci.yml --enable-only "$linter" --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
    if [ ! -s "$dir/out.json" ]; then
      echo "  $side: NO REPORT, exit $code"; cat "$dir/out.txt"; failed=1; continue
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
  done
}

# eslint_pair <rule> <pair> <pair_path> <rule key> <expected message>
eslint_pair() {
  local rule=$1 pair=$2 path=$3 key=$4 expected=$5 side
  echo "$rule pair $pair, eslint $key"
  for side in bad good; do
    mkdir -p "$work/eslint/$rule/$side/$(dirname "$path")"
    cp "rulebook/pairs/$rule/$pair/$side.tsx" "$work/eslint/$rule/$side/$path"
    printf '{"compilerOptions": {"strict": true, "jsx": "preserve"}, "include": ["**/*.tsx"]}\n' >"$work/eslint/$rule/$side/tsconfig.json"
  done
  node "$work/node/eslint.mjs" "$work/node/eslint.config.js" "$work/eslint/$rule" "$key" "$path" "$expected" || failed=1
}

go_pair go.concurrency.4 1 internal/host/stop/stop.go forbidigo "go.concurrency.4: no syscall name"
go_pair go.style.5 2 internal/ledger/ledger_test.go depguard "github.com/stretchr/testify/assert"
go_pair tests.admission.5 1 internal/ledger/ledger_test.go forbidigo "tests.admission.5: a skip needs"
go_pair tests.isolation.6 1 internal/ledger/ledger_test.go forbidigo "tests.isolation.6: no sleep in a test"
go_pair tests.runners.4 1 internal/ledger/ledger_test.go paralleltest "missing the call to method parallel"
go_pair tests.runners.4 2 internal/ledger/ledger_test.go tparallel "subtests should call t.Parallel"
go_pair go.style.4 3 internal/ledger/ledger.go contextcheck 'context'
go_pair go.concurrency.1 2 internal/ledger/ledger.go contextcheck 'context'
eslint_pair react.components.4 1 src/Notice.tsx react/forbid-dom-props 'Prop "style" is forbidden on DOM Nodes'
eslint_pair web.content.1 1 src/Empty.tsx i18next/no-literal-string "disallow literal string"
eslint_pair react.lint.2 4 src/index.tsx react/display-name "Component definition is missing display name"
eslint_pair react.lint.2 5 src/index.tsx react/jsx-no-comment-textnodes "should be placed inside braces"
eslint_pair react.lint.2 6 src/index.tsx react/jsx-no-duplicate-props "No duplicate props allowed"
eslint_pair react.lint.2 7 src/index.tsx react/jsx-no-undef "is not defined"
eslint_pair react.lint.2 8 src/index.tsx react/no-children-prop "Do not pass children as props"
eslint_pair react.lint.2 9 src/index.tsx react/no-danger-with-children "Only set one of"
eslint_pair react.lint.2 10 src/index.tsx react/no-deprecated "is deprecated since React"
eslint_pair react.lint.2 11 src/index.tsx react/no-direct-mutation-state "Do not mutate state directly"
eslint_pair react.lint.2 12 src/index.tsx react/no-find-dom-node "Do not use findDOMNode"
eslint_pair react.lint.2 13 src/index.tsx react/no-is-mounted "Do not use isMounted"
eslint_pair react.lint.2 14 src/index.tsx react/no-render-return-value "Do not depend on the return value"
eslint_pair react.lint.2 15 src/index.tsx react/no-string-refs "Using string literals in ref attributes is deprecated"
eslint_pair react.lint.2 16 src/index.tsx react/no-unescaped-entities "can be escaped with"
eslint_pair react.lint.2 17 src/index.tsx react/no-unknown-property "Unknown property"
eslint_pair react.lint.2 18 src/index.tsx react/prop-types "is missing in props validation"
eslint_pair react.lint.2 19 src/index.tsx react/require-render-return "should have a return statement"

exit "$failed"
