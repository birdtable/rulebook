#!/usr/bin/env bash
# Example pairs through their real tools: each bad file is red with the expected message, each good file is
# clean. The pairs are rulebook/pairs/, and each rule's options are the generated preset's entry. It runs the
# tools itself, for the pairs gragas prove has not been shown to run. The ESLint packages come from the lock
# file in pairs-tools/ with no install script run, and golangci-lint from its release, checked against the
# sha256 tools.yaml pins. Run from the repository's root by ci.yml, on the go and node tools.yaml pins.
set -eo pipefail
. .github/ci/pins.sh
root=$PWD
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
want=$(pin go)
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
line=$(sed -n -E 's#^golangci-lint: \{version: ([0-9]+\.[0-9]+\.[0-9]+), linux_amd64: "sha256:([0-9a-f]{64})"\}$#\1 \2#p' tools.yaml)
read -r lint_version lint_sha <<<"$line" || true
if [ -z "$lint_sha" ]; then
  echo "::error file=tools.yaml::no golangci-lint line of the shape the job reads"; exit 1
fi

work=$(mktemp -d "${RUNNER_TEMP:?}/pairs.XXXXXX")
failed=0

# golangci-lint, from its release.
name=golangci-lint-$lint_version-linux-amd64
curl --fail --silent --show-error --location --output "$work/$name.tar.gz" \
  "https://github.com/golangci/golangci-lint/releases/download/v$lint_version/$name.tar.gz"
echo "$lint_sha  $work/$name.tar.gz" | sha256sum --check --quiet
tar -xzf "$work/$name.tar.gz" -C "$work" "$name/golangci-lint"
lint=$work/$name/golangci-lint

# ESLint and its plugins, from the lock file.
mkdir "$work/node"
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json .github/ci/pairs-tools/eslint.mjs "$work/node/"
npm ci --prefix "$work/node" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/

echo "commit $(git rev-parse HEAD)"
echo "golangci-lint $lint_version"
echo "node $(node --version), eslint $(node -p "require('$work/node/node_modules/eslint/package.json').version")," \
  "eslint-plugin-react $(node -p "require('$work/node/node_modules/eslint-plugin-react/package.json').version")," \
  "eslint-plugin-i18next $(node -p "require('$work/node/node_modules/eslint-plugin-i18next/package.json').version")"

# go_pair <rule> <pair> <pair_path> <expected message>: the preset as generated, forbidigo alone, over a
# module that holds one side of the pair at its pair_path. A test file of the ledger pair calls Post, which
# the pair does not define, so the module gets a stub for it; forbidigo reads types.
go_pair() {
  local rule=$1 pair=$2 path=$3 expected=$4 side dir code found
  echo "$rule pair $pair, golangci-lint forbidigo"
  for side in bad good; do
    dir=$work/go/$rule/$side
    mkdir -p "$dir/$(dirname "$path")"
    printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
    cp presets/golangci-lint/.golangci.yml "$dir/.golangci.yml"
    cp "rulebook/pairs/$rule/$pair/$side.go" "$dir/$path"
    if [[ $path == internal/ledger/* ]]; then
      printf 'package ledger\n\n// Post records an amount.\nfunc Post(int) error { return nil }\n' >"$dir/internal/ledger/post.go"
    fi
    code=0
    (cd "$dir" && GOTOOLCHAIN=local GOWORK=off GOLANGCI_LINT_CACHE="$work/lint-cache" \
      "$lint" run --config .golangci.yml --enable-only forbidigo --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
    if [ ! -s "$dir/out.json" ]; then
      echo "  $side: NO REPORT, exit $code"; cat "$dir/out.txt"; failed=1; continue
    fi
    found=$(jq -r '.Issues // [] | map("\(.FromLinter) at \(.Pos.Filename):\(.Pos.Line): \(.Text)") | join(" | ")' "$dir/out.json")
    if [ "$side" = bad ]; then
      if [ "$code" = 1 ] && jq -e --arg want "$expected" '.Issues // [] | length > 0 and all(.FromLinter == "forbidigo" and (.Text | contains($want)))' "$dir/out.json" >/dev/null; then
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
  done
  node "$work/node/eslint.mjs" "$root/presets/eslint/eslint.config.js" "$work/eslint/$rule" "$key" "$path" "$expected" || failed=1
}

go_pair go.concurrency.4 1 internal/host/stop/stop.go "go.concurrency.4: no syscall name"
go_pair tests.admission.5 1 internal/ledger/ledger_test.go "tests.admission.5: a skip needs"
eslint_pair react.components.4 1 src/Notice.tsx react/forbid-dom-props 'Prop "style" is forbidden on DOM Nodes'
eslint_pair web.content.1 1 src/Empty.tsx i18next/no-literal-string "disallow literal string"

exit "$failed"
