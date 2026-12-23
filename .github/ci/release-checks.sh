# shellcheck shell=bash
# The conditions release.sh puts on a release, one function each. release-checks-test.sh tries them.

# previous_tag <repository>: the tag of the newest version, taken from the v<major>.<minor>.<patch> tags alone.
previous_tag() {
	local tag
	tag=$(git -C "$1" tag -l 'v*' | grep -E -x 'v[0-9]+\.[0-9]+\.[0-9]+' | sort -V | tail -n 1) || tag=
	if [ -z "$tag" ]; then
		echo "::error::found no version tag, so there is no previous release" >&2
		return 1
	fi
	echo "$tag"
}

# previous_folder <repository> <folder>: unpacks the tree of that tag into a new folder.
previous_folder() {
	local tag
	tag=$(previous_tag "$1") || return 1
	mkdir "$2" && git -C "$1" archive "$tag^{commit}" | tar -x -C "$2"
}

# release_form <previous folder> <its tag> <declared version>: how a release is planned against that folder.
# A release tag's tree is the release's folder. Prints previous where it holds rulebook.json. A folder of the
# old form holds bundle.json and no rulebook.json, and gragas cannot read it: the release is then a first one,
# taking the declared version, and prints first where that version's major is above the tag's.
release_form() {
	if [ -f "$1/rulebook.json" ]; then
		echo previous
		return
	fi
	if [ ! -f "$1/bundle.json" ]; then
		echo "::error::the folder of $2 holds neither rulebook.json nor bundle.json" >&2
		return 1
	fi
	local was=${2#v} is=$3 form='^[0-9]+\.[0-9]+\.[0-9]+$'
	if ! [[ $was =~ $form && $is =~ $form ]] || ((10#${is%%.*} <= 10#${was%%.*})); then
		echo "::error::$2 is of the old form, and the declared version '$is' has no major above ${was}" >&2
		return 1
	fi
	echo first
}

# one_parent <repository> <tag> <source sha>: the source commit is the only parent of the tagged commit.
one_parent() {
	local parents
	parents=$(git -C "$1" rev-list --parents -n 1 "refs/tags/$2^{commit}" | cut -d' ' -f2-)
	if [ "$parents" != "$3" ]; then
		echo "::error::expected $3 as the only parent of $2, found '$parents'"
		return 1
	fi
}

# no_change <plan's output> <version>: the plan reports no change since that version.
no_change() {
	if ! grep -q -F -- "nothing to release: nothing changed since $2" <<<"$1"; then
		echo "::error::planning against $2 still finds something to release, or did not say"
		return 1
	fi
}

# on_main <repository> <commit> <main>: prints yes if main contains the commit, otherwise no.
on_main() {
	if git -C "$1" merge-base --is-ancestor "$2" "$3" 2>/dev/null; then echo yes; else echo no; fi
}

# source_of <repository> <main> <refuse or report>: prints the commit to build. That is the merge base of HEAD
# and main when HEAD differs from it under .github only. Otherwise report prints HEAD, and refuse fails.
source_of() {
	local base
	if ! base=$(git -C "$1" merge-base HEAD "$2"); then
		echo "::error::no merge base between HEAD and $2" >&2
		return 1
	fi
	if git -C "$1" diff --quiet "$base" HEAD -- . ':(exclude).github'; then
		echo "$base"
	elif [ "$3" = report ]; then
		git -C "$1" rev-parse HEAD
	else
		echo "::error::since $base, the last commit shared with main, files outside .github differ" >&2
		return 1
	fi
}

# main_ok <refuse or report> <what> <yes or no>: fails unless the answer is yes or the first word is report.
main_ok() {
	if [ "$3" != yes ] && [ "$1" != report ]; then
		echo "::error::main does not contain $2, so it cannot be released"
		return 1
	fi
}

# clean_of <folder> <path>...: fails if any file below the folder contains one of the given strings, or if
# there is no file or one cannot be read.
clean_of() {
	local folder=$1 path found status
	shift
	if [ -z "$(find "$folder" -type f -print -quit)" ]; then
		echo "::error::found no file to search in $folder"
		return 1
	fi
	for path in "$@"; do
		if [ -z "$path" ]; then
			echo "::error::one of the paths to search for is empty"
			return 1
		fi
		status=0
		found=$(grep -r -l -F -- "$path" "$folder") || status=$?
		if [ "$status" -gt 1 ]; then
			echo "::error::searching $folder failed"
			return 1
		fi
		if [ -n "$found" ]; then
			echo "::error::$path, a path of this machine, is in: $found"
			return 1
		fi
	done
}

# lock_pins <clone> [folder]: prints "name@version digest" for every plugin in plugins/lock.json. Each needs exactly one
# line in tools.yaml with the same digest, so that changing the lock alone is not enough. One failure prints
# none. prepare.sh applies the same rule, but that it takes `object: untagged`, as folder does here: neither
# publishes anything. A release takes a tagged pin alone. Messages go to stderr because the caller captures stdout.
lock_pins() {
	local lock=$1/plugins/lock.json entries name version digest ref n pin said=()
	local re_name='^[a-z0-9]+(-[a-z0-9]+)*$'
	local re_version='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
	local re_digest='^sha256:[0-9a-f]{64}$' re_object='[0-9a-f]{40}'
	if [ "${2:-}" = folder ]; then re_object='([0-9a-f]{40}|untagged)'; fi
	entries=$(jq -er 'select(.contract == 3) | .plugins | select(type == "array" and length > 0)
		| .[] | [.name, .version, .digest] | if all(type == "string" and test("^[^ \n]+$")) then join(" ") else error("an entry") end' "$lock") || {
		echo "::error::cannot read plugins from $lock" >&2
		return 1
	}
	while read -r name version digest; do
		if ! [[ $name =~ $re_name && $version =~ $re_version && $digest =~ $re_digest ]]; then
			echo "::error::$lock has a malformed name, version or digest" >&2
			return 1
		fi
		ref=$name@$version
		n=$(grep -c -E -- "^  ${ref//./\\.}:" "$1/tools.yaml") || true
		if [ "$n" != 1 ]; then
			echo "::error::tools.yaml needs one line for $ref and has '$n'" >&2
			return 1
		fi
		pin="^  ${ref//./\\.}: \{tag: [^,]+, object: $re_object, commit: [0-9a-f]{40}, digest: \"$digest\"\}$"
		if ! grep -q -E -- "$pin" "$1/tools.yaml"; then
			echo "::error::tools.yaml does not pin $ref at $digest" >&2
			return 1
		fi
		said+=("$ref $digest")
	done <<<"$entries"
	printf '%s\n' "${said[@]}"
}

# go_tag <clone> <commit> <version>: tags the Go analyzers' module on the source commit as
# checkers/go-analyzers/v<version>, and sets gotag. Go requires the module path to end in /v<major> from major
# 2 on and to have no such ending before, so a path that disagrees is refused.
go_tag() {
	local clone=$1 commit=$2 version=$3 dir=checkers/go-analyzers major path ending
	major=${version%%.*}
	path=$(sed -n -E 's#^module +([^ ]+)$#\1#p' "$clone/$dir/go.mod")
	ending=
	[[ $path =~ /v([0-9]+)$ ]] && ending=${BASH_REMATCH[1]}
	if [ -z "$path" ] || [ "$ending" != "$([ "$major" -lt 2 ] || echo "$major")" ]; then
		echo "::error::module path '$path' in $dir/go.mod does not suit version $version"
		return 1
	fi
	gotag=$dir/v$version
	git -C "$clone" tag -a "$gotag" -m "Go analyzers $version" "$commit"
}

# planned_number <plan's output>: the version in ../releases/<version>, if the output names exactly one.
planned_number() {
	local found
	found=$(grep -o -E '\.\./releases/[0-9]+\.[0-9]+\.[0-9]+' <<<"$1" | sort -u) || found=
	if [ -z "$found" ] || [ "$(wc -l <<<"$found")" != 1 ]; then
		return 1
	fi
	echo "${found##*/}"
}

# records_only <clone>: the changed files are history.jsonl and rulebook.json, no more and no fewer. The pull
# request and the texts' sum cover only these.
records_only() {
	local changed
	changed=$(git -C "$1" status --porcelain --untracked-files=all | cut -c4- | sort) || return 1
	if [ "$changed" != $'rulebook/history.jsonl\nrulebook/rulebook.json' ]; then
		echo "::error::unexpected set of changed files: ${changed//$'\n'/, }"
		return 1
	fi
}

# fixed_history <clone> <out>: copies history.jsonl with the new line's "when" and "plan" values masked. It
# fails unless the old lines are untouched, exactly one line was added and both values are well formed.
fixed_history() {
	git -C "$1" show HEAD:rulebook/history.jsonl >"$2.old" || return 1
	node -e '
const fs = require("fs")
const [old, now, out] = process.argv.slice(1)
const a = fs.readFileSync(old, "utf8"), b = fs.readFileSync(now, "utf8")
const fail = (m) => { console.log("::error::history.jsonl: " + m); process.exit(1) }
if (!b.startsWith(a) || !b.endsWith("\n")) fail("earlier lines differ")
const added = b.slice(a.length, -1)
if (added === "" || added.includes("\n")) fail("expected one added line")
const row = JSON.parse(added)
let line = added
for (const [key, form] of [["when", /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/], ["plan", /^sha256:[0-9a-f]{64}$/]]) {
	if (typeof row[key] !== "string" || !form.test(row[key])) fail("malformed " + key)
	const pair = JSON.stringify(key) + ":" + JSON.stringify(row[key])
	if (line.split(pair).length !== 2) fail("expected " + key + " exactly once")
	line = line.replace(pair, JSON.stringify(key) + ":\"masked\"")
}
fs.writeFileSync(out, a + line + "\n")
' "$2.old" "$1/rulebook/history.jsonl" "$2"
}

# pr_title <workflow> <out>: saves the workflow's pr-title value and fails unless it is a single line.
pr_title() {
	sed -n 's/^      pr-title: //p' "$1" >"$2"
	[ "$(grep -c . "$2")" = 1 ]
}
