# A stand-in for the project's selector: no changed path has a place in its map.
list() { printf '%s' "$1" | jq -Rsc 'split("\n") | map(select(. != ""))'; }
changed=$(git status --porcelain --untracked-files=all | cut -c4- | grep -v '^\.gragas/')
all='a_test
b_test'
chosen='' reasons=''
if [ -n "$changed" ]; then chosen="$all" reasons="$changed"; fi
printf '{"changed":%s,"unplaced":%s,"chosen":%s,"all":%s,"reasons":%s}\n' \
  "$(list "$changed")" "$(list "$changed")" "$(list "$chosen")" "$(list "$all")" "$(list "$reasons")"
