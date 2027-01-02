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
# deal <tool> <shard> <shards>: the rules of that shard of the tool's list. ESLint's time follows its examples, so its
# rules are dealt by their number of them: the most first, each to the shard with the fewest so far, ties by rule id.
# Every other tool's list goes every <shards>th one.
deal() {
  if [ "$1" != eslint ]; then provable "$1" | shard_of "$2" "$3"; return; fi
  jq -r 'select(.status == "active" or .status == "trial") | .id as $id | .bindings[]?
    | select(.tool == "eslint" and .pair != null) | $id' rulebook/*/*/rules/*.jsonl | LC_ALL=C sort | uniq -c |
    LC_ALL=C sort -k1,1nr -k2,2 | awk -v k="$2" -v n="$3" '{ least = 1
      for (i = 2; i <= n; i++) if (held[i] + 0 < held[least] + 0) least = i
      held[least] += $1
      if (least == k) print $2 }' | LC_ALL=C sort
}
# cases <tool> <rule>...: how many bindings of <tool> with a pair those rules hold.
cases() {
  local tool=$1
  shift
  jq -s --arg t "$tool" '[.[] | select(.id as $id | $ARGS.positional | index($id)) | .bindings[]?
    | select(.tool == $t and .pair != null)] | length' rulebook/*/*/rules/*.jsonl --args "$@"
}

# The tsc pairs whose two sides differ in the casing of a path alone, as "<rule> <pair>". Only a disk that folds
# case tells the option apart: on one that does not, tsc finds no file at the other casing whatever it says.
# prove-tsc.sh makes such a disk, keeps gragas's cache on it, and runs every tsc pair through tsc on it too.
casing_pairs=("ts.compiler.3 8")
casing_pair() {
  local each
  for each in "${casing_pairs[@]}"; do
    [ "$each" != "$1 $2" ] || return 0
  done
  return 1
}

# node_tools <lock folder> <work folder>: its packages, installed with no install script run, in the work
# folder and in the checkout's node_modules, where a proof is keyed; and a copy of node in the work folder,
# first on PATH, since the PATH gragas hands to a run does not reach the folder setup-node installs into.
node_tools() {
  cp "$1/package.json" "$1/package-lock.json" "$2/"
  npm ci --prefix "$2" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
  mkdir -p node_modules
  cp -R "$2/node_modules/." node_modules/
  mkdir "$2/bin"
  install -m 755 "$(command -v node)" "$2/bin/node"
  PATH="$2/bin:$PATH"
}

