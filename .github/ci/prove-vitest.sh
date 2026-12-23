#!/usr/bin/env bash
# The vitest example pairs through vitest itself, over folders this script makes. It is not gragas prove. The
# pairs are every vitest binding with a pair whose rule is trial or active, read from the rulebook.
# A pair over a source file stands at its pair_path under the preset in presets/vitest. It is green when its bad
# side ends with 1 and every test file, at least one, fails for a global it did not import and no test ran, and
# its good side ends with 0 and at least one test passed.
# A pair over passWithNoTests is a setting, so what is proved is the setting's effect over one folder with no
# test file: the good config ends other than 0 and says no test files were found, the bad config ends 0 and says
# the same, and the same folder with one passing test ends 0 under the good config. The same end on both sides
# is "not told apart". Any other end "did not run", and so does a pair over a setting this script has no proof
# for. Every pair runs; the exit is 1 when any is not green.
# vitest comes from the lock file of checkers-held/eslint-plugin with no install script run. Run from the
# repository's root by pairs.yml, after prepare.sh, on the node tools.yaml pins. Nothing from the event reaches
# this script.
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
root=$(pwd)
work=$(mktemp -d "${RUNNER_TEMP:?}/pairs-vitest.XXXXXX")
cp checkers-held/eslint-plugin/package.json checkers-held/eslint-plugin/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
vitest=$work/node_modules/vitest/vitest.mjs
locked=$(jq -er '.packages["node_modules/vitest"].version' "$work/package-lock.json")
said=$(node "$vitest" --version)
case $said in
  "vitest/$locked "*) echo "vitest $locked" ;;
  *) echo "::error::vitest says $said, not the locked $locked"; exit 1 ;;
esac

# bound <jq test on a rule's status>: "<rule> <pair> <pair_path> <entry>" of each such vitest pair.
bound() {
  jq -rn --slurpfile r rulebook/rules.jsonl --slurpfile b rulebook/bindings.jsonl '
    ($r | map({(.rule_id): .status}) | add) as $status
    | [$b[] | select(.tool_id == "vitest" and .pair != null) | select($status[.rule_id] | '"$1"')
       | "\(.rule_id) \(.pair) \(.pair_path) \(.entry)"] | unique[]'
}

green=0
total=0
notes=()

# side <folder> <bad|good>: prints the side's line; returns 0 when it is as it should be.
side() {
  local dir=$1 side=$2 code=0 found
  node "$vitest" run --root "$dir" --config "$dir/vitest.config.mjs" --reporter=json --outputFile="$dir/out.json" \
    >"$dir/out.txt" 2>&1 || code=$?
  if { [ "$code" != 0 ] && [ "$code" != 1 ]; } || ! found=$(jq -er '"\(.numTotalTests) tests, \(.numPassedTests) passed; " + ([.testResults[] | "\(.status) \(.message)"] | join(" | "))' "$dir/out.json" 2>/dev/null); then
    echo "  $side: DID NOT RUN, exit $code"; cat "$dir/out.txt"; return 1
  fi
  if [ "$side" = good ]; then
    if [ "$code" = 0 ] && jq -e '.success and .numPassedTests > 0 and .numPassedTests == .numTotalTests' "$dir/out.json" >/dev/null; then
      echo "  good: clean, $found"; return 0
    fi
  elif [ "$code" = 1 ] && jq -e '.numTotalTests == 0 and (.testResults | length > 0 and
    all(.status == "failed" and (.message | test("^(test|it|expect|describe) is not defined"))))' "$dir/out.json" >/dev/null; then
    echo "  bad:  red $found"; return 0
  fi
  echo "  $side: NOT AS EXPECTED, exit $code: $found"; cat "$dir/out.txt"; cat "$dir/out.json"; return 1
}

# module <folder> <rule> <pair> <bad|good> <pair_path>: the folder that holds one side, with the preset as its
# config and the module the test imports. vitest is found in the folders above.
module() {
  local dir=$1 path=$5 from=$root/rulebook/pairs/$2/$3/$4
  mkdir -p "$dir/$(dirname "$path")" || return 1
  cp "$from.${path##*.}" "$dir/$path" || return 1
  printf 'export { default } from "%s";\n' "$root/presets/vitest/shared.mjs" >"$dir/vitest.config.mjs"
  printf 'export function total(prices: number[]): number {\n  return prices.reduce((sum, price) => sum + price, 0);\n}\n' \
    >"$dir/$(dirname "$path")/basket.ts"
}

