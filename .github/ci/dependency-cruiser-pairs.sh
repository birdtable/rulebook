#!/usr/bin/env bash
# The example pairs of every dependency-cruiser binding that names one, through the tool: each side's folder stands
# at its binding's pair_path, under a config made from that binding's own entry and options and no other rule. The
# bad side is red by the bound rule alone, the good side is clean, and the bad side is clean again with that one rule
# out. A side whose folder is missing, that imports a file its folder does not hold, or that the tool did not read
# whole is a failure by name, never passed over.
#
# The lines count from the binding: they say what the bound rule does with the pair, not that gragas has shown it.
#
# The tool comes from the lock birdtable/gragas-plugins holds on main in tools/dependency-cruiser, whose sha256 is
# named below, so another lock stops the run. It is installed with no install script run, on a hosted runner alone.
# Run from the repository's root by pairs.yml, on the node tools.yaml pins.
set -eo pipefail
if [ "${GITHUB_ACTIONS:-}" != true ]; then
  echo "this script installs a package, and runs on a hosted runner alone"; exit 1
fi
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/depcruise.XXXXXX")
failed=0
ran=0

lock=https://raw.githubusercontent.com/birdtable/gragas-plugins/main/tools/dependency-cruiser
mkdir "$work/node"
for file in package.json package-lock.json; do
  curl --fail --silent --show-error --location --output "$work/node/$file" "$lock/$file"
done
echo "e3a56aee6f0c0ee7944057b5fc70c26fa85b41cd74ac1961d25342e78b6bc588  $work/node/package-lock.json" | sha256sum --check --quiet
npm ci --prefix "$work/node" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
tool=$work/node/node_modules/.bin/depcruise

echo "commit $(git rev-parse HEAD)"
echo "node $(node --version), dependency-cruiser $(node -p "require('$work/node/node_modules/dependency-cruiser/package.json').version")"

# cruise <folder> <config> <pair_path>: the report of one run, in <config>.report. It fails, and says why, unless
# every file under pair_path was read and every relative import there names a file.
cruise() {
  local dir=$1 config=$2 path=$3 code=0 report=$1/$2.report file missing
  (cd "$dir" && "$tool" --no-cache --output-type json -c "$config" "$path") >"$report" 2>"$report.err" || code=$?
  if [ "$code" != 0 ] || ! jq -e '.summary.violations | type == "array"' "$report" >/dev/null 2>&1; then
    echo "NO REPORT, exit $code"; cat "$report.err"; return 1
  fi
  while read -r file; do
    if ! jq -e --arg file "$file" 'any(.modules[]; .source == $file)' "$report" >/dev/null; then
      echo "NOT READ: $file"; return 1
    fi
  done < <(cd "$dir" && find "$path" -type f | sort)
  missing=$(jq -r '[.modules[] | .source as $from | .dependencies[]
    | select(.couldNotResolve and (.module | startswith("."))) | "\($from) imports \(.module)"] | join(" | ")' "$report")
  if [ -n "$missing" ]; then
    echo "LACKS A FILE: $missing"; return 1
  fi
}

# found <report>: its violations on one line.
found() {
  jq -r '.summary.violations | map("\(.rule.name) (\(.rule.severity)) \(.from) -> \(.to)") | join(" | ")' "$1"
}

# side <folder> <bad|good> <entry> <severity> <pair_path>
side() {
  local dir=$1 side=$2 entry=$3 severity=$4 path=$5 why said
  if ! why=$(cruise "$dir" bound.json "$path"); then
    echo "  $side: $why"; failed=1; return
  fi
  said=$(found "$dir/bound.json.report")
  if [ "$side" = good ]; then
    if [ -z "$said" ]; then
      echo "  good: clean"
    else
      echo "  good: NOT CLEAN: $said"; failed=1
    fi
    return
  fi
  if jq -e --arg entry "$entry" --arg severity "$severity" \
    '.summary.violations | length > 0 and all(.rule.name == $entry and .rule.severity == $severity)' \
    "$dir/bound.json.report" >/dev/null; then
    echo "  bad:  red $said"
  else
    echo "  bad:  NOT AS EXPECTED: ${said:-no violation}"; failed=1
  fi
  if ! why=$(cruise "$dir" without.json "$path"); then
    echo "  bad without $entry: $why"; failed=1; return
  fi
  said=$(found "$dir/without.json.report")
  if [ -z "$said" ]; then
    echo "  bad without $entry: clean"
  else
    echo "  bad without $entry: NOT CLEAN: $said"; failed=1
  fi
}

jq -c 'select(.tool_id == "dependency-cruiser")' rulebook/bindings.jsonl >"$work/bindings.jsonl"
while read -r binding <&3; do
  rule=$(jq -r .rule_id <<<"$binding")
  pair=$(jq -r '.pair // empty' <<<"$binding")
  entry=$(jq -r .entry <<<"$binding")
  path=$(jq -r '.pair_path // empty' <<<"$binding")
  if [ -z "$pair" ]; then
    echo "$rule, dependency-cruiser $entry: the binding names no pair"; continue
  fi
  echo "$rule pair $pair, dependency-cruiser $entry"
  ran=$((ran + 1))
  # The config's word for a level.
  severity=$(jq -r 'if .severity == "warning" then "warn" else .severity end' <<<"$binding")
  for s in bad good; do
    dir=$work/pairs/$rule/$pair/$s
    mkdir -p "$dir"
    if [ -z "$path" ] || ! cp -R "rulebook/pairs/$rule/$pair/$s" "$dir/$path"; then
      echo "  $s: NO PAIR FOLDER"; failed=1; continue
    fi
    jq --arg severity "$severity" \
      '{forbidden: [{name: .entry, severity: $severity, from: (.options // {}), to: .entry_value}]}' \
      <<<"$binding" >"$dir/bound.json"
    echo '{"forbidden": []}' >"$dir/without.json"
    side "$dir" "$s" "$entry" "$severity" "$path"
  done
done 3<"$work/bindings.jsonl"

if [ "$ran" = 0 ]; then
  echo "no dependency-cruiser binding with a pair was read, so nothing ran"; exit 1
fi
echo "from the binding: $ran pairs"
exit "$failed"
