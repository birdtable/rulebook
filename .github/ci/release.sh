#!/usr/bin/env bash
# usage, from the repository's root: bash .github/ci/release.sh [again|push|folder <new folder>]
#
# With folder, the release is built once, its folder is copied to the one given, and the script ends: no tag
# (except where TAG_INTO names a new folder: then a bare repository there holds the release's tag),
# no output folder and nothing to publish. Where nothing changed since the previous release, the folder copied
# is that release's, and TAG_INTO holds that release's tag. pairs-tools.sh reads its presets from it.
#
# Without an argument, and with again, nothing is pushed and the release is built once. release-out/ gets
# release.txt (the source commit, the version, the t2 of the release's folder, one sha256 over the published
# texts, the tag's tree and gragas's commit) and files.txt (the sha256 of every built file, sorted by path).
# Without an argument it also gets the folder itself and texts/. release-dry.yml runs the script both ways, as
# two jobs; whoever starts the release checks that their release.txt files are equal, and where they are not,
# the two files.txt show which files differ.
#
# With push, the release is built twice, everything the two made has to be equal, and t2 and the texts' sum
# have to be the ones in WANT_T2 and WANT_TEXTS. Only then do the tag, the changed record files and the two
# pages that name the release (release-pages.sh) go into this checkout, for the workflow to push. No token
# reaches this script.
#
# How it gets there:
# - The source is the newest commit that HEAD shares with main; on top of it HEAD may differ under .github only.
# - gragas is compiled from the commit in tools.yaml, and the previous release is the tree of the highest v* tag.
#   The new version is the one gragas's plan names.
# - gragas writes the release's package.json itself, from the rulebook's name, version and licence.
# - The checkers that rulebook/checkers.jsonl has a row for are built by checkers-build.sh, each time in a clone
#   of its own, so that no dist/ or node_modules/ of a build lies in the release's clone. The Go analyzers are
#   source: gragas takes their folder by --go-analyzers. A release whose analyzers differ from the last tagged
#   ones also gets the tag their Go module is taken by, on the release's commit.
# - A rule whose checker is one of the rulebook's own needs a passing proof. With folder, which is built inside
#   the run that proves and is handed no grid, the build proves those rules in its clone. In every other mode it
#   reads their cells in the joined grid and proves nothing.
# - Each build has its own clone and is given the same relative paths, because gragas records the command it
#   was run with. The history line's time and plan hash differ between builds and are masked.
# - The source's .gitleaks.toml is added to the folder gragas wrote, before it is tagged. So t2 is the
#   fingerprint the tag's message states, of the finished folder, and not the one gragas release printed.
# - Without an argument, the tag and the records then pass the leak scan the tag push runs (tag-scan.sh).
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
bash .github/ci/release-checks-test.sh

src=$PWD
sha=$(source_of "$src" refs/remotes/origin/main "$off_main") || fail "found no source commit"
[ -z "$(git status --porcelain)" ] || fail "commit or remove the local changes first"
work=$(mktemp -d "${RUNNER_TEMP:?}/release.XXXXXX")
# The proofs of the source commit, which the workflow hands over in CI_INPUT_FILE. A build of the folder alone
# is made inside the run that proves, so it has none and says so.
if [ "$mode" = folder ]; then
	echo "this build carries no proofs"
else
	proofs_grid "${CI_INPUT_FILE:-}" "$sha" "$work/grid.json" || fail "no release without the proofs of $sha"
fi
# No release of a must rule that got worse than at the previous one: every pair run at this commit, by the record
# of pairs.yml, then the count, by name, into the run's summary. The repository is public, so no token is read.
if [ "$mode" = push ] || [ "$mode" = dry ]; then
	api=https://api.github.com/repos/birdtable/rulebook/actions
	runs=$(curl -fsS "$api/workflows/pairs.yml/runs?head_sha=$sha&per_page=100") || fail "cannot read the runs of pairs.yml at $sha"
	run=$(pairs_record "$sha" <<<"$runs") ||
		fail "pairs.yml has no green run at $sha: dispatch it on main there and release once it is green"
	artifacts=$(curl -fsS "$api/runs/$run/artifacts?per_page=100") || fail "cannot read the record of pairs.yml run $run"
	ran=$(pairs_names <<<"$artifacts") || fail "cannot read the tools of pairs.yml run $run"
	rules_at_release "$src" "$sha" "$ran" "$work/rules" "$(date -u +%F)" | tee -a "${GITHUB_STEP_SUMMARY:?}" ||
		fail "a must rule got worse than at the previous release, so nothing is released"
