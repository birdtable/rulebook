#!/usr/bin/env bash
# usage, from the repository's root: bash .github/ci/release.sh [again|push|folder <new folder>]
#
# With folder, the release is built once, its folder is copied to the one given, and the script ends: no tag
# (except where TAG_INTO names a new folder: then a bare repository there holds the release's tag),
# no output folder and nothing to publish. Where nothing changed since the previous release, the folder copied
# is that release's. pairs-tools.sh reads its presets from it.
#
# Without an argument, and with again, nothing is pushed and the release is built once. release-out/ gets
# release.txt (the source commit, the version, the t2 of the release's folder, one sha256 over the published
# texts, the tag's tree and gragas's commit) and files.txt (the sha256 of every built file, sorted by path).
# Without an argument it also gets the folder itself and texts/. release-dry.yml runs the script both ways, as
# two jobs; whoever starts the release checks that their release.txt files are equal, and where they are not,
# the two files.txt show which files differ.
#
# With push, the release is built twice, everything the two made has to be equal, and t2 and the texts' sum
# have to be the ones in WANT_T2 and WANT_TEXTS. Only then do the two tags and the changed record files go
# into this checkout, for the workflow to push. No token reaches this script.
#
# How it gets there:
# - The source is the newest commit that HEAD shares with main; on top of it HEAD may differ under .github only.
# - gragas is compiled from the commit in tools.yaml, and the previous release is the tree of the highest v* tag.
#   The new version is the one gragas's plan names. Where that tree is of the old form, the release is planned
#   as a first one, at the version the rulebook declares, whose major has to be above the tag's.
# - gragas writes the release's package.json itself, from the rulebook's name, version and licence. The Go
#   analyzers go in as their source, from the clone, by --go-analyzers.
# - Each build has its own clone and is given the same relative paths, because gragas records the command it
#   was run with. The history line's time and plan hash differ between builds and are masked.
# - Each build ends with a plan against the new release, which has to report that there is nothing to do.
set -euo pipefail
# gragas ignores settings below a group-writable folder, so keep what is made here to the owner.
umask 022
. .github/ci/release-checks.sh

fail() {
	echo "::error::$1"
	exit 1
}

mode=dry
into=
if [ "${1:-}" = folder ]; then
	[ "$#" = 2 ] && [ -n "$2" ] && [ ! -e "$2" ] || fail "give folder one path that does not exist yet"
	mode=folder into=$2
	set -- folder
fi
[ "$#" -le 1 ] || fail "one argument at most: again or push, or folder and a path"
case ${1:-} in
folder) ;;
"") ;;
again) mode=again ;;
push) mode=push ;;
*) fail "the argument is again, push or folder" ;;
esac
if [ "$mode" = push ]; then
	[ "${GITHUB_REF:-}" = refs/heads/main ] || fail "releases are made from main, not from ${GITHUB_REF:-an unnamed ref}"
	[[ ${WANT_T2:-} =~ ^[0-9a-f]{64}$ ]] || fail "give WANT_T2 as 64 lowercase hex digits"
	[[ ${WANT_TEXTS:-} =~ ^[0-9a-f]{64}$ ]] || fail "give WANT_TEXTS as 64 lowercase hex digits"
fi
off_main=report
[ "$mode" != push ] || off_main=refuse
for needed in .github/ci/checkers-build.sh checkers/go-analyzers/go.mod; do
	[ -e "$needed" ] || fail "$needed is not here yet: a release can be built once it is"
done
bash .github/ci/release-checks-test.sh

src=$PWD
sha=$(source_of "$src" refs/remotes/origin/main "$off_main") || fail "found no source commit"
[ -z "$(git status --porcelain)" ] || fail "commit or remove the local changes first"
work=$(mktemp -d "${RUNNER_TEMP:?}/release.XXXXXX")
bash .github/ci/gragas-build.sh "$work/build"
git=$(command -v git)

summary() { echo "$1" | tee -a "${GITHUB_STEP_SUMMARY:?}"; }

# Compile the checkers once, with the pinned Node, for both builds to take.
. .github/ci/pins.sh
pinned_node "$work"
bash .github/ci/checkers-build.sh "$work/checkers"

gsha=$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)
git init -q --bare "$work/gragas-main"
git -C "$work/gragas-main" fetch -q --filter=tree:0 https://github.com/birdtable/gragas main
source_on=$(on_main "$src" "$sha" refs/remotes/origin/main)
gragas_on=$(on_main "$work/gragas-main" "$gsha" FETCH_HEAD)
summary "- source commit $sha, on main: $source_on"
summary "- gragas commit $gsha, on main: $gragas_on"
main_ok "$off_main" "source commit $sha" "$source_on"
main_ok "$off_main" "gragas commit $gsha" "$gragas_on"