# effect <folder> <config>: one vitest run over the folder; sets code and keeps what it said in <folder>/out.txt.
effect() {
  code=0
  node "$vitest" run --root "$1" --config "$2" >"$1/out.txt" 2>&1 || code=$?
  grep -q 'No test files found' "$1/out.txt" && none=yes || none=no
}

# setting <rule> <pair> <pair_path>: the setting's effect over a folder with no test file; returns 0 when green,
# and leaves what it is otherwise in verdict.
setting() {
  local from=$root/rulebook/pairs/$1/$2 path=$3 dir=$work/pairs/$1/$2/setting badCode badNone goodCode goodNone
  verdict="did not run"
  if ! mkdir -p "$dir/bad" "$dir/good" || ! cp "$from/bad.${path##*.}" "$dir/bad/$path" ||
    ! cp "$from/good.${path##*.}" "$dir/good/$path"; then
    echo "  DID NOT RUN, no folder could be made"; return 1
  fi
  effect "$dir/bad" "$dir/bad/$path"; badCode=$code badNone=$none
  [ "$badNone" = yes ] || cat "$dir/bad/out.txt"
  effect "$dir/good" "$dir/good/$path"; goodCode=$code goodNone=$none
  [ "$goodNone" = yes ] || cat "$dir/good/out.txt"
  echo "  the setting's effect, no test file: bad config ends $badCode, good config ends $goodCode"
  if [ "$badNone" != yes ] || [ "$goodNone" != yes ]; then
    echo "  DID NOT RUN, a side did not say that no test files were found"; return 1
  fi
  if [ "$badCode" != 0 ] || [ "$goodCode" = 0 ]; then
    if [ "$badCode" = "$goodCode" ]; then
      verdict="not told apart"; echo "  not told apart: both configs end $goodCode"
    else
      echo "  DID NOT RUN, not the ends of the setting"
    fi
    cat "$dir/bad/out.txt" "$dir/good/out.txt"; return 1
  fi
  printf 'import { expect, test } from "vitest";\ntest("adds", () => expect(1 + 1).toBe(2));\n' >"$dir/good/one.test.mjs"
  effect "$dir/good" "$dir/good/$path"
  if [ "$code" != 0 ]; then
    echo "  DID NOT RUN, the good config ends $code with one passing test"; cat "$dir/good/out.txt"; return 1
  fi
  echo "  the good config ends 0 with one passing test"
}

# source_pair <rule> <pair> <pair_path>: both sides of a pair over a source file; returns 0 when green.
source_pair() {
  local one dir ok=0
  verdict="not green"
  for one in bad good; do
    dir=$work/pairs/$1/$2/$one
    if ! module "$dir" "$1" "$2" "$one" "$3"; then
      echo "  $one: DID NOT RUN, no folder could be made"; ok=1
    elif ! side "$dir" "$one"; then
      ok=1
    fi
  done
  return "$ok"
}

# run <rule> <pair> <pair_path> <entry>
run() {
  local rule=$1 pair=$2 path=$3 entry=$4 proof=source_pair
  total=$((total + 1))
  echo "$rule pair $pair, vitest"
  if [[ $path =~ (^|/)vite(st)?[.]([^/]*[.])?(config|workspace)[.] ]]; then
    proof=setting
    if [ "$entry" != passWithNoTests ]; then
      echo "  DID NOT RUN, this script has no proof for the setting $entry"
      notes+=("$rule $pair vitest: did not run")
      return
    fi
  fi
  if "$proof" "$rule" "$pair" "$path"; then
    green=$((green + 1))
  else
    notes+=("$rule $pair vitest: $verdict")
  fi
}

left=$(bound '. != "trial" and . != "active"')
if [ -n "$left" ]; then
  echo "not run, the rule is not trial or active:"; printf '%s\n' "$left" | cut -d' ' -f1-2
fi
list=$(bound '. == "trial" or . == "active"')
while read -r rule pair path entry; do
  if [ -n "$rule" ]; then run "$rule" "$pair" "$path" "$entry" </dev/null; fi
done <<<"$list"

if [ "${#notes[@]}" -gt 0 ]; then printf '%s\n' "${notes[@]}"; fi
echo "vitest pairs: $green of $total green (real tool, own folder; not gragas prove)"
[ "$total" -gt 0 ] && [ "$green" = "$total" ]
