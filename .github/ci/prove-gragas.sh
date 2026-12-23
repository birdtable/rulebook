#!/usr/bin/env bash
# The example pairs of gragas's own checks, through gragas check in a project of its own. gragas prove runs the
# tools an approved plugin serves, and these checks are gragas itself. The pairs are every gragas binding with a
# pair whose rule is trial or active, read from the rulebook, and the pair of the rule named below whether its rule
# is proposed, trial or active.
# gragas check judges a project by a released rulebook, so each project pins the release named below by the hash
# its tag states. The rule, the binding and both sides of the pair must be the same in this checkout and in that
# release: a difference is red, for the result would not be this checkout's. The named rule's status alone may differ.
# A pair is green when
#   - its bad side has one message of this check for this rule, and it begins with the pair's file and the words the
#     check has for what is wrong there;
#   - its good side has none, and every other line of the two answers is the same;
#   - its good side, with the pair's own bad file laid beside it as a witness, has one message of this check, which
#     begins with the witness and the same words and does not name the pair's file.
# The witness is there because check's answer has no line for a check that ran and found nothing.
# An answer that lists gragas as not checked, no answer, a check this script has no words for, or a witness that is
# not found: "did not run", never green. Every pair runs. The exit is 1 when a pair of an active rule or of the named
# rule is not green, when the named rule has no pair, or when any pair differs from the release; a pair of another
# rule on trial is named apart in the sums and is not red. A row of the rulebook with a field of another form than
# this script expects ends it before that pair runs.
# Run from the repository's root by pairs.yml, after prepare.sh, with the gragas tools.yaml pins. Each gragas run
# gets an empty environment and a home of this script's own, so it has no approved plugin and needs none. The log
# gets rule, pair, check, file and result, and what gragas wrote only when a run of it did not end as this script
# expects, or, of two sides that differ in more than the check's message, what each has alone. Nothing from the
# event reaches this script.
set -euo pipefail
export LC_ALL=C

version=1.5.0
commit=5092af0d8eb7309dc083a4c21b4d2fa7c72965d9
hash=t2:ee81864c4a0dcbd41d86e5618eb4db102d258f3f60c92ed3462a833ebf7c58b1
source=https://github.com/birdtable/rulebook
# The rule whose pair must be green whatever its status here. The release has it on trial.
named=arch.ports.25

work=$(mktemp -d "${RUNNER_TEMP:?}/pairs-gragas.XXXXXX")
gragas=$(command -v gragas)
git_path=$(command -v git)
umask 022
mkdir "$work/home"
read -r _ said _ < <(env -i HOME="$work/home" PATH=/usr/bin:/bin "$gragas" version)
echo "gragas $said, rulebook v$version"

# The release's files, by the commit its tag names.
git init -q --bare "$work/release"
git -C "$work/release" fetch -q --depth 1 "$source" "refs/tags/v$version"
if [ "$(git -C "$work/release" rev-parse 'FETCH_HEAD^{commit}')" != "$commit" ]; then
  echo "::error::the tag v$version is not at the commit this script names"; exit 1
fi
git -C "$work/release" show "$commit:bundle.json" >"$work/bundle.json"

# bound <runs, or runs | not>: the rule, its status, the pair, the check and the pair_path of each gragas binding
# with a pair that this script runs, or does not. A tab stands between two fields, and @tsv writes a tab or a line
# break inside one as \t or \n, so a row is always one line of five fields.
bound() {
  jq -rn --arg named "$named" --slurpfile r rulebook/rules.jsonl --slurpfile b rulebook/bindings.jsonl '
    def runs: .[1] == "trial" or .[1] == "active" or (.[0] == $named and .[1] == "proposed");
    ($r | map({(.rule_id): .status}) | add) as $status
    | [$b[] | select(.tool_id == "gragas" and .pair != null)
       | [.rule_id, $status[.rule_id], .pair, .entry, .pair_path] | select('"$1"')] | unique[] | @tsv'
}

# formed <rule> <status> <pair> <check> <pair_path>: whether each field has the form this script expects.
re_rule='^[a-z0-9]+(\.[a-z0-9-]+)+$'
re_pair='^[1-9][0-9]*$'
re_path='^[a-z0-9_]+(/[a-z0-9_]+)*\.go$'
formed() {
  [[ $1 =~ $re_rule && $3 =~ $re_pair && $5 =~ $re_path ]] || return 1
  [[ $2 == trial || $2 == active || ($1 == "$named" && $2 == proposed) ]] || return 1
  [[ $4 == os-files || $4 == os-boundary ]]
}

