#!/usr/bin/env bash
# A trial, never landed: times one plugin's calls in gragas's plugin host under several ways of guarding
# them (.github/ci/trial-host/zz_measure_test.go). It runs no gragas check, approves no plugin, reads no
# secret and changes nothing in gragas. It ends red where a sum or the patch doesn't fit, or an answer
# differs between two ways. Run from the repository's root, on a hosted runner.
set -euo pipefail

commit=e48fe78777e5ccf23e3ddf9999d6a8f6f9b12a67
plugins=aa6f86a3f41a53d95a4decaecefec247147aef2f
wasm_sha=ca7c6c261e97918d9e1ab0c8227db2622cabd8f0cbbdae37cb72433603c6e3d5
files=$PWD/.github/ci/trial-host
src=${RUNNER_TEMP:?}/gragas-src

lscpu | grep 'Model name'
echo "nproc $(nproc)"

git init -q "$src"
git -C "$src" fetch -q --depth 1 https://github.com/birdtable/gragas "$commit"
git -C "$src" checkout -q --detach FETCH_HEAD
git -C "$src" apply "$files/height.patch"
dir=$src/internal/host/plugin
cp "$files/zz_measure_test.go" "$files"/zz-req-*.json "$dir/"

curl -fsSL -o "$dir/zz-eslint.wasm" "https://raw.githubusercontent.com/birdtable/gragas-plugins/$plugins/plugins/eslint/5.2.0/plugin.wasm"
echo "$wasm_sha  $dir/zz-eslint.wasm" | sha256sum -c -

go_want=$(sed -n 's/^go //p' "$src/go.mod")
export GOTOOLCHAIN="go$go_want" GOWORK=off GOFLAGS=-mod=readonly
go -C "$src" version
go -C "$src" test -v -count=1 -timeout 20m -run '^TestZZMeasure$' ./internal/host/plugin
