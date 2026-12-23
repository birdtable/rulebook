# shellcheck shell=bash
# name_tool <tool> <version> <path>: the program prove runs for <tool>. Its find is a pinned one, which takes
# no program from below the project, so <path> is outside the checkout and the settings file prepare.sh wrote
# names it for this root. Once in a job: the settings file holds one tool-paths key.
name_tool() {
  printf "tool-paths:\n  '%s':\n    %s@%s: '%s'\n" "$PWD" "$1" "$2" "$3" >>"$HOME/.config/gragas/settings.yaml"
}

# prove_tool <tool> [<part> <parts>]: gragas prove over every rule that has a binding of <tool> with a pair,
# read from the rulebook itself, each report and grid in the log, then a judgement from the grid's cells.
# With <part> and <parts> it proves that share alone, every <parts>th rule of the sorted list, so the shares
# hold each rule once, and in groups of five rules: a group is named before it starts and timed after, is
# cut at three minutes, and its cells are judged before the next one starts. prove's exit code says "findings" for any unproven binding of those rules, under any tool, so it
# decides nothing here: it returns 0 only when there is a rule to prove, each has a cell of <tool> and all
# of those cells pass. The grid is written into the job's checkout and never committed.
prove_tool() {
  local tool=$1 part=${2:-1} parts=${3:-1} grid=rulebook/proof/grid.json report code failed=0 rule list
  local i at size start limit=0
  local -a rules mine=() group
  # bound <jq test on a rule's status>: each rule that test holds for and that has a binding of $tool with a pair
  bound() {
    jq -rn --arg t "$tool" --slurpfile r rulebook/rules.jsonl --slurpfile b rulebook/bindings.jsonl \
      '([$b[] | select(.tool_id == $t and .pair != null) | .rule_id] | unique) as $ids
      | $r[] | select(.rule_id as $id | $ids | index($id)) | select('"$1"') | "\(.rule_id) \(.status)"'
  }
  # gragas writes only an active or a trial rule into a tool's config, so prove cannot run another rule's
  # binding over its pair: those are named here and not proven.
  list=$(bound '.status != "active" and .status != "trial"')
  if [ -n "$list" ]; then
    echo "not proven, gragas writes no config for them:"; printf '%s\n' "$list" | sort -u
  fi
  list=$(bound '.status == "active" or .status == "trial"' | cut -d' ' -f1)
  mapfile -t rules < <(printf '%s' "$list" | LC_ALL=C sort -u)
  if [ "${#rules[@]}" = 0 ]; then
    echo "no rule has a $tool binding with a pair, so there is nothing to prove"; return 1
  fi
  for i in "${!rules[@]}"; do
    if [ $((i % parts)) = $((part - 1)) ]; then mine+=("${rules[i]}"); fi
  done
  if [ "${#mine[@]}" = 0 ]; then
    echo "part $part of $parts holds no rule, so there is nothing to prove"; return 1
  fi
  echo "part $part of $parts: ${#mine[@]} of ${#rules[@]} rules with a $tool binding and a pair: ${mine[*]}"
  size=${#mine[@]}
  if [ $# -ge 3 ]; then size=5 limit=3m; fi
  report=${RUNNER_TEMP:?}/prove-$tool.json
  echo "commit $(git rev-parse HEAD)"
  gragas version
  for ((at = 0; at < ${#mine[@]}; at += size)); do
    group=("${mine[@]:at:size}")
    echo "=== starting: ${group[*]}"
    # A grid left by an earlier group must never stand for this one.
    rm -f "$grid"
    start=$SECONDS code=0
    timeout -k 10s "$limit" gragas prove "${group[@]}" --level isolated --apply --json >"$report" || code=$?
    echo "=== $((SECONDS - start))s, exit $code: ${group[*]}"
    if [ "$code" = 124 ] || [ "$code" = 137 ]; then
      echo "TIMED OUT at $limit or killed: ${group[*]}"; failed=1
    fi
    cat "$report"
    echo
    if [ ! -s "$grid" ]; then
      echo "no grid was written for: ${group[*]}"; failed=1; continue
    fi
    echo "--- $grid"
    cat "$grid"
    echo "--- cells of those rules: binding, tool version, result, reason"
    for rule in "${group[@]}"; do
      jq -r --arg p "$rule#" --arg t "$tool" '.cells[] | select(.tool == $t and (.binding | startswith($p)))
        | "\(.binding) \(.tool_version) \(.result) \(.reason // "")"' "$grid"
      if ! jq -e --arg p "$rule#" --arg t "$tool" '[.cells[] | select(.tool == $t and (.binding | startswith($p)))]
        | length > 0 and all(.result == "pass")' "$grid" >/dev/null; then
        echo "NOT PROVEN: $rule under $tool"; failed=1
      fi
    done
  done
  return "$failed"
}
