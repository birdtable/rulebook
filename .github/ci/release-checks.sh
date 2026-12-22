# shellcheck shell=bash
# The two things release-build.sh holds a built release to. release-checks-test.sh plants a breach of each.

# The oldest engine a release may name: the gragas tag that reads this book. A release naming none, 0.0.0
# or another is refused.
min_engine=0.2.0

# engine_ok <bundle.json>
engine_ok() {
	local said
	said=$(jq -r '.tested_set.minimum_engine // ""' "$1")
	if [ "$said" != "$min_engine" ]; then
		echo "::error::the release's tested set names minimum_engine '$said', not $min_engine"
		return 1
	fi
}

# one_parent <repository> <tag> <source sha>: the tag's commit has exactly one parent, the commit the
# release was built from.
one_parent() {
	local parents
	parents=$(git -C "$1" rev-list --parents -n 1 "refs/tags/$2^{commit}" | cut -d' ' -f2-)
	if [ "$parents" != "$3" ]; then
		echo "::error::the tag $2's commit has the parents '$parents', not the one source commit $3"
		return 1
	fi
}