# gragas <clone number> <arguments>: run it inside that clone with an emptied environment.
gragas() {
	local n=$1
	shift
	(cd "$work/b$n/clone" && env -i HOME="$work/home$n" PATH=/usr/bin:/bin GRAGAS_GIT="$git" "$work/build/gragas" "$@")
}

# build <clone number>: makes one release there and sets version.
build() {
	local n=$1
	mkdir "$work/b$n"
	previous_folder "$src" "$work/b$n/previous" || fail "could not lay out the previous release"
	git clone -q "$src" "$work/b$n/clone"
	git -C "$work/b$n/clone" checkout -q --detach "$sha"
	git -C "$work/b$n/clone" config user.name 'github-actions[bot]'
	git -C "$work/b$n/clone" config user.email '41898282+github-actions[bot]@users.noreply.github.com'
	mkdir "$work/home$n" "$work/b$n/releases"
	# The new home trusts no plugin, and gragas release loads all that are locked. Approve those, at the locked
	# digests, after checking each against tools.yaml.
	local pins ref digest
	pins=$(lock_pins "$work/b$n/clone" "$mode") || fail "not every locked plugin is pinned"
	while read -r ref digest; do
		echo "--- approving $ref $digest"
		gragas "$n" plugin approve "$ref" --digest "$digest" --apply </dev/null
	done <<<"$pins"
	gragas "$n" plugin list
	local since=(--previous ../previous) form tag declared
	tag=$(previous_tag "$src") || fail "could not read the previous release's tag"
	declared=$(jq -r .version "$work/b$n/clone/rulebook/rulebook.json") || fail "could not read the declared version"
	form=$(release_form "$work/b$n/previous" "$tag" "$declared") || fail "cannot release after $tag"
	[ "$form" != first ] || since=()
	echo "--- planning"
	# A run without --apply exits as declined, and its output says what stands in the way.
	local plan
	plan=$(gragas "$n" release "${since[@]}" --releases ../releases \
		--checkers ../../checkers --go-analyzers checkers/go-analyzers 2>&1) || true
	echo "$plan"
	if grep -q -F -- "nothing to release: " <<<"$plan"; then
		[ "$mode" != push ] || fail "gragas finds no change since the previous release"
		if [ "$mode" = folder ]; then
			echo "nothing changed since $(previous_tag "$src"): the folder given is that release's"
			cp -r "$work/b$n/previous" "$into"
			exit 0
		fi
		mkdir release-out
		echo "no change to release at $sha" >release-out/release.txt
		summary "- no change to release at $sha"
		exit 0
	fi
	echo "--- releasing"
	local number
	number=$(planned_number "$plan") || fail "could not read one version from the plan"
	gragas "$n" release "${since[@]}" --releases ../releases --checkers ../../checkers \
		--go-analyzers checkers/go-analyzers --apply 2>&1 | tee "$work/made$n"
	local made=("$work/b$n/releases"/*)
	[ "${#made[@]}" = 1 ] && [ -f "${made[0]}/rulebook.json" ] || fail "expected a single release folder holding rulebook.json"
	version=${made[0]##*/}
	[ "$version" = "$number" ] || fail "planned $number but made $version"
	if [ "$mode" = folder ]; then
		cp -r "${made[0]}" "$into"
		# A caller that installs the release from git is given a bare repository that holds its tag.
		if [ -n "${TAG_INTO:-}" ]; then
			gragas "$n" release tag "../releases/$version" --apply
			git clone -q --bare "$work/b$n/clone" "$TAG_INTO"
		fi
		exit 0
	fi
	records_only "$work/b$n/clone" || fail "only the two record files may change"
	fixed_history "$work/b$n/clone" "$work/history$n" || fail "could not mask the new history line"
	gragas "$n" release tag "../releases/$version" --apply
	one_parent "$work/b$n/clone" "v$version" "$sha"
	go_tag "$work/b$n/clone" "$sha" "$version" || fail "could not tag the Go analyzers"
	echo "--- planning against the new release"
	local again
	again=$(gragas "$n" release --previous "../releases/$version" --releases ../releases \
		--checkers ../../checkers --go-analyzers checkers/go-analyzers 2>&1) || true
	echo "$again"
	no_change "$again" "$version"
}

build 1
if [ "$mode" = push ]; then
	first=$version
	build 2
	[ "$first" = "$version" ] || fail "the first build is $first, the second $version"
	diff -r "$work/b1/releases/$version" "$work/b2/releases/$version" || fail "the release folders are not equal"
	for n in 1 2; do
		git -C "$work/b$n/clone" rev-parse "refs/tags/v$version^{tree}" >"$work/tag$n"
		git -C "$work/b$n/clone" for-each-ref --format='%(contents)' "refs/tags/v$version" >>"$work/tag$n"
	done
	cmp "$work/tag1" "$work/tag2" || fail "the tags are not equal"
	cmp "$work/history1" "$work/history2" || fail "the masked history lines are not equal"