fi
bash .github/ci/gragas-build.sh "$work/build"
git=$(command -v git)

summary() { echo "$1" | tee -a "${GITHUB_STEP_SUMMARY:?}"; }

# The checkers are built on the pinned node.
. .github/ci/pins.sh
pinned_node "$work"

gsha=$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)
git init -q --bare "$work/gragas-main"
git -C "$work/gragas-main" fetch -q --filter=tree:0 https://github.com/birdtable/gragas main
source_on=$(on_main "$src" "$sha" refs/remotes/origin/main)
gragas_on=$(on_main "$work/gragas-main" "$gsha" FETCH_HEAD)
summary "- source commit $sha, on main: $source_on"
summary "- gragas commit $gsha, on main: $gragas_on"
main_ok "$off_main" "source commit $sha" "$source_on"
main_ok "$off_main" "gragas commit $gsha" "$gragas_on"

# gragas <clone number> <arguments>: run it inside that clone with an emptied environment. $work/bin holds
# nothing but the pinned node, once a proof needs it.
gragas() {
	local n=$1
	shift
	(cd "$work/b$n/clone" && env -i HOME="$work/home$n" PATH="$work/bin:/usr/bin:/bin" GRAGAS_GIT="$git" "$work/build/gragas" "$@")
}

# checkers <clone number>: builds the release's checkers beside that clone and sets given, what gragas release
# is told of them, and analyzers, not empty where the Go analyzers are one of them.
checkers() {
	local b=$work/b$1 own
	mkdir "$b/checkers"
	given=(--checkers ../checkers)
	analyzers=
	git clone -q "$src" "$b/checkers-src"
	git -C "$b/checkers-src" checkout -q --detach "$sha"
	own=$(jq -rs 'map(select(.from == null) | .name) | .[]' "$b/checkers-src/rulebook/checkers.jsonl") ||
		fail "rulebook/checkers.jsonl is not read"
	# With no row the empty folder says that none is built.
	[ -n "$own" ] || return 0
	(cd "$b/checkers-src" && bash .github/ci/checkers-build.sh "$b/checkers")
	if grep -qFx go-analyzers <<<"$own"; then
		analyzers=1
		given+=(--go-analyzers ../checkers-src/checkers/go-analyzers)
	fi
}

# proofs_into <build folder>: the grid goes into that build's clone, with the packages the tools were proven
# with, which gragas compares a cell's age by. The clone's own exclude file holds the two paths, so that
# records_only stays as it is.
proofs_into() {
	local clone=$1/clone lock
	mkdir -p "$clone/rulebook/proof" "$clone/node_modules"
	cp "$work/grid.json" "$clone/rulebook/proof/grid.json"
	printf '/rulebook/proof/grid.json\n/node_modules/\n' >>"$clone/.git/info/exclude"
	for lock in pairs-tools other-tools prove-cruiser prove-tools; do
		mkdir "$1/$lock"
		cp ".github/ci/$lock/package.json" ".github/ci/$lock/package-lock.json" "$1/$lock/"
		npm ci --prefix "$1/$lock" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
		# The first lock that holds a package gives its copy.
		cp -Rn "$1/$lock/node_modules/." "$clone/node_modules/" || true
	done
}

