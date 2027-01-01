#!/usr/bin/env bash
# Joins the grids the proving jobs of one full run wrote into one grid, for the release to carry. It takes the
# cells of active and trial rules alone, and is red where a rule it asks for lacks a passing cell for one of its
# examples, or where two grids disagree on a cell. It gets the files and the source commit, and no token.
# Run from the repository's root by the `join` job of birdtable/ci's proof-join.yml.
#
# It asks for every example of a tool whose plugin plugins/lock.json holds, and of gragas's own record- ones,
# which alone prove runs (prove.sh, only_records). The others it names, and asks no cell for.
#
# usage: PROOF_PARTS=<folder> PROOF_SOURCE=<commit> PROOF_OUT=<empty folder> bash .github/ci/join-cells.sh
set -euo pipefail
. .github/ci/prove.sh

fail() {
  echo "::error::$1"
  exit 1
}
: "${PROOF_PARTS:?}" "${PROOF_SOURCE:?}" "${PROOF_OUT:?}"
git diff --quiet "$PROOF_SOURCE" HEAD -- . ':!.github' || fail "the checkout differs from the source commit outside .github"

grids=()
while IFS= read -r file; do grids+=("$file"); done < <(find "$PROOF_PARTS" -type f -name grid.json | LC_ALL=C sort)
[ "${#grids[@]}" -gt 0 ] || fail "no grid under $PROOF_PARTS"
# A field beside the cells is not one this script knows how to join, so the grids must agree on it.
[ "$(jq -cS 'del(.cells)' "${grids[@]}" | LC_ALL=C sort -u | grep -c .)" = 1 ] || fail "the grids differ beside their cells"

# Every binding with a pair of an active or trial rule, as "<tool> <rule> <examples> <asked or not>".
locked=$(jq -c '[.plugins[].name]' plugins/lock.json)
asked=$(jq -rs --argjson locked "$locked" '
  [.[] | select(.status == "active" or .status == "trial") | .id as $id | .bindings[]? | select(.pair != null)
    | {id: $id, tool, asked: (if .tool == "gragas" then ((.entry // "") | startswith("record-")) else IN(.tool; $locked[]) end)}]
  | group_by([.tool, .id, .asked])[] | "\(.[0].tool) \(.[0].id) \(length) \(.[0].asked)"' rulebook/*/*/rules/*.jsonl)
[ -n "$asked" ] || fail "the book asks for no cell"

merged=$(jq -s --arg asked "$asked" '
  ($asked | split("\n") | map(split(" ") | select(.[3] == "true") | "\(.[0]) \(.[1])")) as $keys
  | [.[].cells[] | select("\(.tool) \(.binding | split("#")[0])" as $k | $keys | index($k)) | select(.reason != "no pair")]
  | unique' "${grids[@]}")
twice=$(jq -r 'group_by([.binding, .tool_version])[] | select(length > 1) | .[0].binding' <<<"$merged")
[ -z "$twice" ] || fail "grids disagree on: $(tr '\n' ' ' <<<"$twice")"

failed=0
while read -r tool rule want is_asked; do
  if [ "$is_asked" != true ]; then
    echo "no cell asked, no plugin locked or no proof runs it: $rule under $tool"
    continue
  fi
  passed=$(jq --arg t "$tool" --arg p "$rule#" '[.[] | select(.tool == $t and (.binding | startswith($p)))]
    | if all(.result == "pass") then length else -1 end' <<<"$merged")
  if [ "$passed" != "$want" ]; then
    echo "NOT PROVEN: $rule under $tool: $passed cells pass, not $want"
    failed=1
  fi
done <<<"$asked"
[ "$failed" = 0 ] || fail "a rule that is asked for is not proven"

jq --argjson cells "$merged" '.cells = $cells' "${grids[0]}" >"$PROOF_OUT/grid.json"
echo "joined $(jq '.cells | length' "$PROOF_OUT/grid.json") cells of $PROOF_SOURCE from ${#grids[@]} grids"