fi

t2=$(sed -n -E 's/.*wrote .* at (t2:[0-9a-f]{64}).*/\1/p' "$work/made1")
[ -n "$t2" ] || fail "found no t2 in gragas's output"
# Where the release's scripts look for the folder.
export RELEASE_DIR="$work/b1/releases/$version"

# Whatever the dry run uploads can be downloaded by anyone, so search it for this machine's paths and for
# secrets before the job may pass. Looking through it for names is left to a person, before the push run.
echo "--- checking the output"
mkdir "$work/out"
cp -r "$RELEASE_DIR" "$work/out/release"
# Put into texts/ what gets published besides the folder: tag and commit metadata, the record files, the
# release's package file, the analyzers' tree id and the pull request's title.
texts=$work/out/texts
mkdir "$texts"
tags=("refs/tags/v$version" "refs/tags/$gotag")
git -C "$work/b1/clone" for-each-ref --format='%(refname)%0a%(taggername) %(taggeremail)%0a%(contents)' "${tags[@]}" >"$texts/tag.txt"
git -C "$work/b1/clone" log -1 --format='%an <%ae>%n%cn <%ce>%n%B' "v$version^{commit}" >"$texts/commit.txt"
cp "$work/b1/clone/rulebook/rulebook.json" "$RELEASE_DIR/package.json" "$texts/"
cp "$work/history1" "$texts/history.jsonl"
git -C "$work/b1/clone" rev-parse "$sha:checkers/go-analyzers" >"$texts/go-tree.txt"
pr_title .github/workflows/release.yml "$texts/pr-title.txt" || fail "release.yml needs exactly one pr-title line"
textsum=$(cd "$texts" && sha256sum commit.txt go-tree.txt history.jsonl package.json pr-title.txt rulebook.json tag.txt | sha256sum)
textsum=${textsum%% *}
tagtree=$(git -C "$work/b1/clone" rev-parse "refs/tags/v$version^{tree}")
printf 'source %s\nversion %s\nt2 %s\ntexts %s\ntree %s\ngragas %s\n' "$sha" "$version" "${t2#t2:}" "$textsum" "$tagtree" "$gsha" >"$work/out/release.txt"
(cd "$work/out" && find release texts -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) >"$work/files.txt"
cp "$work/files.txt" "$work/out/files.txt"
cat "$work/out/release.txt"
# Each checker's digest as a review names it: one sha256 over a "sha256:<hex> <path>" line for each of its files,
# in the order of the paths' bytes. To the log only. Worked out here from gragas's CodeDigest; it has not been
# compared with a value gragas printed.
for folder in "$work/out/release/checkers"/*/; do
	sum=$(cd "$folder" && find . -type f -printf '%P\0' | LC_ALL=C sort -z | while IFS= read -r -d '' f; do
		printf 'sha256:%s %s\n' "$(sha256sum <"$f" | cut -d' ' -f1)" "$f"
	done | sha256sum)
	echo "checker $(basename "$folder") sha256:${sum%% *}"
done
clean_of "$work/out" "$src" "$RUNNER_TEMP" "${HOME:?}"
# The same gitleaks release that checkers-node.sh downloads.
gitleaks_version=8.30.1
gitleaks_sha256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
curl -fsSL --retry 3 -o "$work/gitleaks.tar.gz" \
	"https://github.com/gitleaks/gitleaks/releases/download/v$gitleaks_version/gitleaks_${gitleaks_version}_linux_x64.tar.gz"
echo "$gitleaks_sha256  $work/gitleaks.tar.gz" | sha256sum -c -
tar -xzf "$work/gitleaks.tar.gz" -C "$work" gitleaks
(cd "$work/out" && "$work/gitleaks" dir . --config "$src/.gitleaks.toml" --redact --no-banner)
summary "- v$version, $t2, texts $textsum"

case $mode in
dry)
	# The push hook's judgement of the very tag made above, before any push run makes one like it.
	sh gate/pre-push-test.sh "$work/b1/clone" "v$version"
	mv "$work/out" release-out
	exit 0
	;;
again)
	mkdir release-out
	cp "$work/out/release.txt" "$work/out/files.txt" release-out/
	exit 0
	;;
esac
[ "$t2" = "t2:$WANT_T2" ] || fail "nothing tagged: built $t2, expected t2:$WANT_T2"
[ "$textsum" = "$WANT_TEXTS" ] || fail "nothing tagged: texts sum is $textsum, expected $WANT_TEXTS"
for tag in "${tags[@]}"; do
	git fetch -q "$work/b1/clone" "$tag:$tag"
done
cp "$work/b1/clone/rulebook/rulebook.json" "$work/b1/clone/rulebook/history.jsonl" rulebook/