# prove_checkers <clone number>: gragas release refuses a binding that names a checker of the rulebook's own
# unless the grid holds a passing proof of it. Every mode lays out the checkers it just built and the rulebook's
# own name under node_modules, and the clone's .git/info/exclude keeps them and the grid out of records_only.
# Without folder the joined grid's cells are then judged, and nothing more is done: proofs_into puts that grid in
# the clone. With folder the rules are proven here, on ESLint and its packages from the lock file, installed
# outside the clone and copied in.
prove_checkers() {
	local n=$1 clone=$work/b$1/clone list name version settings dir
	local -a rules names
	list=$(proved_rules "$clone") || fail "could not read the rules whose checker is the rulebook's own"
	[ -n "$list" ] || return 0
	local from=$SECONDS
	mapfile -t rules < <(cut -d' ' -f1 <<<"$list" | LC_ALL=C sort -u)
	mapfile -t names < <(cut -d' ' -f2 <<<"$list" | LC_ALL=C sort -u)
	keep_proof_out "$clone" "${names[@]}"
	for name in "${names[@]}"; do
		# A plain Node checker has no build, and its source in the clone is what the release gets.
		[ ! -d "$work/b$n/checkers/$name/dist" ] || cp -R "$work/b$n/checkers/$name/dist" "$clone/checkers/$name/dist"
	done
	# What the root package.json's "file:." makes: a checker is loaded through the rulebook's own name.
	mkdir -p "$clone/node_modules"
	ln -s .. "$clone/node_modules/gragas-rules"
	if [ "$mode" != folder ]; then
		own_cells "$clone" "$work/grid.json" "$work/b$n/unproven" ||
			fail "a rule with a checker of the rulebook's own is not proven in the joined grid, so nothing is released"
		return 0
	fi
	if [ ! -d "$work/eslint" ]; then
		mkdir "$work/eslint" "$work/bin"
		cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json "$work/eslint/"
		# The flags of pairs-tools.sh, so both places install one lock in one way: a peer range in it lags ESLint.
		npm ci --prefix "$work/eslint" </dev/null --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
		install -m 755 "$(node -p process.execPath)" "$work/bin/node"
	fi
	cp -R "$work/eslint/node_modules/." "$clone/node_modules/"
	version=$(jq -er .devDependencies.eslint "$work/eslint/package.json") || fail "the lock names no eslint"
	# gragas starts no program from below the project, so the home names the one outside it.
	dir=$work/home$n/.config/gragas
	mkdir -p "$dir"
	[ -f "$dir/settings.json" ] || echo '{"version": 1}' >"$dir/settings.json"
	settings=$(jq --arg git "$git" --arg root "$clone" --arg ref "eslint@$version" --arg path "$work/eslint/node_modules/.bin/eslint" \
		'.programs.git = $git | .sandbox = "netblock" | ."tool-paths"[$root][$ref] = $path' "$dir/settings.json") ||
		fail "could not name eslint to gragas"
	printf '%s\n' "$settings" >"$dir/settings.json"
	# A grid left by anything earlier must never stand for this one.
	rm -f "$clone/rulebook/proof/grid.json"
	echo "--- proving ${rules[*]}"
	local code=0 report=$work/b$n/prove.json
	gragas "$n" prove "${rules[@]}" --level isolated --apply --json </dev/null >"$report" || code=$?
	cat "$report"
	own_proven "$clone" "$code" "$report" "$clone/rulebook/proof/grid.json" ||
		fail "a rule with a checker of the rulebook's own is not proven, so nothing is released"
	summary "- build $n proved ${rules[*]} in $((SECONDS - from))s"
}

# build <clone number>: makes one release there and sets version and gotag.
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
	checkers "$n"
	prove_checkers "$n"
	# After the checkers' own proof, which starts from no grid: the run's grid is the one the release reads.
	[ "$mode" = folder ] || proofs_into "$work/b$n"
	local since=(--previous ../previous) tag
	tag=$(previous_tag "$src") || fail "could not read the previous release's tag"
	release_form "$work/b$n/previous" "$tag" >/dev/null || fail "cannot release after $tag"
	echo "--- planning"
	# A run without --apply exits as declined, and its output says what stands in the way.
	local plan
	plan=$(gragas "$n" release "${since[@]}" --releases ../releases \
		"${given[@]}" 2>&1) || true
	echo "$plan"
	if grep -q -F -- "nothing to release: " <<<"$plan"; then
		[ "$mode" != push ] || fail "gragas finds no change since the previous release"
		if [ "$mode" = folder ]; then
			echo "nothing changed since $(previous_tag "$src"): the folder given is that release's"
			cp -r "$work/b$n/previous" "$into"
			[ -z "${TAG_INTO:-}" ] || git clone -q --bare "$work/b$n/clone" "$TAG_INTO"
			exit 0
		fi
		mkdir release-out
		echo "no change to release at $sha" >release-out/release.txt
		summary "- no change to release at $sha"
		exit 0
	fi
	echo "--- releasing"
	[ "$mode" = folder ] || ages_compared "$plan" || fail "gragas did not compare the age of a cell"
	local number
	number=$(planned_number "$plan") || fail "could not read one version from the plan"
	gragas "$n" release "${since[@]}" --releases ../releases "${given[@]}" \
		--apply 2>&1 | tee "$work/made$n"
	local made=("$work/b$n/releases"/*)
	[ "${#made[@]}" = 1 ] && [ -f "${made[0]}/rulebook.json" ] || fail "expected a single release folder holding rulebook.json"
	version=${made[0]##*/}
	[ "$version" = "$number" ] || fail "planned $number but made $version"
	[ "$mode" = folder ] || proofs_carried "${made[0]}/proof.json" "$work/grid.json" || fail "the release does not carry the proofs"
	carry_rules "$work/b$n/clone" "${made[0]}" || fail "could not add the rules file to the release"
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
	carries_rules "$work/b$n/clone" "v$version" "$sha" || fail "the tag lacks the rules file"
	[ -z "$(git -C "$work/b$n/clone" ls-tree -r --name-only "v$version" -- rulebook/proof/grid.json node_modules)" ] ||
		fail "the tag holds the grid or node_modules"
	gotag=
	[ -z "$analyzers" ] || go_tag "$src" "$work/b$n/clone" "v$version"
	echo "$gotag" >"$work/gotag$n"
	echo "--- planning against the new release"
	local again
	again=$(gragas "$n" release --previous "../releases/$version" --releases ../releases \
		"${given[@]}" 2>&1) || true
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
	cmp "$work/gotag1" "$work/gotag2" || fail "the builds tag the Go analyzers differently"
	cmp "$work/history1" "$work/history2" || fail "the masked history lines are not equal"