# here <rule> <check> and there <rule> <check>: the rule, the kinds it is for, the kinds it exempts and its binding
# to the check, in one form, as this checkout has them and as the release has them. The named rule has no status in
# either, for it is run whatever that is.
here() {
  jq -nS --arg rule "$1" --arg check "$2" --arg named "$named" --slurpfile r rulebook/rules.jsonl --slurpfile b rulebook/bindings.jsonl \
    --slurpfile s rulebook/rule_scopes.jsonl --slurpfile e rulebook/exemptions.jsonl --slurpfile t rulebook/scope_tags.jsonl '
    def kinds: [.[] | select(.rule_id == $rule) | .scope_id as $id | $t[] | select(.scope_id == $id) | .tag_id | ltrimstr("kind.")] | sort;
    {rule: ($r[] | select(.rule_id == $rule) | {statement, status, strength}), scope: ($s | kinds), exempt: ($e | kinds),
     bindings: [$b[] | select(.rule_id == $rule and .tool_id == "gragas" and .entry == $check)
       | {pair, pair_path, run_point, rung, severity, target}]}
    | if $rule == $named then del(.rule.status) else . end'
}
there() {
  jq -S --arg rule "$1" --arg check "$2" --arg named "$named" '
    (.rules[] | select(.id == $rule)) as $r
    | {rule: ($r | {statement, status, strength}), scope: ($r.scope.kinds // [] | sort), exempt: [$r.exemptions[]?.kind] | sort,
     bindings: [.bindings[] | select(.rule == $rule and .tool == "gragas" and .key == $check)
       | {pair, pair_path, run_point, rung, severity, target: .target_type}]}
    | if $rule == $named then del(.rule.status) else . end' "$work/bundle.json"
}

# same <rule> <pair> <check>: whether the rule, the binding and both sides are the release's.
same() {
  local a b one
  a=$(here "$1" "$3") && b=$(there "$1" "$3") && [ -n "$a" ] && [ "$a" = "$b" ] || return 1
  for one in bad good; do
    git -C "$work/release" show "$commit:pairs/$1/$2/$one.go" | cmp -s - "rulebook/pairs/$1/$2/$one.go" || return 1
  done
}

# witness_path <check> <pair_path>: where the witness lies. gragas walks a project in name order and one file it
# cannot read ends the whole check, so a witness that comes after the pair's file is found only when that file was
# read: its name must sort after the pair's. os-files judges a file by itself, so the witness lies beside it.
# os-boundary judges a package as a whole, so the witness is a package of its own. Nothing for another check.
witness_path() {
  local at
  case $1 in
    os-files) at=$(dirname "$2")/witness.go ;;
    os-boundary) at=witness/witness.go ;;
    *) return 0 ;;
  esac
  if [[ $(printf '%s\n' "$2" "$at" | sort | tail -n 1) == "$at" && $at != "$2" ]]; then echo "$at"; fi
}

# words <check> <file>: how the check's message begins when the file has the bad side's fault, as gragas writes it.
# Stop is what the bad side of the one os-boundary pair exports. Nothing for another check.
words() {
  case $1 in
    os-files) echo "$2 names an operating system (" ;;
    os-boundary) echo "$2 exports Stop whose type names syscall or golang.org/x/sys" ;;
  esac
}

# project <folder> <rule> <pair_path>: an empty project that pins the release, of the kind the rule is for, if it is for one.
# gragas reads a pin only as one line with no space outside its strings and its members in byte order.
# A platform library spares its own folders in the two depguard lists of .golangci.yml, and os-boundary has a finding
# of its own when a list is left at $all. Without the file here, both sides would have that finding, and the good side
# would never be clean.
project() {
  local dir=$1 path=$3 kind list
  kind=$(jq -r --arg rule "$2" '.rules[] | select(.id == $rule) | .scope.kinds[0] // empty' "$work/bundle.json")
  mkdir -p "$dir/.gragas"
  git -C "$dir" init -q
  jq -nc --arg hash "$hash" --arg source "$source" --arg version "$version" --arg kind "$kind" '
    {content_hash: $hash, format: 1, rulebook: "gragas-rules", source: $source,
     tags: (["part:arch"] + if $kind == "" then [] else ["kind:" + $kind] end), version: $version}' >"$dir/.gragas/pin.json"
  if [ "$kind" = platform-library ]; then
    # shellcheck disable=SC2016 # $all is depguard's own word
    list='{files: ["$all", "!**/\($path | split("/")[0])/**", "!**/witness/**"]}'
    jq -n --arg path "$path" '{version: "2", linters: {settings: {depguard: {rules: {"os-host": '"$list"', "no-os-packages": '"$list"'}}}}}' \
      >"$dir/.golangci.yml"
  fi
}

