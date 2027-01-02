#!/usr/bin/env bash
# Joins the grids the proving jobs of one full run wrote, for the release to carry. It takes the cells of
# active and trial rules alone, and is red where a rule it asks for lacks a passing cell for one of its
# examples, where two grids disagree on a cell, or where a cell was made with another version of its tool than
# the tree pins or did not reach its level. It gets the files and the source commit, and no token.
# Run from the repository's root by the `join` job of birdtable/ci's proof-join.yml. It writes one file,
# proofs.json: the source commit, the joined grid and the unasked pairs, which release.sh holds to its own source.
#
# It asks for every example of a tool whose plugin plugins/lock.json holds, and of gragas's own record- ones,
# which alone prove runs (prove.sh, only_records). The others it names, and asks no cell for; so too the examples
# of a locked plugin that gives no findings, for which gragas makes no cell: .github/ci/no-findings.txt names
# those tools, exact both ways, and each such pair has to be one a job runs through the tool itself. proofs.json
# lists them beside the grid, as unasked. An example that gragas or a plugin cannot run stands in .github/ci/no-cell.txt, one a line:
#   <tool> <rule>#<digest> <pair> <address of the run that shows it> <cause>
# and the list is exact: an entry whose cell is not "not run", or that no grid holds, or that is not asked for,
# is red.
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
all=$(merge_grids "${grids[@]}") || fail "the grids differ beside their cells"

# Every binding with a pair of an active or trial rule, as "<tool> <rule> <examples> <asked or not> <checker or not>".
locked=$(jq -c '[.plugins[].name]' plugins/lock.json)
# The locked plugins of a bound tool whose manifest does not provide findings. The folder is the one the lock's
# digest names: gragas refuses another in the proving jobs, and the release approves at that digest.
bound=$(cat rulebook/*/*/rules/*.jsonl | jq -r 'select(.status == "active" or .status == "trial") | .bindings[]?
  | select(.pair != null) | .tool' | LC_ALL=C sort -u)
plugins=$(jq -r '.plugins[] | "\(.name) \(.version)"' plugins/lock.json)
without=()
while read -r name version; do
  grep -q -x -F -- "$name" <<<"$bound" || continue
  manifest=plugins/$name/$version/plugin.json
  jq -e . "$manifest" >/dev/null || fail "$manifest is not read"
  jq -e '(.provides // []) | index("findings")' "$manifest" >/dev/null || without+=("$name")
done <<<"$plugins"
listed_tools=$(sed -n '/^[^#]/p' .github/ci/no-findings.txt | LC_ALL=C sort)
found=$(printf '%s\n' "${without[@]}" | sed '/^$/d' | LC_ALL=C sort)
[ "$listed_tools" = "$found" ] ||
  fail "no-findings.txt names [${listed_tools//$'\n'/ }], and the locked plugins of bound tools that give no findings are [${found//$'\n'/ }]"
silent=$(jq -Rsc 'split("\n") | map(select(. != ""))' <<<"$listed_tools")
unasked=$(unasked_pairs . .github/ci/no-findings.txt)
# pairs-run.mjs runs every binding of rulebook-checks; prove-other.sh runs what other_pairs lists.
others=$(other_pairs)
untaken=$(jq -r '.[] | select(.tool != "rulebook-checks") | "\(.rule) \(.tool) \(.pairs)"' <<<"$unasked" |
  while read -r rule tool count; do
    [ "$(grep -c -F -- "$rule $tool " <<<"$others")" = "$count" ] || echo "$rule under $tool"
  done)
[ -z "$untaken" ] || fail "no job runs these pairs, and they get no cell: ${untaken//$'\n'/, }"
# The checkers with no from are the rulebook's own. gragas loads one at isolated alone, so its cells owe no more.
own=$(jq -cs '[.[] | select(.from == null) | .name]' rulebook/checkers.jsonl) || fail "rulebook/checkers.jsonl is not read"
asked=$(jq -rs --argjson locked "$locked" --argjson silent "$silent" --argjson own "$own" '
  [.[] | select(.status == "active" or .status == "trial") | .id as $id | .bindings[]? | select(.pair != null)
    | {id: $id, tool, theirs: (.checker != null and (.checker | IN($own[]) | not)), asked: (if .tool == "gragas" then ((.entry // "") | startswith("record-")) elif IN(.tool; $silent[]) then "silent" else IN(.tool; $locked[]) end)}]
  | group_by([.tool, .id, .asked])[] | "\(.[0].tool) \(.[0].id) \(length) \(.[0].asked) \(any(.[]; .theirs))"' rulebook/*/*/rules/*.jsonl)
[ -n "$asked" ] || fail "the book asks for no cell"

cells=$(jq -s --arg asked "$asked" '
  ($asked | split("\n") | map(split(" ") | select(.[3] == "true") | "\(.[0]) \(.[1])")) as $keys
  | [.[].cells[] | select("\(.tool) \(.binding | split("#")[0])" as $k | $keys | index($k)) | select(.reason != "no pair")]
  | unique' "${grids[@]}")
twice=$(jq -r 'group_by([.binding, .tool_version])[] | select(length > 1) | .[0].binding' <<<"$cells")
[ -z "$twice" ] || fail "grids disagree on: $(tr '\n' ' ' <<<"$twice")"

# The examples listed as not runnable, as {tool, binding}.
listed='[]'
if [ -f .github/ci/no-cell.txt ]; then
  listed=$(jq -Rn '[inputs | select(test("^[^#]")) | split(" ")
    | if length < 5 then error("an entry of no-cell.txt is not: tool rule#digest pair run cause") else {tool: .[0], binding: .[1]} end]' .github/ci/no-cell.txt)
fi
unneeded=$(jq -r --argjson cells "$cells" '.[] | . as $e | [$cells[] | select(.tool == $e.tool and .binding == $e.binding)]
  | select(length == 0 or any(.result != "not run")) | "\($e.tool) \($e.binding)"' <<<"$listed")
[ -z "$unneeded" ] || fail "no-cell.txt names what is not a cell that was not run: $(tr '\n' ' ' <<<"$unneeded")"
cells=$(jq --argjson listed "$listed" '[.[] | select({tool, binding} as $k | $listed | index($k) | not)]' <<<"$cells")

# pin <tool>: the version of the tool the tree pins, and nothing for one it pins none of.
pin() {
  local lock=
  case $1 in
  go) sed -n -E 's/^go: ([0-9.]+)$/\1/p' tools.yaml ;;
  golangci-lint | actionlint | agnix | conftest | zizmor | changie | goreleaser | lychee)
    sed -n -E "s/^$1: \{version: ([0-9.]+),.*/\1/p" tools.yaml ;;
  ast-grep) lock="prove-tools @ast-grep/cli" ;;
  eslint) lock="pairs-tools eslint" ;;
  tsc) lock="pairs-tools typescript" ;;
  dependency-cruiser) lock="prove-cruiser dependency-cruiser" ;;
  commitlint) lock="other-tools @commitlint/cli" ;;
  squawk) lock="other-tools squawk-cli" ;;
  spectral) lock="other-tools @stoplight/spectral-cli" ;;
  cspell | html-validate | jscpd | knip | markdownlint-cli2 | stylelint | syncpack) lock="other-tools $1" ;;
  esac
  [ -z "$lock" ] || jq -r --arg p "${lock#* }" '((.dependencies // {}) + (.devDependencies // {}))[$p] // empty' \
    ".github/ci/${lock% *}/package.json"
}