# lay_checkers <work folder>: the checkers of the rulebook's own that a binding names, laid out as release.sh's
# prove_checkers does: built in a clone of the checkout, so that no node_modules lands in checkers/, with dist/
# alone copied in, and reached through the rulebook's own name. gragas leaves a binding whose checker it cannot
# load out of the run. Needs release-checks.sh, for proved_rules.
lay_checkers() {
  local names name
  names=$(proved_rules . | cut -d' ' -f2 | LC_ALL=C sort -u) || return 1
  [ -n "$names" ] || return 0
  git clone -q . "$1/checkers-src"
  mkdir "$1/checkers"
  (cd "$1/checkers-src" && bash .github/ci/checkers-build.sh "$1/checkers")
  for name in $names; do
    [ ! -d "$1/checkers/$name/dist" ] || cp -R "$1/checkers/$name/dist" "checkers/$name/dist"
  done
  mkdir -p node_modules
  ln -s .. node_modules/gragas-rules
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

# sandbox <none or netblock>: the sandbox of the settings file prepare.sh wrote.
sandbox() {
  local file=$HOME/.config/gragas/settings.json set
  set=$(jq --arg s "$1" '.sandbox = $s' "$file") || return 1
  printf '%s\n' "$set" >"$file"
}

# run_prove <grid> <report> <tool> <rule>...: one run of gragas prove over those rules, and what it said. Red
# where it wrote no grid.
run_prove() {
  local grid=$1 report=$2 tool=$3 code=0 limit=0
  shift 3
  local -a how=(--json)
  # Every step of the spectral plugin asks for the level sandboxed, which needs the network block too.
  local level=isolated
  if [ "$tool" = spectral ]; then level=sandboxed; sandbox netblock || return 1; fi
  if [ "$tool" = ast-grep ]; then how=() limit=50m; fi
  # A grid left by an earlier run must never stand for this one.
  rm -f "$grid"
  echo "gragas prove $* --level $level --apply ${how[*]}"
  if [ "${#how[@]}" = 0 ]; then
    timeout -k 10s "$limit" gragas prove "$@" --level "$level" --apply 2>&1 || code=$?
  else
    gragas prove "$@" --level "$level" --apply "${how[@]}" >"$report" || code=$?
    cat "$report"
    echo
  fi
  echo "gragas prove: exit $code"
  if [ "$tool" = spectral ]; then sandbox none || return 1; fi
  if [ "$code" = 124 ] || [ "$code" = 137 ]; then echo "TIMED OUT at $limit, or killed"; fi
  if [ ! -s "$grid" ]; then
    echo "no grid was written"; return 1
  fi
}

# whole_list <tool> <shards> <the shards' result> <workflow> <job>: green only when the workflow's job of that
# name runs the shards 1 to <shards>, all of them passed, and their cases add up to the whole list's.
whole_list() {
  local tool=$1 shards=$2 result=$3 workflow=$4 job=$5 all sum=0 k n want
  local -a rules part
  [ "$result" = success ] || { echo "::error::the shards ended $result, not success"; return 1; }
  want=$(seq -s ', ' 1 "$shards")
  sed -n "/^  $job:\$/,/^  [a-z-]*:\$/p" "$workflow" | grep -q -x -F -- "        shard: [$want]" ||
    { echo "::error file=$workflow::the shards $job runs are not [$want]"; return 1; }
  mapfile -t rules < <(provable "$tool")
  all=$(cases "$tool" "${rules[@]}")
  for ((k = 1; k <= shards; k++)); do
    mapfile -t part < <(deal "$tool" "$k" "$shards")
    n=$(cases "$tool" "${part[@]}")
    echo "shard $k: ${#part[@]} rules, $n cases"
    sum=$((sum + n))
  done
  echo "the whole list: ${#rules[@]} rules, $all cases; the shards: $sum"
  [ "$all" -gt 0 ] && [ "$sum" = "$all" ]
}

# merge_grids <grid>...: one grid of all their cells. gragas proposes the tested set from the cells a run made,
# so each grid names only its own tools and adapters there: those lists are joined. Anything else beside the
# cells, and the minimum engine, has to be the same in every grid.
merge_grids() {
  jq -s 'if (map(del(.cells, .tested_set)) | unique | length) != 1 or (map(.tested_set.minimum_engine) | unique | length) != 1
    then error("grids differ beside their cells") else . as $all | .[0] + {cells: (map(.cells) | add)}
    | if .tested_set == null then . else .tested_set = (reduce ("adapters", "tools", "plugins", "kits") as $k
        ({minimum_engine: .tested_set.minimum_engine}; ([$all[].tested_set[$k] // [] | .[]] | unique) as $v
        | if $k == "tools" or ($v | length) > 0 then .[$k] = $v else . end)) end end' "$@"
}

# The grids of one job go into one file, which ci.yml hands to the release.
keep_grid() {
  local out=dist/grid/grid.json
  mkdir -p dist/grid
  if [ ! -e "$out" ]; then cp "$1" "$out"; return; fi
  merge_grids "$out" "$1" >"$out.new" || return 1
  mv "$out.new" "$out"
}

# prove_tool <tool> [<shard> <shards>]: with a shard, only its rules are named to prove, which runs their
# examples, and the run is green only when as many cells pass as the shard holds cases. No rule file is
# written: a proof is of the tree as committed.
prove_tool() {
  local tool=$1 shard=${2:-1} shards=${3:-1} grid=rulebook/proof/grid.json report failed=0 rule list
  local -a rules
  # gragas writes only an active or a trial rule into a tool's config, so prove cannot run another rule's
  # binding over its pair: those are named here and not proven.
  list=$(bound "$tool" '.status != "active" and .status != "trial"')
  if [ -n "$list" ]; then
    echo "not proven, gragas writes no config for them:"; printf '%s\n' "$list" | sort -u
  fi
  mapfile -t rules < <(deal "$tool" "$shard" "$shards")
  # An entry that names no rule of the tool would prove nothing apart.
  for rule in $(sed -n -E "s/^$tool ([^ ]+)$/\\1/p" .github/ci/netblock.txt 2>/dev/null); do
    provable "$tool" | grep -q -x -F -- "$rule" || { echo "netblock.txt names no rule of $tool: $rule"; return 1; }
  done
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
  fi
  set -- "${rules[@]}"
  report=${RUNNER_TEMP:?}/prove-$tool.json
  echo "commit $(git rev-parse HEAD)"
  gragas version
  # The rules netblock.txt names are proven in a run of their own, with the sandbox set, so that a runner that
  # cannot set the block reddens their cells alone.
  local -a open=() blocked=()
  for rule in "$@"; do
    if grep -q -x -F -- "$tool $rule" .github/ci/netblock.txt 2>/dev/null; then blocked+=("$rule"); else open+=("$rule"); fi
  done
  if [ "${#blocked[@]}" = 0 ]; then
    run_prove "$grid" "$report" "$tool" "${open[@]}" || return 1
  else
    local first=${RUNNER_TEMP:?}/prove-$tool-open.grid
    rm -f "$first"
    if [ "${#open[@]}" != 0 ]; then
      run_prove "$grid" "$report" "$tool" "${open[@]}" || return 1
      cp "$grid" "$first"
    fi
    sandbox netblock || return 1
    run_prove "$grid" "$report" "$tool" "${blocked[@]}" || failed=1
    sandbox none || return 1
    # Where the run behind the block wrote no grid, the cells already proven are still handed on, and this is red.
    if [ -s "$first" ] && [ -s "$grid" ]; then
      merge_grids "$first" "$grid" >"$first.both" || return 1
      mv "$first.both" "$grid"
    elif [ -s "$first" ]; then
      cp "$first" "$grid"
    fi
    [ -s "$grid" ] || return 1
  fi
  echo "--- $grid"
  cat "$grid"
  # An example no-cell.txt lists, as join-cells.sh reads it, owes no pass while its cell says "not run".
  local listed='[]'
  if [ -f .github/ci/no-cell.txt ]; then
    listed=$(jq -Rn --arg t "$tool" '[inputs | select(test("^[^#]")) | split(" ")
      | select(length >= 5 and .[0] == $t) | .[1]]' .github/ci/no-cell.txt) || return 1
  fi
  echo "--- cells of those rules: binding, tool version, result, reason"
  for rule in "$@"; do
    jq -r --arg p "$rule#" --arg t "$tool" '.cells[] | select(.tool == $t and (.binding | startswith($p)))
      | "\(.binding) \(.tool_version) \(.result) \(.reason // "")"' "$grid"
    if ! jq -e --arg p "$rule#" --arg t "$tool" --argjson l "$listed" '[.cells[]
      | select(.tool == $t and (.binding | startswith($p)) and .reason != "no pair")]
      | length > 0 and all(.result == "pass" or (.result == "not run" and (.binding as $b | $l | index($b))))' "$grid" >/dev/null; then
      echo "NOT PROVEN: $rule under $tool"; failed=1
    fi
  done
  local passed
  # gragas also proves placed pairs of rules that are not judged here, so only the judged rules' cells count.
  passed=$(jq --arg t "$tool" '[.cells[] | select(.tool == $t and .result == "pass"
    and (.binding | split("#")[0] as $id | $ARGS.positional | index($id)))] | length' "$grid" --args "$@")
  local excused
  excused=$(jq --arg t "$tool" --argjson l "$listed" '[.cells[] | select(.tool == $t and .result == "not run"
    and (.binding as $b | $l | index($b)) and (.binding | split("#")[0] as $id | $ARGS.positional | index($id)))]
    | length' "$grid" --args "$@")
  echo "cells that pass: $passed, listed in no-cell.txt: $excused, cases: $want"
  if [ "$((passed + excused))" != "$want" ]; then
    echo "NOT PROVEN: $passed cells pass and $excused are listed, not the $want cases"; failed=1
  fi
  keep_grid "$grid" || failed=1
  return "$failed"
}

