#!/usr/bin/env bash
# tsc-pairs.sh <tsc>: runs tsc itself over each example pair of an active or trial rule, and shows for each that
# the bound option alone makes the error. One line a pair, and every pair is run. A pair is green when the bad side
# has an error in its own file, the good side ends 0, and the bad side ends 0 once the bound option alone is
# switched the other way. A bad side that still fails then is "not told apart". A side holds its own file and no
# other. A casing pair (prove.sh) on a disk that tells case apart is run and not judged on the switched option.
# Run from the repository's root, after gragas preset has written presets/tsc, or with TSC_PRESET_DIR naming the
# folder of one gragas built for a project.
set -eo pipefail
tsc=${1:?the path of tsc}
work=$(mktemp -d "${RUNNER_TEMP:?}/tsc-pairs.XXXXXX")
failed=0
ran=0
apart=0
# Whether this disk tells two names apart by their case alone.
: >"$work/case"
cased=1
[ ! -e "$work/CASE" ] || cased=0

# The options are the preset gragas wrote in this checkout, under held/tsc's app file, as a release ships them.
made=${TSC_PRESET_DIR:-presets/tsc}
if [ ! -s "$made/tsconfig.json" ]; then echo "::error::no $made/tsconfig.json: run gragas preset first"; exit 1; fi
cp held/tsc/tsconfig.app.json "$made/"
preset=$(cd "$made" && pwd)/tsconfig.app.json
cat "$made/tsconfig.json"
. .github/ci/prove.sh

# tsc_bindings <jq test on a binding's pair>: "<rule> <pair> <option> <value> <pair_path>" of each.
tsc_bindings() {
  jq -r 'select(.status == "active" or .status == "trial") | .id as $rule | .bindings[]?
    | select(.tool == "tsc" and ('"$1"'))
    | "\($rule) \(.pair) \(.entry) \(.value | tojson) \(.pair_path)"' rulebook/*/*/rules/*.jsonl
}

# run_side <folder> <pair's file> <path it has in a project> <compiler options as JSON>: sets code and out.txt.
run_side() {
  mkdir -p "$1/$(dirname "$3")"
  cp "$2" "$1/$3"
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
  run_side "$dir/bad" "$src/bad.ts" "$path" '{}'
  bad=$code
  codes=$(awk -v p="$path(" 'index($0, p) == 1 && match($0, /error TS[0-9]+/) { print substr($0, RSTART + 6, RLENGTH - 6) }' "$dir/bad/out.txt" | sort -u | tr '\n' ' ')
  run_side "$dir/good" "$src/good.ts" "$path" '{}'
  good=$code
  # The preset's exactOptionalPropertyTypes is an error without strictNullChecks, so that one stays on when
  # strict is the option switched.
  run_side "$dir/switched" "$src/bad.ts" "$path" "$(jq -nc --arg k "$entry" --argjson v "$value" \
    '{($k): ($v | not)} + (if $k == "strict" then {strictNullChecks: true} else {} end)')"
  switched=$code
  if [ "$bad" != 0 ] && [ -z "$codes" ]; then
    echo "$head DID NOT RUN, bad side exit $bad with no error in $path"; cat "$dir/bad/out.txt"; failed=1
  elif [ "$bad" = 0 ]; then
    echo "$head RED, the bad side passes"; failed=1
  elif [ "$good" != 0 ]; then
    echo "$head RED, the good side ends $good"; cat "$dir/good/out.txt"; failed=1
  elif [ "$cased" = 1 ] && casing_pair "$rule" "$pair"; then
    echo "$head NOT SHOWN on this disk, which tells case apart: bad side ${codes}good side 0, $entry switched $switched; prove-tsc-macos.sh shows it"
    cat "$dir/switched/out.txt"; apart=$((apart + 1))
  elif [ "$switched" != 0 ]; then
    echo "$head NOT TOLD APART, bad side ${codes}still ends $switched with $entry switched"
    cat "$dir/switched/out.txt"; failed=1
  else
    echo "$head green, bad side ${codes}good side 0, $entry switched 0"
  fi
done < <(tsc_bindings '.pair != null')

tsc_bindings '.pair == null' | while read -r rule _ entry _; do
  echo "$rule $entry: no pair, not shown"
done
# A pair lost on the way, by a changed file format, must not pass quietly.
# No mapfile: macOS runs this with bash 3.2.
rules=()
while read -r rule; do rules+=("$rule"); done < <(provable tsc)
want=$(cases tsc "${rules[@]}")
echo "tsc pairs: $ran run of $want, $apart of them not shown on this disk"
if [ "$want" = 0 ] || [ "$ran" != "$want" ]; then echo "::error::$ran tsc pairs run, the rulebook holds $want"; exit 1; fi
exit "$failed"