# run_gragas <folder> <gragas arguments>
run_gragas() {
  local dir=$1
  shift
  (cd "$dir" && env -i HOME="$work/home" PATH=/usr/bin:/bin GRAGAS_GIT="$git_path" "$gragas" "$@")
}

# show <name> <file> <bytes, or 4000>: the start of what gragas wrote, without control characters, each line after
# the name, so that the runner reads no line of it as a command.
show() {
  { head -c "${3:-4000}" "$2"; echo; } | tr -d '\000-\010\013-\037\177' | sed -e '/^$/d' -e 's/##\[/## [/g' -e "s/^/    $1: /"
}

# ask <folder>: fetches the pinned release and checks the project. Sets code; the answer is <folder>.json. Returns
# 1 when there is no answer, or when it says a check of gragas's own was not made. What gragas wrote is shown then,
# and when check ends on another code than 0, 1 or 4: 4 is its end when a tool with bindings could not be asked, and
# with no approved plugin none can.
ask() {
  local answered=0
  code=0
  run_gragas "$1" fetch --apply >"$1.fetch" 2>&1 || code=$?
  if [ "$code" != 0 ]; then show fetch "$1.fetch"; code="$code at fetch"; return 1; fi
  run_gragas "$1" check --json >"$1.json" 2>"$1.err" || code=$?
  jq -e '.command == "check" and (.findings | type == "array") and (.not_checked | type == "array")
    and all(.not_checked[]; .tool != "gragas")' "$1.json" >/dev/null 2>&1 || answered=1
  if [ "$answered" != 0 ] || [[ $code != [014] ]]; then show check "$1.err"; show 'check --json' "$1.json"; fi
  return "$answered"
}

# own <answer> <rule> <check>: the messages of this check's findings for this rule, each without the rule and check
# it begins with, as a list. gragas joins all that one check finds for one rule into one message.
own() {
  jq -c --arg start "$2 (gragas $3): " '[.findings[] | select(.kind == "tool-config" and (.msg | startswith($start))) | .msg | ltrimstr($start)]' "$1"
}
# rest <answer> <rule> <check>: everything else the answer says, but the word it ends on.
rest() {
  jq -cS --arg start "$2 (gragas $3): " 'del(.word) | .findings |= map(select((.kind == "tool-config" and (.msg | startswith($start))) | not))' "$1"
}
# alone <folder> <side> <other side> <rule> <check>: prints what the rest of one side's answer has and the other's
# has not: how many rows, and each on a line after its field's name. A row is one of a list, such as a finding, or a
# field that is no list. 0 rows for both sides means the same rows in another number or order.
alone() {
  local file=$1/$2.alone
  rest "$1/$2.json" "$4" "$5" >"$1/$2.rest"
  rest "$1/$3.json" "$4" "$5" >"$1/$3.rest"
  jq -rn --slurpfile a "$1/$2.rest" --slurpfile b "$1/$3.rest" '
    $a[0] | to_entries[] | .key as $key | .value as $one | $b[0][$key] as $two
    | if ($one | type) == "array" and ($two | type) == "array" then ($one - $two)[] else select($one != $two) | $one end
    | "\($key): \(tojson)"' >"$file"
  echo "  $2 alone: $(wc -l <"$file") rows"
  show "$2 alone" "$file" 20000
}
# names <list> <words> <other file>: whether the list is one message that begins with the words and does not name
# the other file.
names() {
  jq -e --arg words "$2" --arg other "$3" 'length == 1 and $words != "" and (.[0] | startswith($words)) and ($other == "" or (.[0] | contains($other) | not))' <<<"$1" >/dev/null
}

