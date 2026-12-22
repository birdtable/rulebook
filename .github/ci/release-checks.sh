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

# clean_of <folder> <path>...: no file under the folder holds one of the paths, which are the build machine's.
clean_of() {
	local folder=$1 path found
	shift
	for path in "$@"; do
		if [ -z "$path" ]; then
			echo "::error::an empty path cannot be looked for"
			return 1
		fi
		found=$(grep -r -l -F -- "$path" "$folder") || true
		if [ -n "$found" ]; then
			echo "::error::these built files hold the build machine's path $path: $found"
			return 1
		fi
	done
}

# pick_run <runs.json> <commit>: prints the one run a release's artifact may be taken from: this repository's
# own release-build run of a push to release_branch, green, at that commit. Anybody's pull request can make an
# artifact of the same name with its own script, so no other run counts.
release_branch=release-build/1.5.0-tables
pick_run() {
	local id
	id=$(jq -r --arg sha "$2" --arg branch "$release_branch" '[.workflow_runs[]
		| select(.repository.full_name == "birdtable/rulebook" and .head_repository.full_name == "birdtable/rulebook"
			and .path == ".github/workflows/release-build.yml" and .event == "push" and .head_branch == $branch
			and .head_sha == $sha and .conclusion == "success")
		| .id] | first // empty' "$1") || return 1
	if [ -z "$id" ]; then
		echo "::error::no green run of a push to $release_branch at $2, so there is no artifact to take" >&2
		return 1
	fi
	echo "$id"
}

# tag_facts <clone> <bundle>: prints what the one tag of the bundle releases: its name, its commit's tree,
# parents and message, and its own message. Two builds of one commit give the same lines.
tag_facts() {
	local ref
	ref=$(git -C "$1" bundle list-heads "$2" | cut -d' ' -f2) || return 1
	case $ref in
	refs/tags/v*) ;;
	*)
		echo "::error::the bundle $2 does not hold one version tag alone" >&2
		return 1
		;;
	esac
	if [ "$(wc -l <<<"$ref")" != 1 ]; then
		echo "::error::the bundle $2 does not hold one version tag alone" >&2
		return 1
	fi
	git -C "$1" fetch -q "$2" "+$ref:$ref" || return 1
	echo "$ref"
	git -C "$1" log -1 --format='tree %T%nparents %P%n%B' "$ref^{commit}"
	git -C "$1" for-each-ref --format='%(contents)' "$ref"
}

# take_ok <repository> <head> <source> <main>: the run's commit <head> builds <source>, main's commit, and
# adds nothing outside .github to it; and main, as it is now, holds nothing outside .github that <source>
# lacks, so what is released is what main holds.
take_ok() {
	if [ "$(git -C "$1" merge-base "$2" "$4")" != "$3" ]; then
		echo "::error::$3 is not the newest commit of main under $2"
		return 1
	fi
	if ! git -C "$1" diff --quiet "$3" "$2" -- . ':(exclude).github'; then
		echo "::error::$2 changes files outside .github on top of $3"
		return 1
	fi
	if ! git -C "$1" diff --quiet "$3" "$4" -- . ':(exclude).github'; then
		echo "::error::main has moved past $3 with files the release holds: build again"
		return 1
	fi
}

# job_green <jobs.json> <name>: the run holds one job of that name and it ended green. A run whose second job
# was skipped ends green too.
job_green() {
	local said
	said=$(jq -r --arg name "$2" '[.jobs[] | select(.name == $name) | .conclusion // "unended"] | join(",")' "$1") || return 1
	if [ "$said" != success ]; then
		echo "::error::the run's job '$2' is '${said:-missing}', not one green job" >&2
		return 1
	fi
}
