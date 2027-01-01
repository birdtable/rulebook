#!/usr/bin/env bash
# Records the reviews of the checkers listed below: gragas release review, with gragas at the pin, over the
# checkers built as release.sh builds them. It plans every review first, and one digest that is not the listed
# one ends it red with nothing recorded. It writes history.jsonl in a clone, prints the added lines and pushes
# nothing. A person takes the lines from the log. Run from the repository's root, on a hosted runner alone.
set -euo pipefail
umask 022
. .github/ci/pins.sh

fail() {
	echo "::error::$1"
	exit 1
}
[ "${GITHUB_ACTIONS:-}" = true ] || fail "this records reviews and runs on a hosted runner alone"

# One line a checker: its name and the digest of the files that were read.
reviewed=$(
	cat <<'LIST'
rulebook-checks sha256:b198d785ab6b0fcebdc5ce7ccdfb7d7e6af0e27315e9f0c71c1599d0b7261bbe
dependency-records sha256:b964bc4ae23fe44856260341f6ffbfcc465e451b2f043e4f5049814daf55c413
gate-records sha256:7658a826c21802a0af9ddc80b6857a2fb7b3a8b023b841f00c0ff41feb53f0aa
copied-files sha256:345b3a6305471e532ceccf950d9d618ff8d35c359bba65ecfe1ca09091426fa0
measure-records sha256:e7bbb9b0b0215ffec20ab58f85ee7e1824da8803c784474027f38482b9e17c16
go-analyzers sha256:1994c2534740b826ade5bdde43080da52b045105f9570cbabe69c9d77efdd41a
eslint-plugin sha256:72ef274ecb7f0a721f9412f58374e30d075776d587f3a9ea092c800f898cf8aa
command-tree sha256:427ea1049915299390dedc56b4b64e90cfe8ae8791e2bdb292c4655af5f50e5a
lint-reports sha256:068093ff2aa9a34c0f8fa51270b8ddce529e5ae7b306372c1df8e8f193996d91
layers sha256:729b39691d77c36f23a2fbab68067cea2e213a79c71544898ad846e1b6f4e556
structure sha256:f358cd668a7b6bce32c1544c5fb7848da8d2203c7ef6fa6c13def07f0d821155
LIST
)
reviewer=agent-reviewer
count=$(grep -c . <<<"$reviewed") || fail "no checker is listed"
bad=$(grep -v -x -E '[a-z0-9-]+ sha256:[0-9a-f]{64}' <<<"$reviewed") && fail "not a name and a digest: $bad"
[ -z "$(cut -d' ' -f1 <<<"$reviewed" | sort | uniq -d)" ] || fail "a checker is listed twice"

work=$(mktemp -d "${RUNNER_TEMP:?}/record.XXXXXX")
pinned_node "$work"
bash .github/ci/gragas-build.sh "$work/engine"
git=$(command -v git)
git clone -q . "$work/clone"
git -C "$work/clone" config user.name 'github-actions[bot]'
git -C "$work/clone" config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git clone -q . "$work/checkers-src"
(cd "$work/checkers-src" && bash .github/ci/checkers-build.sh "$work/checkers")
# gragas holds each checker it is given to the checkout's own folder, and no built dist is committed: as in
# release.sh, the clone gets it, and the clone's own exclude file keeps it out of what changed.
for dir in "$work"/checkers/*/; do
	name=$(basename "$dir")
	[ ! -d "$dir/dist" ] || {
		cp -R "$dir/dist" "$work/clone/checkers/$name/dist"
		echo "/checkers/$name/dist/" >>"$work/clone/.git/info/exclude"
	}
done
mkdir "$work/home"

# review <checker> [--apply]: the folders as release.sh gives them to gragas.
review() {
	(cd "$work/clone" && env -i HOME="$work/home" PATH=/usr/bin:/bin GRAGAS_GIT="$git" "$work/engine/gragas" release review "$@" \
		--checkers ../checkers --go-analyzers ../checkers-src/checkers/go-analyzers --reviewer "$reviewer" </dev/null 2>&1)
}

differs=0
while read -r name digest <&3; do
	echo "--- planning $name"
	# A run without --apply exits as declined.
	said=$(review "$name") || true
	echo "$said"
	got=$(sed -n -E 's/^.*their digest: (sha256:[0-9a-f]{64}).*$/\1/p' <<<"$said")
	if [ "$got" != "$digest" ]; then
		echo "::error::$name: the files sum to ${got:-no digest read}, not to $digest"
		differs=1
	fi
done 3<<<"$reviewed"
[ "$differs" = 0 ] || fail "nothing is recorded"

while read -r name digest <&3; do
	echo "--- recording $name"
	review "$name" --apply || fail "$name: the review is not recorded"
done 3<<<"$reviewed"

changed=$(git -C "$work/clone" status --porcelain --untracked-files=all)
[ "$changed" = " M rulebook/history.jsonl" ] || fail "more or less than history.jsonl changed: $changed"
[ "$(git -C "$work/clone" diff --numstat)" = "$count"$'\t0\trulebook/history.jsonl' ] ||
	fail "history.jsonl did not grow by $count lines alone"
file=$work/clone/rulebook/history.jsonl
recorded=$(tail -n "$count" "$file" | jq -r 'select(.kind == "checker-review" and .who == "agent-reviewer") | "\(.entity | ltrimstr("checker:")) \(.reviewed)"')
[ "$recorded" = "$reviewed" ] || fail "the added lines are not the listed reviews"

echo "== history.jsonl sha256 $(sha256sum "$file" | cut -d' ' -f1)"
echo "== added lines"
tail -n "$count" "$file"
echo "== end of added lines"
