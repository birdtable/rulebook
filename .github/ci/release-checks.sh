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

# source_of <repository> <main> <off main: refuse or report>: prints the commit a release is built from, the
# newest commit of main under HEAD. What HEAD adds on it may be the build's own files under .github and nothing
# else, so the checkout's pins are that commit's. A trial that adds more builds HEAD, which main_ok then reports.
source_of() {
	local base
	if ! base=$(git -C "$1" merge-base HEAD "$2"); then
		echo "::error::HEAD and $2 have no commit in common" >&2
		return 1
	fi
	if git -C "$1" diff --quiet "$base" HEAD -- . ':(exclude).github'; then
		echo "$base"
	elif [ "$3" = report ]; then
		git -C "$1" rev-parse HEAD
	else
		echo "::error::HEAD changes files outside .github since $base, its newest commit on main" >&2
		return 1
	fi
}

# main_ok <off main: refuse or report> <what> <yes or no>: a commit that is not on its main is refused, unless
# the run is a trial and says report. Any other word refuses.
main_ok() {
	if [ "$3" != yes ] && [ "$1" != report ]; then
		echo "::error::$2 is not on its main, so this build is not one to tag"
		return 1
	fi
}
