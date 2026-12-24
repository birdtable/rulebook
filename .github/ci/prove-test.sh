#!/usr/bin/env bash
# Tries the judgements of prove.sh with input they must accept and input they must reject, on a planted book
# and planted reports. prove-golangci-lint.sh runs this before it adds the shards up. Run from the
# repository's root.
set -euo pipefail
. .github/ci/prove.sh

work=$(mktemp -d "${TMPDIR:-/tmp}/prove-test.XXXXXX")

# expect <0 or 1> <case> <command...>
expect() {
	local want=$1 name=$2 got=0
	shift 2
	"$@" >"$work/said" 2>&1 || got=1
	if [ "$got" != "$want" ]; then
		cat "$work/said"
		echo "::error::prove-test: case '$name' returned $got instead of $want"
		exit 1
	fi
	echo "prove-test: ok: $name"
}

# The book: three judged rules of one pair each, one of two pairs, and a proposed one.
mkdir -p "$work/book/rulebook/a/b/rules"
rule() {
	local id=$1 status=$2
	shift 2
	jq -nc --arg i "$id" --arg s "$status" \
		'{id: $i, status: $s, bindings: [$ARGS.positional[] | {tool: "lint", entry: ., pair: 1}]}' --args "$@"
}
{
	rule r.1 active one
	rule r.2 active two
	rule r.3 trial three more
	rule r.4 proposed four
} >"$work/book/rulebook/a/b/rules/x.jsonl"
cd "$work/book"
cannot_run=$work/cannot-run.txt
printf '# a comment\n\nlint r.2 two\nother r.9 nine\n' >"$cannot_run"

# report <file> <rule> <entry> <result>...: a report of those cells, each "not run" one with a failed tool.
report() {
	local file=$1
	shift
	jq -nc '{data: {cells: [$ARGS.positional as $a | range(0; $a | length; 3) | $a[.:. + 3]
		| {rule: .[0], entry: ("lint source: " + .[1]), tool: "lint", result: .[2],
			reason: (if .[2] == "not run" then "tool failed" else null end)}]}}' --args "$@" >"$file"
}
judge() { judge_report lint "$work/$1.json" r.1 r.2 r.3; }
good=(r.1 one pass r.2 two 'not run' r.3 three pass r.3 more pass)

report "$work/listed.json" "${good[@]}" r.4 four pass
expect 0 "the listed cell and no other does not pass, and another rule's cell is not judged" judge listed
report "$work/more.json" r.1 one 'not run' r.2 two 'not run' r.3 three pass r.3 more pass
expect 1 "one more cell does not run" judge more
report "$work/fewer.json" r.1 one pass r.2 two pass r.3 three pass r.3 more pass
expect 1 "a listed cell passes" judge fewer
report "$work/blind.json" r.1 one pass r.2 two fail r.3 three pass r.3 more pass
expect 1 "a listed cell ends another way" judge blind
report "$work/red.json" r.1 one fail r.2 two 'not run' r.3 three pass r.3 more pass
expect 1 "a case fails" judge red
report "$work/short.json" r.1 one pass r.2 two 'not run' r.3 three pass
expect 1 "a cell is missing" judge short
printf '{}\n' >"$work/empty.json"
expect 1 "a report without cells" judge empty

# The blinded run counts only a cell that failed, and a list with no rule to blind is red.
said() { judge "$1" >"$work/$1.txt" || true; red_for r.1 "$work/$1.txt"; }
report "$work/failed.json" r.1 one fail r.2 two 'not run' r.3 three pass r.3 more pass
expect 0 "a blinded rule whose cell fails" said failed
report "$work/unrun.json" r.1 one 'not run' r.2 two 'not run' r.3 three pass r.3 more pass
expect 1 "a blinded rule whose cell is not run" said unrun
report "$work/gone.json" r.2 two 'not run' r.3 three pass r.3 more pass
expect 1 "a blinded rule without a cell" said gone
mkdir -p rulebook/pairs/r.1/1 rulebook/pairs/r.2/1
touch rulebook/pairs/r.1/1/bad.go rulebook/pairs/r.2/1/bad.go
blinds() { [ "$(to_blind lint "$@")" = "2 r.1 1" ]; }
expect 0 "the first rule that can be blinded" blinds r.2 r.1
expect 1 "no rule can be blinded" to_blind lint r.2 r.3

expect 0 "a list whose rows all name a judged binding" list_held lint
printf 'lint r.4 four\n' >"$cannot_run"
expect 1 "a row for a rule that is not judged" list_held lint
printf 'lint r.1 gone\n' >"$cannot_run"
expect 1 "a row for an entry the rule does not bind" list_held lint
printf 'lint r.1\n' >"$cannot_run"
expect 1 "a row without an entry" list_held lint
printf 'lint r.2 two\n' >"$cannot_run"

# The shards line counts only under the job asked for.
printf '  other:\n        shard: [1, 2]\n  lint:\n        shard: [1, 2, 3]\n' >"$work/ci.yml"
expect 0 "the job runs the shards" whole_list lint 3 success "$work/ci.yml" lint
expect 1 "only another job holds the shard line" whole_list lint 2 success "$work/ci.yml" lint
expect 1 "a job that is not there" whole_list lint 3 success "$work/ci.yml" gone
expect 1 "the shards did not all pass" whole_list lint 3 failure "$work/ci.yml" lint
expect 1 "the shards were skipped" whole_list lint 3 skipped "$work/ci.yml" lint

# No listed cell is one that nothing runs.
while read -r tool rule _; do
  [ "$tool" = golangci-lint ] || continue
  if ! grep -qE "^go_(mod_|cap_|exp_|project_)?pair ${rule//./\\.} " .github/ci/pairs-tools.sh; then
    echo "::error::$rule is listed as not run and pairs-tools.sh does not run it"; exit 1
  fi
done < <(grep -v '^#' .github/ci/cannot-run.txt)
echo "every listed cell is run by pairs-tools.sh"