# judge <rule> <pair> <check> <pair_path>: sets result to "green" or to what is wrong, and prints a line a side.
judge() {
  local rule=$1 pair=$2 check=$3 path=$4 dir=$work/projects/$1/$2 at one found
  result='not green'
  if ! same "$rule" "$pair" "$check"; then result="differs from v$version"; return; fi
  at=$(witness_path "$check" "$path")
  if [ -z "$at" ]; then result="did not run: check's answer doesn't show the read"; return; fi
  if [ -z "$(words "$check" "$path")" ]; then result='did not run: this script has no words for the check'; return; fi
  for one in bad good witness; do
    project "$dir/$one" "$rule" "$path"
    mkdir -p "$dir/$one/$(dirname "$path")"
    cp "rulebook/pairs/$rule/$pair/${one/witness/good}.go" "$dir/$one/$path"
    if [ "$one" = witness ]; then
      mkdir -p "$dir/$one/$(dirname "$at")"
      cp "rulebook/pairs/$rule/$pair/bad.go" "$dir/$one/$at"
    fi
    if ! ask "$dir/$one"; then echo "  $one: DID NOT RUN, exit $code"; result='did not run'; return; fi
    found=$(own "$dir/$one.json" "$rule" "$check")
    case $one in
      bad)
        if ! names "$found" "$(words "$check" "$path")" ''; then
          echo "  bad: NOT AS EXPECTED, $(jq length <<<"$found") messages of the check, exit $code"; return
        fi
        echo "  bad: red, the check's message names $path, exit $code"
        ;;
      good)
        if [ "$found" != '[]' ]; then echo "  good: NOT AS EXPECTED, $(jq length <<<"$found") messages of the check, exit $code"; return; fi
        echo "  good: no message of the check, exit $code"
        ;;
      witness)
        if ! names "$found" "$(words "$check" "$at")" "$path"; then
          echo "  good and witness: DID NOT RUN, the witness alone is not what was found, exit $code"; result='did not run'; return
        fi
        echo "  good and witness: the check's message names $at and not $path, exit $code"
        ;;
    esac
  done
  if [ "$(rest "$dir/bad.json" "$rule" "$check")" != "$(rest "$dir/good.json" "$rule" "$check")" ]; then
    result='not told apart'; echo "  the two sides differ in more than this check's message"
    alone "$dir" bad good "$rule" "$check"
    alone "$dir" good bad "$rule" "$check"
    return
  fi
  result=green
}

left=$(bound 'runs | not')
if [ -n "$left" ]; then echo "not run, the rule is not trial or active: $(wc -l <<<"$left") pairs"; fi
list=$(bound runs)
if [ -z "$list" ]; then echo "::error::the rulebook binds no pair to a check of gragas's own"; exit 1; fi

echo "The exit codes below are no evidence: a result is read from the check's messages alone."
declare -A green=([active]=0 [trial]=0 [named]=0) total=([active]=0 [trial]=0 [named]=0)
failed=0
row=0
notes=()
while IFS=$'\t' read -r rule status pair check path; do
  row=$((row + 1))
  if ! formed "$rule" "$status" "$pair" "$check" "$path"; then
    echo "::error::row $row of gragas's own pairs has a field of another form, so neither it nor a later pair is run"; exit 1
  fi
  count=$status mark=''
  if [ "$status" != active ]; then mark=", $status"; fi
  if [ "$rule" = "$named" ]; then count=named; fi
  echo "$rule pair $pair, gragas $check$mark"
  total[$count]=$((total[$count] + 1))
  judge "$rule" "$pair" "$check" "$path" </dev/null
  echo "  $result"
  if [ "$result" = green ]; then
    green[$count]=$((green[$count] + 1))
    continue
  fi
  notes+=("$rule $pair $check$mark: $result")
  if [ "$count" != trial ] || [ "$result" = "differs from v$version" ]; then failed=1; fi
done <<<"$list"
if [ "${total[named]}" = 0 ]; then notes+=("$named: no pair to run"); failed=1; fi

if [ "${#notes[@]}" -gt 0 ]; then printf '%s\n' "${notes[@]}"; fi
echo "gragas's own pairs, active rules: ${green[active]} of ${total[active]} green (gragas $said, rulebook v$version; not gragas prove)"
echo "gragas's own pairs, $named by name, whatever its status: ${green[named]} of ${total[named]} green"
echo "gragas's own pairs, other rules on trial: ${green[trial]} of ${total[trial]} green, red here only when one differs from the release"
exit "$failed"
