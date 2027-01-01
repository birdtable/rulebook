#!/usr/bin/env bash
# gragas prove for every rule with a pair under a tool that no other proving job runs. The npm tools come from
# the lock file in other-tools/ with no install script run, lychee, goreleaser and changie from their releases,
# checked against the sha256 tools.yaml pins, and go is a copy of the pinned one. Every tool is run, and the
# script is red if any of them is; the log ends with one line a tool. Run from the repository's root by ci.yml as
# the validate command of its own call, after prepare.sh, on the node tools.yaml pins. Nothing from the event
# reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")

# gragas hands a run no folder of PATH that others may write, and setup-go's are such: a copy of that Go,
# with their write bit off, goes first.
want=$(pin go)
root=$(GOTOOLCHAIN="go$want" go env GOROOT)
cp -R "$root" "$work/go"
chmod -R go-w "$work/go"
unset GOROOT
export PATH="$work/go/bin:$PATH" GOTOOLCHAIN=local GOWORK=off
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi

mkdir "$work/npm"
node_tools .github/ci/other-tools "$work/npm"
# npm_tool <tool> <package>: the package's program of the tool's name, named to prove.
npm_tool() {
  local dir=$work/npm/node_modules/$2 script version
  script=$(jq -er --arg t "$1" '.bin | if type == "string" then . else .[$t] end' "$dir/package.json")
  version=$(jq -er .version "$dir/package.json")
  echo "$1 $version"
  name_tool "$1" "$version" "$dir/${script#./}"
}
npm_tool commitlint @commitlint/cli
npm_tool cspell cspell
npm_tool html-validate html-validate
npm_tool jscpd jscpd
npm_tool knip knip
npm_tool markdownlint-cli2 markdownlint-cli2
npm_tool spectral @stoplight/spectral-cli
npm_tool squawk squawk-cli
npm_tool stylelint stylelint
npm_tool syncpack syncpack
release_tool "$work" changie 'https://github.com/miniscruff/changie/releases/download/v{v}/changie_{v}_linux_amd64.tar.gz'
release_tool "$work" goreleaser 'https://github.com/goreleaser/goreleaser/releases/download/v{v}/goreleaser_Linux_x86_64.tar.gz'
release_tool "$work" lychee 'https://github.com/lycheeverse/lychee/releases/download/lychee-v{v}/lychee-x86_64-unknown-linux-gnu.tar.gz'

grid=rulebook/proof/grid.json
failed=0
lines=()
for tool in changie commitlint cspell go goreleaser html-validate jscpd knip lychee markdownlint-cli2 spectral squawk \
  stylelint syncpack; do
  # A grid of the tool before this one must not be counted for it.
  rm -f "$grid"
  set +e
  (set -e; prove_tool "$tool")
  code=$?
  set -e
  [ "$code" = 0 ] || failed=1
  mapfile -t rules < <(provable "$tool")
  asked=0
  [ "${#rules[@]}" = 0 ] || asked=$(cases "$tool" "${rules[@]}")
  passing=0 failing=0
  if [ -s "$grid" ]; then
    read -r passing failing < <(jq -r --arg t "$tool" '[.cells[] | select(.tool == $t and .reason != "no pair")
      | select(.binding | split("#")[0] as $id | $ARGS.positional | index($id))]
      | "\([.[] | select(.result == "pass")] | length) \([.[] | select(.result == "fail")] | length)"' \
      "$grid" --args "${rules[@]}")
  fi
  lines+=("$tool: asked $asked, passing $passing, failing $failing, not run $((asked - passing - failing))")
done
printf '%s\n' "${lines[@]}"
exit "$failed"
