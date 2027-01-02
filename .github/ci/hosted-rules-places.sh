#!/usr/bin/env bash
# A made-up TypeScript project, set up as a user would on the committed book: for each of the three new rules, one
# bad file gives no finding while the project names no folder, and an error once it names it and holds the rule at
# error. It approves plugins, so it runs on a hosted runner alone.
# usage, from the repository's root: bash .github/ci/hosted-rules-places.sh <relative> <handler> <container>
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-rules-places.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh
relative=$1 handler=$2 container=$3

work=$(mktemp -d "${RUNNER_TEMP:?}/places.XXXXXX")
root=$PWD
pinned_node "$work"
samples_setup
folder=$work/project
# The three rules are in arch and tests, so the project follows those parts too.
set_up_parts=ts,arch,tests set_up "$folder" ts "ast-grep"
home=$work/home-project
failed=0

# look <when> <rule> <file at the project> <the pair's bad file> <wanted: 0 or some>
look() {
	local when=$1 rule=$2 file=$3 bad=$4 wanted=$5 code=0 out=$work/scan.json count
	mkdir -p "$folder/$(dirname "$file")"
	cp "$root/rulebook/pairs/$rule/$bad" "$folder/$file"
	in_project "$folder" "$home" ast-grep scan --json=compact "$file" >"$out" || code=$?
	rm "$folder/$file"
	echo "$when, $file: ast-grep ended $code: $(jq -r '[.[] | "\(.ruleId) \(.severity)"] | join(" | ")' "$out")"
	count=$(jq --arg prefix "${rule//./-}-" '[.[] | select((.ruleId | startswith($prefix)) and .severity == "error")] | length' "$out")
	case $wanted in
	0) [ "$count" = 0 ] ||{ echo "::error::$when, $file: wanted no finding"; failed=1; } ;;
	some) [ "$count" -gt 0 ] && [ "$code" != 0 ] || { echo "::error::$when, $file: wanted an error of $rule"; failed=1; } ;;
	esac
}
all() { # when wanted
	look "$1" "$relative" src/core/total.ts 1/bad.ts "$2"
	look "$1" "$handler" src/handlers/orders.ts 1/bad.ts "$2"
	look "$1" "$container" scripts/db.ts 1/bad.ts "$2"
	look "$1" "$container" scripts/local-db.sh 3/bad.sh "$2"
}

pin=$folder/.gragas/pin.json
jq --arg a "rule:$relative" --arg b "rule:$handler" --arg c "rule:$container" \
	'.level = ((.level // []) + [$a, $b, $c | {for: ., is: "error"}])' "$pin" >"$work/pin.level"
cp "$work/pin.level" "$pin"
cp "$pin" "$work/pin.unnamed"
jq '.rulebooks[0].places += {"alias-only-folders":["src/core/**"],"handler-folders":["src/handlers/**"],"container-free-folders":["scripts/**"]}' \
	"$work/pin.unnamed" >"$pin"
gg "$folder" preset --apply
# The cases say nothing unless the three rules' entries are in the project once the folders are named.
for rule in "$relative" "$handler" "$container"; do
	grep -rqF "${rule//./-}-" "$folder/.gragas/presets/ast-grep" ||
		{ echo "::error::no entry of $rule is placed with its folder named"; exit 1; }
done
all "the folder named" some

cp "$work/pin.unnamed" "$pin"
gg "$folder" preset --apply
all "no folder named" 0

exit "$failed"
