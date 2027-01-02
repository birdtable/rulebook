#!/usr/bin/env bash
# For a trial alone, never landed: the ESLint page's own line with the public address and the commit of the released
# v7.0.0, in an empty folder, and what the installer placed compared with that tag's tree.
set -euo pipefail
. .github/ci/release-checks.sh
. .github/ci/pins.sh
installer=${1:?pnpm or npm}
work=$(mktemp -d "${RUNNER_TEMP:?}/public-pack.XXXXXX")
pinned_node "$work"
git clone -q https://github.com/birdtable/rulebook "$work/public"
commit=$(git -C "$work/public" rev-parse 'refs/tags/v7.0.0^{commit}')
mkdir "$work/app"
echo '{"name":"try","private":true,"type":"module"}' >"$work/app/package.json"
line=$(bash .github/ci/eslint-page.sh release "$installer")
line=${line/'<commit>'/$commit}
read -r -a words <<<"$line"
if [ "$installer" = pnpm ]; then
	npm --prefix held/pnpm ci --ignore-scripts --no-audit --no-fund
	words[0]=$PWD/held/pnpm/node_modules/@pnpm/exe.linux-x64/pnpm
fi
echo "\$ ${words[*]} --ignore-scripts"
(cd "$work/app" && "${words[@]}" --ignore-scripts)
said=$(release_differs "$work/app" "$work/public" "$commit")
echo "$said"
grep -q -x -F 'no file is missing, added or different' <<<"$said"
