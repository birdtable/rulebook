# shellcheck shell=bash
# name_tool <tool> <version> <path>: the program prove runs for <tool>. Its find is a pinned one, which takes
# no program from below the project, so <path> is outside the checkout and the settings file prepare.sh wrote
# names it for this root. Once in a job: the settings file holds one tool-paths key.
name_tool() {
  printf "tool-paths:\n  '%s':\n    %s@%s: '%s'\n" "$PWD" "$1" "$2" "$3" >>"$HOME/.config/gragas/settings.yaml"
}

# whole_parts <name> <count>: red unless the scripts .github/ci/<name>-<n>.sh that ci.yml runs name exactly the
# parts 1 to <count> of <count>, so that no part of the list is left out of a run.
whole_parts() {
  local name=$1 count=$2 script named="" want="" i
  for script in $(grep -oE "\.github/ci/$name-[0-9]+\.sh" .github/workflows/ci.yml); do
    named+=$(sed -n "s|^exec \.github/ci/$name\.sh \([0-9]*\) \([0-9]*\)\$|\1/\2|p" "$script")$'\n'
  done
  for ((i = 1; i <= count; i++)); do want+="$i/$count"$'\n'; done
  if [ "$(printf '%s' "$named" | sort)" != "$(printf '%s' "$want" | sort)" ]; then
    echo "::error file=.github/workflows/ci.yml::the parts of $name that ci.yml runs are [$(echo $named)], not 1 to $count of $count"
    return 1
  fi
}

# prove_tool <tool> <part> <count>: gragas prove over part <part> of <count> of the rules that have a binding
# of <tool> with a pair, read from the rulebook itself and sorted: every <count>th one from the <part>th, so
# that the parts together are all of them. Its whole report and the grid it wrote are in the log, then one
# judgement from the grid's cells. prove's exit code says "findings" for any unproven binding of those rules, under any tool, so it
# decides nothing here: it returns 0 only when there is a rule to prove, each has a cell of <tool> and all
# of those cells pass. The grid is written into the job's checkout and never committed.
prove_tool() {
  local tool=$1 part=$2 count=$3 grid=rulebook/proof/grid.json report code=0 failed=0 rule list i
  local -a rules mine=()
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
  for ((i = part - 1; i < ${#rules[@]}; i += count)); do mine+=("${rules[i]}"); done
  if [ "${#mine[@]}" = 0 ]; then
    echo "part $part of $count holds none of the ${#rules[@]} rules, so there is nothing to prove"; return 1
  fi
  echo "${#rules[@]} rules with a $tool binding and a pair in all, ${#mine[@]} in part $part of $count: ${mine[*]}"
  set -- "${mine[@]}"
  report=${RUNNER_TEMP:?}/prove-$tool.json
  echo "commit $(git rev-parse HEAD)"
  gragas version
  gragas prove "$@" --level isolated --apply --json >"$report" || code=$?
  echo "gragas prove $* --level isolated --apply --json: exit $code"
  cat "$report"
  echo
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
