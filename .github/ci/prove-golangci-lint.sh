#!/usr/bin/env bash
# The golangci-lint example pairs through golangci-lint itself: the preset as generated, the bound linter alone,
# over a module this script makes that holds one side of the pair at its pair_path. It is not gragas prove. The
# pairs are every golangci-lint binding with a pair whose rule is trial or active, read from the rulebook.
# A pair is green when its bad side ends with 1 and every issue, at least one, is the bound linter's and this
# rule's, and its good side ends with 0 and a report with no issue. Where a linter holds several rules and
# nothing in a message tells this rule's apart, the pair is "not told apart" and not green. A side without a
# report "did not run". Every pair runs; the exit is 1 when any is not green.
# Run from the repository's root by pairs.yml as the validate command of its call, after prepare.sh. That job
# sets up no go: the runner's go fetches the toolchain tools.yaml pins and checks it against Go's checksum
# database. golangci-lint comes from its release, checked against the sha256 tools.yaml pins. Nothing from the
# event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/golangci-lint.sh
want=$(pin go)
root=$(GOTOOLCHAIN="go$want" go env GOROOT)
export PATH="$root/bin:$PATH" GOTOOLCHAIN=local GOWORK=off
if [ "$(go env GOVERSION)" != "go$want" ]; then
  echo "::error file=tools.yaml::go is $(go env GOVERSION), not the pinned go$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/pairs-go.XXXXXX")
golangci_lint "$work"
echo "golangci-lint $lint_version"
lint=$work/golangci-lint
preset=presets/golangci-lint/.golangci.yml

# bound <jq test on a rule's status>: "<rule> <pair> <linter> <pair_path>" of each such golangci-lint pair.
bound() {
  jq -rn --slurpfile r rulebook/rules.jsonl --slurpfile b rulebook/bindings.jsonl '
    ($r | map({(.rule_id): .status}) | add) as $status
    | [$b[] | select(.tool_id == "golangci-lint" and .pair != null) | select($status[.rule_id] | '"$1"')
       | "\(.rule_id) \(.pair) \(.entry | split(":")[0]) \(.pair_path)"] | unique[]'
}

# rules_of <linter>: how many rules the linter holds: those the preset names on the line that enables it and
# those bindings.jsonl binds to it, whatever their status.
rules_of() {
  {
    sed -n "s/^    - $1 # //p" "$preset" | tr -d ' ' | tr ',' '\n'
    jq -r --arg l "$1" 'select(.tool_id == "golangci-lint" and (.entry | split(":")[0]) == $l) | .rule_id' rulebook/bindings.jsonl
  } | sort -u | grep -c .
}

# told <rule> <linter>: a jq test on an issue's .Text that holds for this rule's issues only, or nothing when
# the rulebook has nothing to tell them by.
told() {
  local rule=$1 linter=$2 names
  if [ "$(rules_of "$linter")" = 1 ]; then
    echo 'true'
    return
  fi
  case $linter in
    forbidigo | depguard)
      # The ban's own message names its rules, "<rule>: " or "<rule>, <rule>: ".
      names="${rule//./[.]}(, [a-z0-9.-]+)*: "
      if grep -qE "(msg|desc): \"([a-z0-9.-]+, )*$names" "$preset"; then echo ".Text | test(\"\\\\b$names\")"; fi
      ;;
    revive)
      # The preset's line for a revive rule names the rules it holds; revive starts a message with its name.
      names=$(sed -n 's/^        - name: \([a-z-]*\) # \(.*\)$/\1 \2/p' "$preset" |
        awk -v rule="$rule" '{ for (i = 2; i <= NF; i++) { w = $i; sub(/,$/, "", w); if (w == rule) { print $1; next } } }' |
        paste -sd'|')
      if [ -n "$names" ]; then echo ".Text | test(\"^($names): \")"; fi
      ;;
    staticcheck)
      # The preset's comment on staticcheck: the checks are code.format.2's, but ST1003 is code.naming.1's
      # and ST1005 go.errors.5's.
      case $rule in
        code.naming.1) echo '.Text | startswith("ST1003: ")' ;;
        go.errors.5) echo '.Text | startswith("ST1005: ")' ;;
        code.format.2) echo '.Text | test("^ST100[35]: ") | not' ;;
      esac
      ;;
    govet)
      # The preset's comment on govet: waitgroup is go.concurrency.2's, the default analyzers code.format.2's.
      case $rule in
        go.concurrency.2) echo '.Text | startswith("waitgroup: ")' ;;
        code.format.2) echo '.Text | startswith("waitgroup: ") | not' ;;
      esac
      ;;
  esac
}