fi

t2=$(tag_fingerprint "$work/b1/clone" "v$version") || fail "found no t2 in the tag's message"
heavy=0
weight=$(release_weight "$work/b1/clone" "v$version" "$release_max") || heavy=1
[ -n "$weight" ] || fail "could not weigh the release"
summary "- $weight"
[ "$heavy" = 0 ] || fail "nothing tagged: gragas cannot read a release this heavy"
# Where the release's scripts look for the folder.
export RELEASE_DIR="$work/b1/releases/$version"

# Whatever the dry run uploads can be downloaded by anyone, so search it for this machine's paths and for
# secrets before the job may pass. Looking through it for names is left to a person, before the push run.
echo "--- checking the output"
mkdir "$work/out"
cp -r "$RELEASE_DIR" "$work/out/release"
# Put into texts/ what gets published besides the folder: tag and commit metadata, the record files, the
# release's package file and the pull request's title.
texts=$work/out/texts
mkdir "$texts"
tags=("refs/tags/v$version")
[ -z "$gotag" ] || tags+=("refs/tags/$gotag")
git -C "$work/b1/clone" for-each-ref --format='%(refname)%0a%(taggername) %(taggeremail)%0a%(contents)' "${tags[@]}" >"$texts/tag.txt"
git -C "$work/b1/clone" log -1 --format='%an <%ae>%n%cn <%ce>%n%B' "v$version^{commit}" >"$texts/commit.txt"
cp "$work/b1/clone/rulebook/rulebook.json" "$RELEASE_DIR/package.json" "$texts/"
cp "$work/history1" "$texts/history.jsonl"
pr_title .github/workflows/release.yml "$texts/pr-title.txt" || fail "release.yml needs exactly one pr-title line"
# README.md and the ESLint page as the records' pull request holds them: they name this release.
bash .github/ci/release-pages.sh write "$work/b1/clone" "$texts"
textsum=$(cd "$texts" && sha256sum README.md commit.txt docs/tools/eslint.md history.jsonl package.json pr-title.txt rulebook.json tag.txt | sha256sum)
textsum=${textsum%% *}
tagtree=$(git -C "$work/b1/clone" rev-parse "refs/tags/v$version^{tree}")
printf 'source %s\nversion %s\nt2 %s\ntexts %s\ntree %s\ngragas %s\n' "$sha" "$version" "${t2#t2:}" "$textsum" "$tagtree" "$gsha" >"$work/out/release.txt"
(cd "$work/out" && find release texts -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) >"$work/files.txt"
cp "$work/files.txt" "$work/out/files.txt"
cat "$work/out/release.txt"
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
	bash .github/ci/tag-scan.sh "$src" "$work/b1/clone" "v$version" "$work/tag-scan" ${gotag:+"$gotag"}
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
cp "$texts/README.md" README.md
cp "$texts/docs/tools/eslint.md" docs/tools/eslint.md
