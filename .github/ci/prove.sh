# shellcheck shell=bash
# name_tool <tool> <version> <path>: the program prove runs for <tool>. Its find is a pinned one, which takes
# no program from below the project, so <path> is outside the checkout and the settings file prepare.sh wrote
# names it for this root.
name_tool() {
  local file=$HOME/.config/gragas/settings.json named
  named=$(jq --arg root "$PWD" --arg ref "$1@$2" --arg path "$3" '."tool-paths"[$root][$ref] = $path' "$file") || return 1
  printf '%s\n' "$named" >"$file"
}

# release_fetch <folder> <tool> <url with {v} for the version>: the tool from its release, a tar.gz archive or the
# program itself, held to the sha256 its line in tools.yaml gives. Sets fetched, its path, and version.
release_fetch() {
  local dir=$1/$2 tool=$2 line sha url
  line=$(sed -n -E "s#^$tool: \{version: ([0-9]+\.[0-9]+\.[0-9]+), linux_amd64: \"sha256:([0-9a-f]{64})\"\}\$#\1 \2#p" tools.yaml)
  read -r version sha <<<"$line" || true
  if [ -z "$sha" ]; then
    echo "::error file=tools.yaml::no $tool line of the shape the job reads"; return 1
  fi
  url=${3//\{v\}/$version}
  mkdir "$dir"
  curl --fail --silent --show-error --location --retry 3 --output "$dir/download" "$url"
  echo "$sha  $dir/download" | sha256sum --check --quiet
  if [[ $url == *.tar.gz ]]; then tar -xzf "$dir/download" -C "$dir"; else mv "$dir/download" "$dir/$tool" && chmod +x "$dir/$tool"; fi
  fetched=$(find "$dir" -type f -name "$tool")
  if [ ! -x "$fetched" ]; then echo "::error::the $tool release holds no one program of that name"; return 1; fi
  echo "$tool $version"
}
# release_tool <folder> <tool> <url>: release_fetch, and the program named to prove.
release_tool() {
  local version fetched
  release_fetch "$@"
  name_tool "$2" "$version" "$fetched"
}

# prove_tool <tool>: gragas prove over every rule that has a binding of <tool> with a pair, read from the
# rulebook itself, its whole report and the grid it wrote in the log, then one judgement from the grid's
# cells. prove's exit code says "findings" for any unproven binding of those rules, under any tool, so it
# decides nothing here: it returns 0 only when there is a rule to prove, each has a cell of <tool> and all
# of those cells pass. A binding with no pair has no example, so its cell judges nothing. The grid is written into the job's checkout and never committed.
#
# For ast-grep every judged rule is named: a named rule runs the folders that hold an example of its own and no
# other, so one name no longer reaches the rest. That run goes without --json, so its progress reaches the log,
# and is cut at 50 minutes, under the job's 60, so the script still says how it ended.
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

# The tsc pairs whose two sides differ in the casing of a path alone, as "<rule> <pair>". Only a disk that folds
# case tells the option apart: on one that does not, tsc finds no file at the other casing whatever it says.
# prove-tsc.sh makes such a disk and runs every tsc pair through tsc on it.
casing_pairs=("ts.compiler.3 8")
casing_pair() {
  local each
  for each in "${casing_pairs[@]}"; do
    [ "$each" != "$1 $2" ] || return 0
  done
  return 1
}

# elsewhere <tool>: for tsc, the casing pairs above. The golangci-lint plugin takes no pair of folders, so an example that is a folder, with its
# go.mod and stand-ins, is run by pairs-tools.sh through golangci-lint itself, in the pairs-tools job that
# verdict needs. Its binding loses its pair number in the job's checkout. Only a pair pairs-tools.sh names in a
# go_pair line does: any other folder stays with prove and turns it red.
elsewhere() {
  local rule pair file
  if [ "$1" = tsc ]; then
    # The whole binding leaves the job's checkout: one with no pair would be a cell that is not a pass.
    for rule in "${casing_pairs[@]}"; do
      read -r rule pair <<<"$rule"
      for file in rulebook/*/*/rules/*.jsonl; do
        jq -c --arg r "$rule" --argjson n "$pair" 'if .id == $r and has("bindings") then
          .bindings |= map(select(.tool != "tsc" or .pair != $n)) else . end' "$file" >"${RUNNER_TEMP:?}/elsewhere.jsonl"
        cmp -s "$RUNNER_TEMP/elsewhere.jsonl" "$file" && continue
        cp "$RUNNER_TEMP/elsewhere.jsonl" "$file"
        echo "run by tsc-pairs.sh, not by prove: $rule pair $pair"
      done
    done
    return 0
  fi
  [ "$1" = golangci-lint ] || return 0
  while read -r _ rule pair _; do
    [ -d "rulebook/pairs/$rule/$pair/bad" ] || continue
    for file in rulebook/*/*/rules/*.jsonl; do
      jq -c --arg r "$rule" --argjson n "$pair" 'if .id == $r and has("bindings") then
        .bindings |= map(if .tool == "golangci-lint" and .pair == $n then del(.pair) else . end) else . end' \
        "$file" >"${RUNNER_TEMP:?}/elsewhere.jsonl"
      cmp -s "$RUNNER_TEMP/elsewhere.jsonl" "$file" && continue
      cp "$RUNNER_TEMP/elsewhere.jsonl" "$file"
      echo "run by pairs-tools.sh, not by prove: $rule pair $pair"
    done
  done < <(grep -E '^go_pair ' .github/ci/pairs-tools.sh)
}

# only_records: every gragas binding but a record- one loses its pair number in the job's checkout, so that
# prove_tool gragas judges the record- pairs alone. The other gragas pairs get no cell from prove
# (prove-gragas.sh).
only_records() {
  local file
  for file in rulebook/*/*/rules/*.jsonl; do
    jq -c 'if has("bindings") then .bindings |= map(if .tool == "gragas" and ((.entry // "") | startswith("record-") | not)
      then del(.pair) else . end) else . end' "$file" >"${RUNNER_TEMP:?}/records.jsonl"
    cp "$RUNNER_TEMP/records.jsonl" "$file"
  done
}

# whole_list <tool> <shards> <the shards' result> <workflow>: green only when the workflow runs the shards
# 1 to <shards>, all of them passed, and their cases add up to the whole list's.
whole_list() {
  local tool=$1 shards=$2 result=$3 workflow=$4 all sum=0 k n want
  local -a rules part
  [ "$result" = success ] || { echo "::error::the shards ended $result, not success"; return 1; }
  want=$(seq -s ', ' 1 "$shards")
  grep -q -x -F -- "        shard: [$want]" "$workflow" || { echo "::error file=$workflow::the shards run are not [$want]"; return 1; }
  elsewhere "$tool"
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
  elsewhere "$tool"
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
  local limit=0
  if [ "$tool" = ast-grep ]; then how=() limit=50m; fi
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
    if ! jq -e --arg p "$rule#" --arg t "$tool" '[.cells[] | select(.tool == $t and (.binding | startswith($p)) and .reason != "no pair")]
      | length > 0 and all(.result == "pass")' "$grid" >/dev/null; then
      echo "NOT PROVEN: $rule under $tool"; failed=1
    fi
  done
  local passed
  # gragas also proves placed pairs of rules that are not judged here, so only the judged rules' cells count.
  passed=$(jq --arg t "$tool" '[.cells[] | select(.tool == $t and .result == "pass"
    and (.binding | split("#")[0] as $id | $ARGS.positional | index($id)))] | length' "$grid" --args "$@")
  echo "cells that pass: $passed, cases: $want"
  if [ "$passed" != "$want" ]; then
    echo "NOT PROVEN: $passed cells pass, not the $want cases"; failed=1
  fi
  return "$failed"
}
