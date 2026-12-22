# shellcheck shell=bash
# What release-build.sh holds a built release to. release-checks-test.sh plants a breach of each.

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

# no_change <what the second plan said> <version>: a plan against the release just built finds nothing to
# release.
no_change() {
	if ! grep -q -F -- "nothing to release: nothing changed since $2" <<<"$1"; then
		echo "::error::a second plan, against the release just built, does not say that nothing changed"
		return 1
	fi
}

# on_main <repository> <commit> <main>: says yes or no, whether the commit is main or lies before it.
on_main() {
	if git -C "$1" merge-base --is-ancestor "$2" "$3" 2>/dev/null; then echo yes; else echo no; fi
}

# main_ok <off main: refuse or report> <what> <yes or no>: a commit that is not on its main is refused, unless
# the run is a trial and says report. Any other word refuses.
main_ok() {
	if [ "$3" != yes ] && [ "$1" != report ]; then
		echo "::error::$2 is not on its main, so this build is not one to tag"
		return 1
	fi
}
