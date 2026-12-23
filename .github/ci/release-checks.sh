# shellcheck shell=bash
# What release-build.sh holds a built release to. release-checks-test.sh plants a breach of each.

# The oldest engine a release may name: the gragas tag that reads this book. A release naming none, 0.0.0
# or another is refused.
min_engine=0.4.0

# The release before this one: its tag, and the tag object that is pushed under it. The next version is
# computed against this folder, and has to be next_version: gragas is never told a version.
previous_tag=v1.5.0
previous_object=ccc8846eabe6c113758e20ed36bc7263cf31e226
next_version=2.0.0

# previous_folder <repository> <folder>: writes the previous release's folder, which is its tag's tree, only
# when the tag is the pinned object.
previous_folder() {
	local object
	object=$(git -C "$1" rev-parse --verify -q "refs/tags/$previous_tag") || object=
	if [ "$object" != "$previous_object" ]; then
		echo "::error::the tag $previous_tag is '${object:-missing}', not the pinned $previous_object"
		return 1
	fi
	mkdir "$2" && git -C "$1" archive "$previous_object" | tar -x -C "$2"
}

# version_ok <version gragas computed>
version_ok() {
	if [ "$1" != "$next_version" ]; then
		echo "::error::gragas computes $1, not $next_version: this release stops here"
		return 1
	fi
}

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
# A folder with no file, or one that cannot be read through, is refused.
clean_of() {
	local folder=$1 path found status
	shift
	if [ -z "$(find "$folder" -type f -print -quit)" ]; then
		echo "::error::there is no file under $folder to read"
		return 1
	fi
	for path in "$@"; do
		if [ -z "$path" ]; then
			echo "::error::an empty path cannot be looked for"
			return 1
		fi
		status=0
		found=$(grep -r -l -F -- "$path" "$folder") || status=$?
		if [ "$status" -gt 1 ]; then
			echo "::error::$folder could not be read through"
			return 1
		fi
		if [ -n "$found" ]; then
			echo "::error::these built files hold the build machine's path $path: $found"
			return 1
		fi
	done
}

# pick_run <runs.json> <commit>: prints the one run a release's artifact may be taken from: this repository's
# own release-build run of a push to release_branch, green, at that commit. Anybody's pull request can make an
# artifact of the same name with its own script, so no other run counts.
release_branch=release-build/2.0.0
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
# parents, author, committer and message, and its tagger and own message. Two builds of one commit give the same lines.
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
	git -C "$1" log -1 --format='tree %T%nparents %P%nauthor %an <%ae>%ncommitter %cn <%ce>%n%B' "$ref^{commit}"
	git -C "$1" for-each-ref --format='tagger %(taggername) %(taggeremail)%0a%(contents)' "$ref"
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

# main_fresh <clone>: the clone's origin/main is the main origin holds now.
main_fresh() {
	local there
	there=$(git -C "$1" ls-remote origin refs/heads/main | cut -f1) || return 1
	if [ -z "$there" ] || [ "$(git -C "$1" rev-parse refs/remotes/origin/main)" != "$there" ]; then
		echo "::error::origin/main is not the main origin holds, '$there': fetch it"
		return 1
	fi
}

# release_files <folder>: the folder holds SHA256SUMS, release.txt and one version's bundle, and nothing else,
# and SHA256SUMS names the other two.
release_files() {
	local held summed
	held=$(find "$1" -mindepth 1 -printf '%y %P\n' | LC_ALL=C sort -k2 | tr '\n' ' ') || return 1
	if ! [[ $held =~ ^f\ SHA256SUMS\ f\ release\.txt\ f\ (v[0-9]+\.[0-9]+\.[0-9]+\.bundle)\ $ ]]; then
		echo "::error::$1 does not hold SHA256SUMS, release.txt and one bundle alone: $held"
		return 1
	fi
	summed=$(cut -d' ' -f3- "$1/SHA256SUMS" | tr '\n' ' ')
	if [ "$summed" != "${BASH_REMATCH[1]} release.txt " ]; then
		echo "::error::$1/SHA256SUMS names '$summed', not the bundle and release.txt"
		return 1
	fi
}

# tag_object <clone> <release.txt>: the tag object the text names is the one the clone holds under that tag,
# which is what gets pushed.
tag_object() {
	local said name object
	said=$(grep -E -x 'tag v[0-9]+\.[0-9]+\.[0-9]+ [0-9a-f]{40}' "$2") || said=
	read -r _ name object <<<"$said"
	if [ -z "$object" ] || [ "$(wc -l <<<"$said")" != 1 ] ||
		[ "$(git -C "$1" rev-parse "refs/tags/$name")" != "$object" ]; then
		echo "::error::$2 does not name the tag object the bundle holds"
		return 1
	fi
}

# lock_pins <clone>: each plugin the clone's plugins/lock.json holds, as "name@version digest", all of them or
# none. tools.yaml holds each on one line, at the same digest, since the lock does not vouch for itself. A lock
# that is empty, unreadable or of another shape is refused. The same check as prepare.sh's. What it refuses
# goes to stderr, which the caller's $(...) leaves in the log.
lock_pins() {
	local lock=$1/plugins/lock.json entries name version digest ref n pin said=()
	local re_name='^[a-z0-9]+(-[a-z0-9]+)*$'
	local re_version='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
	local re_digest='^sha256:[0-9a-f]{64}$'
	entries=$(jq -er 'select(.contract == 3) | .plugins | select(type == "array" and length > 0)
		| .[] | [.name, .version, .digest] | if all(type == "string" and test("^[^ \n]+$")) then join(" ") else error("an entry") end' "$lock") || {
		echo "::error::$lock is not a plugin lock this job reads, so no plugin is approved" >&2
		return 1
	}
	while read -r name version digest; do
		if ! [[ $name =~ $re_name && $version =~ $re_version && $digest =~ $re_digest ]]; then
			echo "::error::$lock: an entry whose name, version or digest has another form, so no plugin is approved" >&2
			return 1
		fi
		ref=$name@$version
		n=$(grep -c -E -- "^  ${ref//./\\.}:" "$1/tools.yaml") || true
		if [ "$n" != 1 ]; then
			echo "::error::$ref has '$n' pins in tools.yaml, not one, so no plugin is approved" >&2
			return 1
		fi
		pin="^  ${ref//./\\.}: \{tag: [^,]+, object: [0-9a-f]{40}, commit: [0-9a-f]{40}, digest: \"$digest\"\}$"
		if ! grep -q -E -- "$pin" "$1/tools.yaml"; then
			echo "::error::$ref at $digest is not the digest tools.yaml pins, so no plugin is approved" >&2
			return 1
		fi
		said+=("$ref $digest")
	done <<<"$entries"
	printf '%s\n' "${said[@]}"
}