green=0
total=0
notes=()

# named <rule> <pair>: for a pair of a linter that holds several rules and puts no rule in its message, the
# line of its bad side and the words that name this rule's fault there, written from the rule's statement:
# "<line> <linters run beside it, or -> <regex>".
named() {
  case "$1 $2" in
    # A directive that names no linter or gives no reason.
    "gates.exemptions.1 1") echo '6 - should (mention specific linter|provide explanation)' ;;
    # An unused directive: nolintlint reports one only when the linter it names runs.
    "gates.exemptions.2 1") echo '6 errcheck is unused( for linter "errcheck")?$' ;;
    # An error dropped; an unchecked type assertion (go.errors.3) has no "of".
    "go.errors.1 1") echo '6 - ^Error return value of ' ;;
    # A call that is not given its caller's context.
    "go.style.4 3") echo '21 - context' ;;
  esac
}

# side <module folder> <bad|good> <linter> <jq test>: prints the side's line; returns 0 when it is as it should be.
side() {
  local dir=$1 side=$2 linter=$3 test=$4 line=$5 words=$6 beside=$7 code=0 found
  (cd "$dir" && GOLANGCI_LINT_CACHE="$work/lint-cache" \
    "$lint" run --config .golangci.yml --enable-only "$linter${beside:+,$beside}" --output.json.path "$dir/out.json" ./...) >"$dir/out.txt" 2>&1 || code=$?
  if { [ "$code" != 0 ] && [ "$code" != 1 ]; } || ! found=$(jq -er '.Issues // [] | map("\(.FromLinter) at \(.Pos.Filename):\(.Pos.Line): \(.Text)") | join(" | ")' "$dir/out.json" 2>/dev/null); then
    echo "  $side: DID NOT RUN, exit $code"; cat "$dir/out.txt"; return 1
  fi
  if [ "$side" = good ]; then
    if [ "$code" = 0 ] && [ -z "$found" ]; then echo "  good: clean"; return 0; fi
  elif [ "$code" = 1 ] && jq -e --arg linter "$linter" --arg words "$words" --argjson line "${line:-0}" \
    ".Issues // [] | length > 0 and all(.FromLinter == \$linter and (${test:-true}))
      and (\$line == 0 or any(.Pos.Line == \$line and (.Text | test(\$words))))" "$dir/out.json" >/dev/null; then
    echo "  bad:  red $found"; return 0
  fi
  echo "  $side: NOT AS EXPECTED, exit $code: ${found:-no issue}"; cat "$dir/out.txt"; return 1
}

# stub_exp <module folder>: golang.org/x/exp/slices as far as a pair calls it, under vendor/: nothing is fetched.
stub_exp() {
  mkdir -p "$1/vendor/golang.org/x/exp/slices"
  printf 'package slices\n\nfunc Contains[E comparable](s []E, v E) bool {\n\tfor _, x := range s {\n\t\tif x == v {\n\t\t\treturn true\n\t\t}\n\t}\n\treturn false\n}\n' \
    >"$1/vendor/golang.org/x/exp/slices/slices.go"
  printf '\nrequire golang.org/x/exp v0.0.0\n' >>"$1/go.mod"
  printf '# golang.org/x/exp v0.0.0\n## explicit; go %s\ngolang.org/x/exp/slices\n' "$want" >"$1/vendor/modules.txt"
}

