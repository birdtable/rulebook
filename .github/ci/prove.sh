# shellcheck shell=bash
# name_tool <tool> <version> <path>: the program prove runs for <tool>. Its find is a pinned one, which takes
# no program from below the project, so <path> is outside the checkout and the settings file prepare.sh wrote
# names it for this root. Once in a job: the settings file holds one tool-paths key.
name_tool() {
  printf "tool-paths:\n  '%s':\n    %s@%s: '%s'\n" "$PWD" "$1" "$2" "$3" >>"$HOME/.config/gragas/settings.yaml"
}

# prove_tool <tool>: gragas prove over every rule that has a binding of <tool> with a pair, read from the
# rulebook itself, its whole report and the grid it wrote in the log, then one judgement from the grid's
# cells. prove's exit code says "findings" for any unproven binding of those rules, under any tool, so it
# decides nothing here: it returns 0 only when there is a rule to prove, each has a cell of <tool> and all
# of those cells pass. The grid is written into the job's checkout and never committed.
#
# For ast-grep it names one rule, not all of them. A named rule with a case placed at a path widens the run to
# every placed case of each tool that rule has a pair of, so one rule whose pairs are all ast-grep's runs every
# ast-grep case and no other tool's. Every rule is still judged: when gragas stops widening, the missing cells
# turn this red, and then all rules are to be named again. That run goes without --json, so its progress reaches
# the log, and is cut at 50 minutes, under the job's 60, so the script still says how it ended.
prove_tool() {
  local tool=$1 grid=rulebook/proof/grid.json report code=0 failed=0 rule list
  local -a rules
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
  mapfile -t rules < <(printf '%s' "$list" | sort -u)
  if [ "${#rules[@]}" = 0 ]; then
    echo "no rule has a $tool binding with a pair, so there is nothing to prove"; return 1
  fi
  echo "${#rules[@]} rules with a $tool binding and a pair: ${rules[*]}"
  local -a named=("${rules[@]}") how=(--json)
  local limit=0 one=
  if [ "$tool" = ast-grep ]; then
    for rule in "${rules[@]}"; do
      if jq -se --arg r "$rule" --arg t "$tool" '[.[] | select(.rule_id == $r and .pair != null)]
        | all(.tool_id == $t) and any(.pair_path != null)' rulebook/bindings.jsonl >/dev/null; then
        one=$rule; break
      fi
    done
    if [ -z "$one" ]; then
      echo "no rule has placed $tool pairs alone, so no one name runs them all"; return 1
    fi
    named=("$one") how=() limit=50m
  fi
  set -- "${rules[@]}"
  report=${RUNNER_TEMP:?}/prove-$tool.json
  echo "commit $(git rev-parse HEAD)"
  gragas version
  # A grid left by an earlier run must never stand for this one.
  rm -f "$grid"
  echo "gragas prove ${named[*]} --level isolated --apply ${how[*]}"
  if [ "${#how[@]}" = 0 ]; then
    timeout -k 10s "$limit" gragas prove "${named[@]}" --level isolated --apply 2>&1 || code=$?
  else
    gragas prove "${named[@]}" --level isolated --apply "${how[@]}" >"$report" || code=$?
    cat "$report"
    echo
  fi
  echo "gragas prove: exit $code"
  if [ "$code" = 124 ] || [ "$code" = 137 ]; then echo "TIMED OUT at $limit, or killed"; fi
  if [ ! -s "$grid" ]; then
    echo "no grid was written"; return 1
  fi
  echo "--- $grid"
  cat "$grid"
  echo "--- cells of those rules: binding, tool version, result, reason"
  for rule in "$@"; do
    jq -r --arg p "$rule#" --arg t "$tool" '.cells[] | select(.tool == $t and (.binding | startswith($p)))
      | "\(.binding) \(.tool_version) \(.result) \(.reason // "")"' "$grid"
    if ! jq -e --arg p "$rule#" --arg t "$tool" '[.cells[] | select(.tool == $t and (.binding | startswith($p)))]
      | length > 0 and all(.result == "pass")' "$grid" >/dev/null; then
      echo "NOT PROVEN: $rule under $tool"; failed=1
    fi
  done
  return "$failed"
}
