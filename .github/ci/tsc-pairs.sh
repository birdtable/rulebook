#!/usr/bin/env bash
# tsc-pairs.sh <tsc>: that tsc with the generated preset over both sides of each tsc pair of an active or trial
# rule, beside gragas prove. One line a pair, every pair is run. A pair is green when the bad side has an error
# in its own file, the good side ends 0, and the bad side ends 0 once the bound option alone is switched the
# other way, which is what makes the error that option's. A bad side that still fails then is "not told apart".
# A file a side imports as ./foo.js is made beside it, as a type it can name.
set -eo pipefail
tsc=${1:?the path of tsc}
work=$(mktemp -d "${RUNNER_TEMP:?}/tsc-pairs.XXXXXX")
preset=$PWD/presets/tsc/tsconfig.app.json
failed=0
ran=0

# run_side <folder> <pair's file> <path it has in a project> <compiler options as JSON>: sets code and out.txt.
run_side() {
  mkdir -p "$1/$(dirname "$3")"
  cp "$2" "$1/$3"
  printf 'export interface Foo { id: string }\n' >"$1/$(dirname "$3")/foo.ts"
  jq -n --arg e "$preset" --arg f "$3" --argjson o "$4" '{extends: $e, compilerOptions: $o, files: [$f]}' >"$1/tsconfig.json"
  code=0
  # From the folder, so tsc names the files by their paths in it.
  (cd "$1" && node "$tsc" -p tsconfig.json --pretty false) >"$1/out.txt" 2>&1 || code=$?
}

while read -r rule pair entry value path; do
  ran=$((ran + 1))
  src=rulebook/pairs/$rule/$pair
  dir=$work/$rule/$pair
  head="$rule pair $pair $entry:"
  if [ ! -s "$src/bad.ts" ] || [ ! -s "$src/good.ts" ]; then
    echo "$head NO PAIR FILE"; failed=1; continue
  fi
  # verbatimModuleSyntax reports the faults isolatedModules does, so that one pair is proven with it off on
  # both sides, and its line says so.
  base='{}'
  note=
  if [ "$entry" = isolatedModules ]; then
    base='{"verbatimModuleSyntax": false}'
    note=', verbatimModuleSyntax off on both sides'
  fi
  run_side "$dir/bad" "$src/bad.ts" "$path" "$base"
  bad=$code
  codes=$(awk -v p="$path(" 'index($0, p) == 1 && match($0, /error TS[0-9]+/) { print substr($0, RSTART + 6, RLENGTH - 6) }' "$dir/bad/out.txt" | sort -u | tr '\n' ' ')
  run_side "$dir/good" "$src/good.ts" "$path" "$base"
  good=$code
  # The preset's exactOptionalPropertyTypes is an error without strictNullChecks, so that one stays on when
  # strict is the option switched.
  run_side "$dir/switched" "$src/bad.ts" "$path" "$(jq -nc --arg k "$entry" --argjson v "$value" --argjson b "$base" \
    '$b + {($k): ($v | not)} + (if $k == "strict" then {strictNullChecks: true} else {} end)')"
  switched=$code
  if [ "$bad" != 0 ] && [ -z "$codes" ]; then
    echo "$head DID NOT RUN, bad side exit $bad with no error in $path"; cat "$dir/bad/out.txt"; failed=1
  elif [ "$bad" = 0 ]; then
    echo "$head RED, the bad side passes"; failed=1
  elif [ "$good" != 0 ]; then
    echo "$head RED, the good side ends $good"; cat "$dir/good/out.txt"; failed=1
  elif [ "$switched" != 0 ]; then
    echo "$head NOT TOLD APART, bad side ${codes}still ends $switched with $entry switched"; failed=1
  else
    echo "$head green, bad side ${codes}good side 0, $entry switched 0$note"
  fi
done < <(jq -rn --slurpfile r rulebook/rules.jsonl --slurpfile b rulebook/bindings.jsonl \
  '($r | map(select(.status == "active" or .status == "trial") | .rule_id)) as $on
  | $b[] | select(.tool_id == "tsc" and .pair != null and (.rule_id as $id | $on | index($id)))
  | "\(.rule_id) \(.pair) \(.entry) \(.entry_value) \(.pair_path)"')

echo "tsc pairs: $ran run"
if [ "$ran" = 0 ]; then exit 1; fi
exit "$failed"