# other_pairs: the pairs of rules in force that prove-other.sh runs through the tools themselves, as
# "<rule> <tool> <pair> <entry> <pair_path> <value>".
other_pairs() {
  jq -r 'select(.status == "active" and .strength == "must") | .id as $rule | .bindings[]?
    | select(.pair != null and .severity != "off" and .severity != "warn")
    | select(.tool | IN("knip", "jscpd", "syncpack", "stylelint", "commitlint", "squawk", "lychee", "goreleaser", "changie", "publint"))
    | "\($rule) \(.tool) \(.pair) \(.entry) \(.pair_path) \(.value | tojson)"' rulebook/*/*/rules/*.jsonl
}

# unasked_pairs <book's folder> <no-findings.txt>: [{tool, rule, pairs}] of the pairs of active and trial rules
# that get no cell, since their tool's plugin gives no findings.
unasked_pairs() {
  cat "$1"/rulebook/*/*/rules/*.jsonl | jq -cs --rawfile named "$2" '($named | split("\n") | map(select(test("^[^#]")))) as $n
    | [.[] | select(.status == "active" or .status == "trial") | .id as $id | .bindings[]?
      | select(.pair != null and (.tool | IN($n[]))) | {tool, rule: $id}]
    | group_by([.tool, .rule]) | map(.[0] + {pairs: length})'
}