# module <folder> <rule> <pair> <bad|good> <pair_path>: the module that holds one side. A side that is a go.mod
# gets one file that imports every module it requires, each an empty package under vendor/: nothing is fetched.
module() {
  local dir=$1 from=rulebook/pairs/$2/$3/$4 path=$5 name version
  mkdir -p "$dir/$(dirname "$path")"
  cp "$preset" "$dir/.golangci.yml"
  if [ "$path" != go.mod ]; then
    printf 'module example.test/pair\n\ngo %s\n' "$want" >"$dir/go.mod"
    cp "$from.go" "$dir/$path"
    if grep -q '"golang.org/x/exp/slices"' "$from.go"; then stub_exp "$dir"; fi
    return
  fi
  mkdir -p "$dir/internal/ledger" "$dir/vendor"
  sed -e "s/^go .*/go $want/" -e '/^toolchain /d' "$from.mod" >"$dir/go.mod" || return 1
  : >"$dir/vendor/modules.txt"
  printf '// Package ledger imports what go.mod requires.\npackage ledger\n\n' >"$dir/internal/ledger/ledger.go"
  while read -r name version; do
    mkdir -p "$dir/vendor/$name"
    printf 'package stub\n' >"$dir/vendor/$name/stub.go"
    printf '# %s %s\n## explicit; go %s\n%s\n' "$name" "$version" "$want" "$name" >>"$dir/vendor/modules.txt"
    printf 'import _ "%s"\n' "$name" >>"$dir/internal/ledger/ledger.go"
  done < <(awk '$1 == "require" && NF == 3 { print $2, $3 }' "$dir/go.mod")
  # a replace of a module nothing requires stands in modules.txt on its own line
  sed -n 's/^replace \(.* => .*\)$/# \1/p' "$dir/go.mod" >>"$dir/vendor/modules.txt"
}

# run <rule> <pair> <linter> <pair_path>
run() {
  local rule=$1 pair=$2 linter=$3 path=$4 test one dir ok=1 line='' beside='' words=''
  total=$((total + 1))
  echo "$rule pair $pair, golangci-lint $linter"
  test=$(told "$rule" "$linter")
  read -r line beside words <<<"$(named "$rule" "$pair")"
  if [ -n "$line" ]; then test=true; fi
  if [ "$beside" = - ]; then beside=''; fi
  for one in bad good; do
    dir=$work/go/$rule/$pair/$one
    if ! module "$dir" "$rule" "$pair" "$one" "$path"; then
      echo "  $one: DID NOT RUN, no module could be made"; ok=0
    elif ! side "$dir" "$one" "$linter" "$test" "$line" "$words" "$beside"; then
      ok=0
    fi
  done
  if [ "$ok" = 0 ]; then
    notes+=("$rule $pair $linter: not green")
  elif [ -z "$test" ]; then
    notes+=("$rule $pair $linter: not told apart")
    echo "  not told apart: $linter holds several rules and no message of it names this one"
  else
    green=$((green + 1))
  fi
}

left=$(bound '. != "trial" and . != "active"')
if [ -n "$left" ]; then
  echo "not run, the rule is not trial or active:"; printf '%s\n' "$left" | cut -d' ' -f1-3
fi
list=$(bound '. == "trial" or . == "active"')
while read -r rule pair linter path; do
  run "$rule" "$pair" "$linter" "$path" </dev/null
done <<<"$list"

if [ "${#notes[@]}" -gt 0 ]; then printf '%s\n' "${notes[@]}"; fi
echo "golangci-lint pairs: $green of $total green (real tool, generated preset, own module; not gragas prove)"
[ "$total" -gt 0 ] && [ "$green" = "$total" ]
