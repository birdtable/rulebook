#!/usr/bin/env bash
# gragas prove for every rule with a tsc binding and a pair, then each pair through tsc itself (tsc-pairs.sh).
# Both run and print, and the job is red if either is. typescript comes from the lock file in pairs-tools/ with no
# install script run. gragas's cache and the pairs stand on an ext4 disk that folds
# case, mounted here with sudo, which alone tells forceConsistentCasingInFileNames apart (prove.sh,
# casing_pairs). Run from the repository's root by ci.yml and pairs.yml, on the node tools.yaml pins. Nothing from the
# event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
# tsc asks whether its own file answers to its whole path with the case swapped, so every folder above it must:
# digits alone down to the folder that folds, and everything below it inherits that.
truncate -s 2G "$work/casefold.img"
mkfs.ext4 -q -O casefold "$work/casefold.img"
sudo mkdir /0
sudo mount -o loop "$work/casefold.img" /0
sudo mkdir /0/1
sudo chattr +F /0/1
sudo chown "$(id -u):$(id -g)" /0/1
chmod 700 /0/1
mkdir -m 700 /0/1/9
: >/0/1/case
if [ ! -e /0/1/CASE ]; then echo "::error::/0/1 tells case apart, so it cannot show a casing pair"; exit 1; fi
# gragas runs tsc from its cache, so the cache goes there before a plugin is approved into it. Go's build cache
# follows XDG_CACHE_HOME when it is not named, so it is named where it is.
go_cache=$(go env GOCACHE)
export GOCACHE="$go_cache" XDG_CACHE_HOME=/0/1/9
bash .github/ci/prepare.sh now
PATH="${RUNNER_TEMP:?}/gragas:$PATH"
# tsc still runs from outside the checkout, as a pinned find asks.
node_tools .github/ci/pairs-tools "$work"
bin=$work/node_modules/typescript/bin/tsc
read -r _ version < <(node "$bin" --version)
echo "tsc $version"
name_tool tsc "$version" "$bin"
# Its own shell, so a red prove still stops at its first failed step and the pairs run after it.
set +e
(set -e; prove_tool tsc)
code=$?
set -e
# This rulebook keeps no generated preset, so this thrown-away checkout is told to keep them, for tsc-pairs.sh to
# read the one gragas writes. Only now, so that prove reads the rulebook as committed.
jq '.presets_in_tree = true' rulebook/rulebook.json >"$work/rulebook.json"
cp "$work/rulebook.json" rulebook/rulebook.json
gragas preset --apply
cp -R "$work/node_modules" /0/1/
RUNNER_TEMP=/0/1 bash .github/ci/tsc-pairs.sh /0/1/node_modules/typescript/bin/tsc | tee "$work/tsc-pairs.txt" || code=1
# Here every pair is shown: one counted as not shown is red.
if ! grep -q '^tsc pairs: .*, 0 of them not shown on this disk$' "$work/tsc-pairs.txt"; then
  echo "::error::a tsc pair was not shown on the disk that folds case"; code=1
fi
exit "$code"
