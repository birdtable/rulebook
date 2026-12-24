# shellcheck shell=bash
# name_tool <tool> <version> <path>: the program prove runs for <tool>. Its find is a pinned one, which takes
# no program from below the project, so <path> is outside the checkout and the settings file prepare.sh wrote
# names it for this root. Once in a job: the settings file holds one tool-paths key.
name_tool() {
  printf "tool-paths:\n  '%s':\n    %s@%s: '%s'\n" "$PWD" "$1" "$2" "$3" >>"$HOME/.config/gragas/settings.yaml"
}

# prove_tool <tool>: gragas prove over every rule that has a binding of <tool> with a pair, read from the
# rulebook itself, its whole report and the grid it wrote in the log, then one judgement of those rules'
# cells. prove's exit code says "findings" for any unproven binding of those rules, under any tool, so it
# decides nothing here: it returns 0 only when there is a rule to prove, each has a cell of <tool> and all
# of those cells pass, but for the cells cannot-run.txt lists (judge_report; ast-grep has none and is judged
# from the grid). The grid is written into the job's checkout and never committed.
#
# For ast-grep it names one rule, not all of them. A named rule with a case placed at a path widens the run to
# every placed case of each tool that rule has a pair of, so one rule whose pairs are all ast-grep's runs every
# ast-grep case and no other tool's. Every rule is still judged: when gragas stops widening, the missing cells
# turn this red, and then all rules are to be named again. That run goes without --json, so its progress reaches
# the log, and is cut at 50 minutes, under the job's 60, so the script still says how it ended.
# bound <tool> <jq test on a rule's status>: each rule that test holds for and that has a binding of <tool>
# with a pair, as "<id> <status>".
bound() {
  jq -r --arg t "$1" \
    'select(any(.bindings[]?; .tool == $t and .pair != null)) | select('"$2"') | "\(.id) \(.status)"' \
    rulebook/*/*/rules/*.jsonl
}
# provable <tool>: the rules prove judges, one a line, in one order for every shard.
provable() { bound "$1" '.status == "active" or .status == "trial"' | cut -d' ' -f1 | LC_ALL=C sort -u; }
# shard_of <shard> <shards>: of the lines read, every <shards>th one, from the <shard>th.
shard_of() { awk -v k="$1" -v n="$2" '(NR - 1) % n == k - 1'; }
# cases <tool> <rule>...: how many bindings of <tool> with a pair those rules hold.
cases() {
  local tool=$1
  shift
  jq -s --arg t "$tool" '[.[] | select(.id as $id | $ARGS.positional | index($id)) | .bindings[]?
    | select(.tool == $t and .pair != null)] | length' rulebook/*/*/rules/*.jsonl --args "$@"
}

# The cells that are not run, one a line: <tool> <rule> <entry>.
cannot_run=.github/ci/cannot-run.txt

# listed <tool> <rule>...: "<rule> <entry>" for each row of the list for <tool> that names one of the rules.
listed() {
  local tool=$1
  shift
  awk -v t="$tool" -v r=" $* " '$1 == t && index(r, " " $2 " ") { print $2 " " $3 }' "$cannot_run"
}

# list_held <tool>: every row of the list has three words, and every row for <tool> names a rule that is
# judged and an entry it binds with a pair. A row that names nothing would never be missed.
list_held() {
  local tool=$1 rows rule entry
  rows=$(awk -v t="$tool" 'NF == 0 || /^#/ { next }
    NF != 3 { print "malformed " NR; next }
    $1 == t { print $2 " " $3 }' "$cannot_run") || return 1
  while read -r rule entry; do
    [ -n "$rule" ] || continue
    if [ "$rule" = malformed ]; then
      echo "::error file=$cannot_run,line=$entry::a row is <tool> <rule> <entry>"; return 1
    fi
    if ! provable "$tool" | grep -x -F -- "$rule" >/dev/null ||
      ! jq -se --arg r "$rule" --arg t "$tool" --arg e "$entry" 'any(.[] | select(.id == $r) | .bindings[]?;
        .tool == $t and .entry == $e and .pair != null)' rulebook/*/*/rules/*.jsonl >/dev/null; then
      echo "::error file=$cannot_run::$rule has no judged $tool binding $entry with a pair: remove the row"; return 1
    fi
  done <<<"$rows"
}

# to_blind <tool> <rule>...: "<number from 1> <rule> <pair>" of the first rule that can be blinded: none of its
# cells is listed and its first pair has a bad.go. Fails when there is none, as the check would then go untried.
to_blind() {
  local tool=$1 i=0 rule pair
  shift
  for rule in "$@"; do
    i=$((i + 1))
    pair=$(jq -nr --arg r "$rule" --arg t "$tool" 'first(inputs | select(.id == $r) | .bindings[]?
      | select(.tool == $t and .pair != null) | .pair)' rulebook/*/*/rules/*.jsonl) || return 1
    if [ -n "$pair" ] && [ -z "$(listed "$tool" "$rule")" ] && [ -f "rulebook/pairs/$rule/$pair/bad.go" ]; then
      echo "$i $rule $pair"
      return 0
    fi
  done
  echo "::error::no $tool rule can be blinded, so the check is not tried"
  return 1
}

# red_for <rule> <output>: the output of judge_report holds a cell of the rule that ended "fail". A cell that
# is not run, or is missing, is a tool that did not judge, which shows nothing.
red_for() {
  grep -E "^NOT PROVEN, and not as listed: ${1//./\\.} [^ ]+ fail:( |\$)" "$2"
}

# judge_report <tool> <report> <rule>...: green only when the report has a cell of <tool> for each rule, as
# many cells for them as they hold cases, and the ones that do not pass are exactly the listed ones, each
# "not run" because the tool failed. Red for one more and for one fewer. Cells of other rules are not judged.
judge_report() {
  local tool=$1 report=$2 cells got want n rules failed=0 line rule
  shift 2
  rules=$(printf '%s\n' "$@" | jq -R . | jq -sc .) || return 1
  cells=$(jq -c --arg t "$tool" --argjson r "$rules" \
    '[.data.cells[] | select(.tool == $t and (.rule as $id | $r | index($id)))]' "$report") || return 1
  n=$(jq length <<<"$cells")
  if [ "$n" != "$(cases "$tool" "$@")" ]; then
    echo "NOT PROVEN: $n cells for $(cases "$tool" "$@") cases"; failed=1
  fi
  for rule in "$@"; do
    if ! jq -e --arg r "$rule" 'any(.rule == $r)' <<<"$cells" >/dev/null; then
      echo "NOT PROVEN: $rule under $tool has no cell"; failed=1
    fi
  done
  got=$(jq -r '.[] | select(.result != "pass")
    | "\(.rule) \(.entry | sub("^[^:]*: "; "")) \(.result): \(.reason // "")"' <<<"$cells" | LC_ALL=C sort) || return 1
  want=$(listed "$tool" "$@" | sed 's/$/ not run: tool failed/' | LC_ALL=C sort) || return 1
  while read -r line; do
    [ -z "$line" ] || { echo "NOT PROVEN, and not as listed: $line"; failed=1; }
  done < <(LC_ALL=C comm -23 <(echo "$got") <(echo "$want"))
  while read -r line; do
    [ -z "$line" ] || { echo "listed, but the cell did not end so (remove the row if it passes): $line"; failed=1; }
  done < <(LC_ALL=C comm -13 <(echo "$got") <(echo "$want"))
  echo "cells judged: $n, listed as not run: $(listed "$tool" "$@" | grep -c . || true)"
  return "$failed"
}

# whole_list <tool> <shards> <the shards' result> <workflow> <job>: green only when the workflow's job <job>
# runs the shards 1 to <shards>, all of them passed, and their cases add up to the whole list's.
whole_list() {
  local tool=$1 shards=$2 result=$3 workflow=$4 job=$5 all sum=0 k n want
  local -a rules part
  [ "$result" = success ] || { echo "::error::the shards ended $result, not success"; return 1; }
  want=$(seq -s ', ' 1 "$shards")
  awk -v j="  $job:" '$0 == j { on = 1; next } on && /^  [^ #]/ { on = 0 } on' "$workflow" |
    grep -x -F -- "        shard: [$want]" >/dev/null ||
    { echo "::error file=$workflow::the shards job $job runs are not [$want]"; return 1; }
  list_held "$tool" || return 1
  mapfile -t rules < <(provable "$tool")
  all=$(cases "$tool" "${rules[@]}")
  for ((k = 1; k <= shards; k++)); do
    mapfile -t part < <(provable "$tool" | shard_of "$k" "$shards")
    n=$(cases "$tool" "${part[@]}")
    echo "shard $k: ${#part[@]} rules, $n cases"
    sum=$((sum + n))
  done
  echo "the whole list: ${#rules[@]} rules, $all cases; the shards: $sum"
  [ "$all" -gt 0 ] && [ "$sum" = "$all" ]
}

# prove_tool <tool> [<shard> <shards>]: with a shard, only its rules are proven: the other bindings of <tool>
# lose their pair number in the job's checkout, which leaves them out of the run, and the run is green only
# when as many cells pass as the shard holds cases.
prove_tool() {
  local tool=$1 shard=${2:-1} shards=${3:-1} grid=rulebook/proof/grid.json report code=0 failed=0 rule list
  local -a rules
  # gragas writes only an active or a trial rule into a tool's config, so prove cannot run another rule's
  # binding over its pair: those are named here and not proven.
  list=$(bound "$tool" '.status != "active" and .status != "trial"')
  if [ -n "$list" ]; then
    echo "not proven, gragas writes no config for them:"; printf '%s\n' "$list" | sort -u
  fi
  list_held "$tool" || return 1
  mapfile -t rules < <(provable "$tool" | shard_of "$shard" "$shards")
  if [ "${#rules[@]}" = 0 ]; then
    echo "no rule has a $tool binding with a pair, so there is nothing to prove"; return 1
  fi
  echo "${#rules[@]} rules with a $tool binding and a pair: ${rules[*]}"
  local want
  want=$(cases "$tool" "${rules[@]}")
  if [ "$shards" != 1 ]; then
    local -a whole
    mapfile -t whole < <(provable "$tool")
    echo "shard $shard of $shards: $want of the list's $(cases "$tool" "${whole[@]}") cases"
    local file
    for file in rulebook/*/*/rules/*.jsonl; do
      jq -c --arg t "$tool" 'if .id as $id | $ARGS.positional | index($id) then . elif has("bindings") then
        .bindings |= map(if .tool == $t then del(.pair) else . end) else . end' \
        "$file" --args "${rules[@]}" >"${RUNNER_TEMP:?}/rules.jsonl"
      cp "$RUNNER_TEMP/rules.jsonl" "$file"
    done
  fi
  local -a named=("${rules[@]}") how=(--json)
  local limit=0 one=
  if [ "$tool" = ast-grep ]; then
    for rule in "${rules[@]}"; do
      if jq -se --arg r "$rule" --arg t "$tool" '[.[] | select(.id == $r) | .bindings[]? | select(.pair != null)]
        | all(.tool == $t) and any(.pair_path != null)' rulebook/*/*/rules/*.jsonl >/dev/null; then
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
  done
  if [ "$tool" != ast-grep ]; then
    judge_report "$tool" "$report" "$@"
    return
  fi
  for rule in "$@"; do
    if ! jq -e --arg p "$rule#" --arg t "$tool" '[.cells[] | select(.tool == $t and (.binding | startswith($p)))]
      | length > 0 and all(.result == "pass")' "$grid" >/dev/null; then
      echo "NOT PROVEN: $rule under $tool"; failed=1
    fi
  done
  local passed
  passed=$(jq --arg t "$tool" '[.cells[] | select(.tool == $t and .result == "pass")] | length' "$grid")
  echo "cells that pass: $passed, cases: $want"
  if [ "$passed" != "$want" ]; then
    echo "NOT PROVEN: $passed cells pass, not the $want cases"; failed=1
  fi
  return "$failed"
}