failed=0
checker_level=$(jq -r '.checker_proof // "sandboxed"' rulebook/rulebook.json)
while read -r tool rule want is_asked checker; do
  if [ "$is_asked" = silent ]; then
    echo "no cell asked, its plugin gives no findings: $rule under $tool"
    continue
  fi
  if [ "$is_asked" != true ]; then
    echo "no cell asked, no plugin locked or no proof runs it: $rule under $tool"
    continue
  fi
  of_rule=$(jq -c --arg t "$tool" --arg p "$rule#" '[.[] | select(.tool == $t and (.binding | startswith($p)))]' <<<"$cells")
  passed=$(jq 'if all(.result == "pass") then length else -1 end' <<<"$of_rule")
  excused=$(jq --arg t "$tool" --arg p "$rule#" '[.[] | select(.tool == $t and (.binding | startswith($p)))] | length' <<<"$listed")
  if [ "$passed" = -1 ] || [ $((passed + excused)) != "$want" ]; then
    echo "NOT PROVEN: $rule under $tool: $passed cells pass and $excused are listed, not $want"
    failed=1
    continue
  fi
  # gragas is built from a commit, and its cells name no version the tree could hold them to.
  if [ "$tool" != gragas ] && [ "$passed" != 0 ]; then
    version=$(pin "$tool")
    if [ -z "$version" ] || ! jq -e --arg v "$version" 'all(.tool_version == $v)' <<<"$of_rule" >/dev/null; then
      echo "NOT PROVEN: $rule under $tool: a cell is not of the pinned version ${version:-(none is pinned)}"
      failed=1
    fi
  fi
  level=isolated
  [ "$checker" != true ] || level=$checker_level
  # sandboxed is the stricter of the two, so it serves where isolated is asked.
  if ! jq -e --arg l "$level" 'all(.reached_level == $l or ($l == "isolated" and .reached_level == "sandboxed"))' \
    <<<"$of_rule" >/dev/null; then
    echo "NOT PROVEN: $rule under $tool: a cell did not reach $level"
    failed=1
  fi
done <<<"$asked"
[ "$failed" = 0 ] || fail "a rule that is asked for is not proven"

jq --arg source "$PROOF_SOURCE" --argjson cells "$cells" --argjson unasked "$unasked" \
  '{source: $source, grid: (.cells = $cells), unasked: $unasked}' \
  <<<"$all" >"$PROOF_OUT/proofs.json"
echo "joined $(jq '.grid.cells | length' "$PROOF_OUT/proofs.json") cells of $PROOF_SOURCE from ${#grids[@]} grids"
