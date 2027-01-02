#!/bin/sh
# sh gate/pre-push-test.sh [<folder release.sh built> | <clone> <tag>] (it needs Go, and jq with a folder): hooks/pre-push, run as a program over a
# repository made here, with git's own lines on stdin. A home path, a path that ends at the name, a
# line added and removed again, a name added to the list and not committed, a tag's message, a
# listed word and a key are red, each with its own line; a clean commit is green. So is the tag of a
# built release, and each thing that is wrong with one, or that makes it none, is red. The names list
# is a dummy made here, and the paths and the key are put together at run time. With a folder, the hook also
# judges that release as built, under its own version's tag, and the test says which one and how many files.
# With a clone and a tag that gragas release tag made there, it judges that tag's tree and messages, and
# nothing else.
set -eu
src="$(cd "$(dirname "$0")/.." && pwd)"
base="$(mktemp -d "${TMPDIR:-/tmp}/rulebook-pre-push.XXXXXX")"
trap 'find "$base" -depth -delete' EXIT
GIT_AUTHOR_NAME=plant GIT_AUTHOR_EMAIL=plant@example.invalid GIT_COMMITTER_NAME=plant GIT_COMMITTER_EMAIL=plant@example.invalid
export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
echo zzdummyword >"$base/names.txt"
GRAGAS_NAMES_FILE="$base/names.txt"
export GRAGAS_NAMES_FILE
unset HATCH_HOOK_REFS HATCH_ALLOW_HOOKS HATCH_ALLOW_LEAK_RULES PREPUSH_HOOKS_SHA
n=nobody-planted
# An account that the hook's hatch passes and gate/home-paths.sh refuses.
u=us
u="${u}er"
h=/home
zero=0000000000000000000000000000000000000000
bad=0

repo="$base/repo"
git init -q -b main "$repo"
git -C "$repo" config maintenance.auto false
mkdir "$repo/hooks" "$repo/gate" "$repo/tools"
cp "$src/hooks/pre-push" "$repo/hooks/pre-push"
cp "$src/gate/home-paths.sh" "$src/gate/home-paths.allow" "$repo/gate/"
cp "$src/tools/gitleaks.mod" "$src/tools/gitleaks.sum" "$repo/tools/"
cp "$src/.gitleaks.toml" "$repo/"
g() { git -C "$repo" -c commit.gpgsign=false -c core.autocrlf=false "$@"; }
commit() { g add -A && g commit -q -m "$1"; }
commit base
g update-ref refs/remotes/origin/main HEAD

# try <name of the case> <green, or the text the refusal holds> [<ref> <what it points at>]
try() {
	ref="${3:-refs/heads/x}"
	sha="$(g rev-parse "${4:-HEAD}")"
	rc=0
	(cd "$repo" && echo "$ref $sha $ref $zero" | sh hooks/pre-push origin none) >"$base/out" 2>&1 || rc=$?
	judge "$1" "$2" "$rc"
	g checkout -q -f main
}
# judge <name of the case> <green, or the text the refusal holds> <exit status>
judge() {
	echo "pre-push-test: $1: exit $3"
	sed 's/^/  /' "$base/out"
	if [ "$2" = green ]; then
		[ "$3" -eq 0 ] || { echo "pre-push-test: $1: want green" >&2; bad=1; }
	elif [ "$3" -eq 0 ] || ! grep -q -F -- "$2" "$base/out"; then
		echo "pre-push-test: $1: want red with: $2" >&2
		bad=1
	fi
}
start() { g switch -q -c "$1" main; }

start clean
echo "a clean line" >"$repo/f.txt"
commit clean
try clean green

start path
echo "cd $h/$n/src" >"$repo/f.txt"
commit add
try path 'public-text refused'

start ends-at-name
echo "HOME=$h/$u" >"$repo/f.txt"
commit add
try ends-at-name 'home-paths: f.txt:1'

start ends-at-a-made-up-name
echo "HOME=$h/$n" >"$repo/f.txt"
commit add
try ends-at-a-made-up-name 'public-text refused'

start removed
echo "HOME=$h/$u" >"$repo/f.txt"
commit add
echo clean >"$repo/f.txt"
commit remove
try removed 'home-paths: f.txt:1'

start uncommitted-list
echo "HOME=$h/$u" >"$repo/f.txt"
commit add
echo "$u" >>"$repo/gate/home-paths.allow"
try uncommitted-list 'home-paths: f.txt:1'

start tag
echo "a clean line" >"$repo/f.txt"
commit clean
g -c tag.gpgsign=false tag -a -m "built in $h/$n/src" v0.0.0-plant
try tag 'public-text refused' refs/tags/v0.0.0-plant v0.0.0-plant

start word
echo "a zzdummyword line" >"$repo/f.txt"
commit add
try word 'names refused'

start key
printf 'token = "%s%s"\n' ghp_ 9fQ2rT7vXb4LmN8pKs3WdH6yJc1ZaE5uGtR0 >"$repo/f.txt"
commit add
try key 'secrets refused'

# A pushed commit carries origin/main's hooks/, or it is refused; one commit goes through by the switch and its full
# sha together.
start changed-hook
echo '# planted' >>"$repo/hooks/pre-push"
commit hook
try changed-hook 'does not carry'
start added-hook
echo 'exit 0' >"$repo/hooks/post-checkout"
commit hook
try added-hook 'does not carry'
g switch -q changed-hook
HATCH_ALLOW_HOOKS=1
export HATCH_ALLOW_HOOKS
try switch-without-a-sha 'PREPUSH_HOOKS_SHA is not that commit'
g switch -q changed-hook
PREPUSH_HOOKS_SHA="$(g rev-parse main)"
export PREPUSH_HOOKS_SHA
try switch-with-another-sha 'does not carry'
g switch -q changed-hook
unset HATCH_ALLOW_HOOKS
PREPUSH_HOOKS_SHA="$(g rev-parse HEAD)"
try sha-without-the-switch 'does not carry'
g switch -q changed-hook
HATCH_ALLOW_HOOKS=1
export HATCH_ALLOW_HOOKS
try switch-with-the-sha green
grep -q -F 'HATCH_ALLOW_HOOKS=1 lets' "$base/out" || { echo "pre-push-test: switch-with-the-sha: no line says it" >&2; bad=1; }
unset HATCH_ALLOW_HOOKS PREPUSH_HOOKS_SHA
# main moves its hook: a commit from before it is refused, and a tag of one still on main passes.
old="$(g rev-parse main)"
start moved-main
echo '# moved' >>"$repo/hooks/pre-push"
commit moved
g update-ref refs/remotes/origin/main HEAD
g checkout -q -f "$old"
try older-than-mains-hook 'does not carry' refs/heads/x
g checkout -q -f "$old"
try tag-of-an-older-main-commit green refs/tags/plant-old
g update-ref refs/remotes/origin/main "$old"

# A built release: a commit beside the branch, its tree only the built files, under a v* tag.
# entry <path> <content> [<mode>]: one file of the tree being made, in an index of its own.
entry() {
	blob="$(printf '%s\n' "$2" | g hash-object -w --stdin)"
	GIT_INDEX_FILE="$base/index" g update-index --add --cacheinfo "${3:-100644},$blob,$1"
}
# built <commit message> <parent>..., with the entries of the last reset_tree: the commit's sha.
reset_tree() {
	rm -f "$base/index"
	entry rulebook.json '{}'
	entry .gitattributes '* -text'
}
built() {
	message="$1"
	shift
	parents=
	for p in "$@"; do parents="$parents -p $(g rev-parse "$p")"; done
	# shellcheck disable=SC2086
	g commit-tree $parents -m "$message" "$(GIT_INDEX_FILE="$base/index" g write-tree)"
}
# tag <name> <commit> [<message>]
tag() { g -c tag.gpgsign=false tag -f -a -m "${3:-release}" "$1" "$2" >/dev/null; }
# rel <case> <green or text> <tag name> [<remote sha>]
rel() {
	rc=0
	(cd "$repo" && echo "refs/tags/$3 $(g rev-parse "refs/tags/$3") refs/tags/$3 ${4:-$zero}" |
		sh hooks/pre-push origin none) >"$base/out" 2>&1 || rc=$?
	judge "$1" "$2" "$rc"
}

state() { g for-each-ref && g rev-parse HEAD && g status --porcelain && g count-objects -v; }

reset_tree
entry presets/a.json '{"a": 1}'
tag v1.0.0 "$(built release main)"
state >"$base/before"
rel release-green green v1.0.0
state >"$base/after"
cmp -s "$base/before" "$base/after" || { echo "pre-push-test: release-green changed the repository" >&2; bad=1; }
rel release-moved 'origin already holds the tag' v1.0.0 "$(g rev-parse main)"

# One push with a commit let through and a built release: the switch reaches the run over that commit and no
# other. The release's tree gives the switch nothing to allow, so a go on the path says what each run is handed.
mkdir "$base/bin"
cat >"$base/bin/go" <<'END'
#!/bin/sh
echo "go: in $(basename "$PWD"): switch=${HATCH_ALLOW_HOOKS:-unset} sha=${PREPUSH_HOOKS_SHA:-unset}"
END
chmod +x "$base/bin/go"
g switch -q changed-hook
(cd "$repo" && {
	echo "refs/heads/changed-hook $(g rev-parse HEAD) refs/heads/changed-hook $zero"
	echo "refs/tags/v1.0.0 $(g rev-parse refs/tags/v1.0.0) refs/tags/v1.0.0 $zero"
} | PATH="$base/bin:$PATH" HATCH_ALLOW_HOOKS=1 PREPUSH_HOOKS_SHA="$(g rev-parse HEAD)" sh hooks/pre-push origin none) >"$base/out" 2>&1 ||
	{ echo "pre-push-test: switch-and-a-release: want green" >&2; bad=1; }
for want in 'go: in repo: switch=1 ' 'go: in tree: switch=unset sha=unset'; do
	grep -q -F "$want" "$base/out" || { echo "pre-push-test: switch-and-a-release: want the line: $want" >&2; bad=1; }
done
g switch -q main

# The tree, the file modes and the messages of a tag gragas made. Its parent is this repository's main, as
# the hook asks for one on origin/main.
if [ "$#" -eq 2 ]; then
	g fetch -q "$1" "refs/tags/$2"
	count="$(g ls-tree -r 'FETCH_HEAD^{tree}' | wc -l)"
	release="$(g commit-tree -p main -m "$(g log -1 --format=%B 'FETCH_HEAD^{commit}')" 'FETCH_HEAD^{tree}')"
	tag "$2" "$release" "$(git -C "$1" for-each-ref --format='%(contents)' "refs/tags/$2")"
	echo "pre-push-test: judging the tag $2 of $1, $count files"
	rel tagged-release green "$2"
	[ "$bad" -eq 0 ]
	exit
fi

# A release as release.sh built it, not a tree planted here, each file with the mode it has there.
if [ "$#" -eq 1 ]; then
	folder="$(cd "$1" && pwd)"
	rm -f "$base/index"
	GIT_INDEX_FILE="$base/index" g --work-tree="$folder" add -A -f
	count="$(GIT_INDEX_FILE="$base/index" g ls-files | wc -l)"
	version="$(jq -r .version "$folder/rulebook.json")"
	tag "v$version" "$(built release main)"
	echo "pre-push-test: judging release $version as built, $count files, from $folder"
	rel built-release green "v$version"
fi

# What the checks read: contents, file names, both messages.
reset_tree
entry presets/a.json "cd $h/$n/src"
tag v1.0.1 "$(built release main)"
rel release-path 'public-text refused' v1.0.1
reset_tree
entry presets/a.json "HOME=$h/$u"
tag v1.0.2 "$(built release main)"
rel release-ends-at-name 'home-paths: built/presets/a.json:1' v1.0.2
echo "$u" >>"$repo/gate/home-paths.allow"
rel release-uncommitted-list 'home-paths: built/presets/a.json:1' v1.0.2
g checkout -q -f main
reset_tree
tag v1.0.3 "$(built release main)" "built in $h/$n/src"
rel release-tag-message 'public-text refused' v1.0.3
tag v1.0.4 "$(built "built in $h/$n/src" main)"
rel release-commit-message 'public-text refused' v1.0.4
reset_tree
entry presets/a.json 'a zzdummyword line'
tag v1.0.5 "$(built release main)"
rel release-word 'names refused' v1.0.5
reset_tree
entry presets/zzdummyword.json '{}'
tag v1.0.6 "$(built release main)"
rel release-word-in-name 'names refused' v1.0.6
reset_tree
entry presets/a.json "$(printf 'token = "%s%s"' ghp_ 9fQ2rT7vXb4LmN8pKs3WdH6yJc1ZaE5uGtR0)"
tag v1.0.7 "$(built release main)"
rel release-key 'secrets refused' v1.0.7
# A replacement is not what git sends: the bad tag is read, not the one at HEAD that stands for it.
tag v9.0.0 main
replaced="$(g rev-parse refs/tags/v1.0.1)"
g replace "$replaced" "$(g rev-parse refs/tags/v9.0.0)"
rel release-replaced 'public-text refused' v1.0.1
g replace -d "$replaced" >/dev/null

# What is no built release.
reset_tree
g switch -q -c side main
echo side >"$repo/side.txt"
commit side
g switch -q main
tag v2.0.0 "$(built release main side)"
rel two-parents 'exactly one parent' v2.0.0
# A commit with no hooks must not be checked out, and the refusal says so; one that has them may be.
rel no-hooks-there 'do not check out refs/tags/v2.0.0' v2.0.0
try hooks-there 'check out refs/heads/side and push it from there' refs/heads/side side
tag v2.0.1 "$(built release side)"
rel parent-not-in-head 'not HEAD or an ancestor of HEAD' v2.0.1
g switch -q side
tag v2.0.2 "$(built release side)"
rel parent-not-on-origin 'not on origin/main' v2.0.2
g switch -q main
tag v2.0.3 "$(built release main)"
g update-ref refs/tags/v2.0.4 "$(g rev-parse refs/tags/v2.0.3)"
rel other-tag-name 'names another tag' v2.0.4
tag v2.0.5 v2.0.3
rel tag-of-a-tag 'does not point straight at a commit' v2.0.5
g tag -f v2.0.6 "$(built release main)" >/dev/null 2>&1
rel lightweight 'not annotated' v2.0.6
rm -f "$base/index"
entry presets/a.json '{}'
tag v2.0.7 "$(built release main)"
rel neither-form 'no rulebook.json' v2.0.7
entry bundle.json '{}'
tag v2.0.7 "$(built release main)"
rel old-form 'no rulebook.json' v2.0.7
entry rulebook/rulebook.json '{}'
tag v2.0.7 "$(built release main)"
rel mark-below-the-top 'no rulebook.json' v2.0.7
for f in hooks/pre-push gate/a.sh .github/a.yml; do
	reset_tree
	entry "$f" 'a clean line'
	tag v2.0.8 "$(built release main)"
	rel "holds-$f" 'holds hooks, gate or .github' v2.0.8
done
for mode in 100755 120000 160000; do
	reset_tree
	if [ "$mode" = 160000 ]; then
		GIT_INDEX_FILE="$base/index" g update-index --add --cacheinfo "160000,$(g rev-parse main),sub"
	else
		entry run x "$mode"
	fi
	tag v2.0.9 "$(built release main)"
	rel "mode-$mode" 'not a plain 100644 file' v2.0.9
done
for f in presets/.gitattributes .GITATTRIBUTES; do
	reset_tree
	entry "$f" '* -text'
	tag v2.0.10 "$(built release main)"
	rel "attributes-at-$f" "a .gitattributes other than gragas's own" v2.0.10
done
# One byte more than the file gragas writes.
reset_tree
entry .gitattributes '* -text '
tag v2.0.10 "$(built release main)"
rel attributes-one-byte-more "a .gitattributes other than gragas's own" v2.0.10
reset_tree
entry .gitattributes '* -diff'
tag v2.0.10 "$(built release main)"
rel attributes-other-words "a .gitattributes other than gragas's own" v2.0.10
reset_tree
entry .gitattributes "$(printf '* -text\n*.json -diff')"
tag v2.0.10 "$(built release main)"
rel attributes-a-second-line "a .gitattributes other than gragas's own" v2.0.10

# The parent's rules file at the root of a release is left out of built/. Any other one is refused.
rules="$(g rev-parse main:.gitleaks.toml)"
longer="$({ g cat-file blob "$rules" && printf x; } | g hash-object -w --stdin)"
# carried <case> <green or text> <mode> <blob> <path>
carried() {
	reset_tree
	GIT_INDEX_FILE="$base/index" g update-index --add --cacheinfo "$3,$4,$5"
	tag v2.0.11 "$(built release main)"
	rel "$1" "$2" v2.0.11
}
carried rules-the-parents green 100644 "$rules" .gitleaks.toml
grep -q -F 'is left out of built/' "$base/out" || { echo "pre-push-test: rules-the-parents: no line says it" >&2; bad=1; }
carried rules-one-byte-more 'holds gitleaks.toml' 100644 "$longer" .gitleaks.toml
carried rules-one-folder-down 'holds gitleaks.toml' 100644 "$rules" presets/.gitleaks.toml
carried rules-executable 'not a plain 100644 file' 100755 "$rules" .gitleaks.toml
carried rules-as-a-link 'not a plain 100644 file' 120000 "$rules" .gitleaks.toml

# A variable set before a function keeps its value in the sh of macOS, so the index of the trees above is let go.
unset GIT_INDEX_FILE

# Refs of one push are judged one by one, a deletion of a v* tag is refused, and what a check needs
# and cannot have is a refusal.
push() { # <case> <green or text> <line>...
	name="$1" want="$2"
	shift 2
	rc=0
	(cd "$repo" && printf '%s\n' "$@" | sh hooks/pre-push origin none) >"$base/out" 2>&1 || rc=$?
	judge "$name" "$want" "$rc"
}
line() { echo "$1 $(g rev-parse "$1") $1 $zero"; }
push two-releases-one-bad 'public-text refused' "$(line refs/tags/v1.0.0)" "$(line refs/tags/v1.0.1)"
push branch-and-bad-tag 'not annotated' "$(line refs/heads/main)" "$(line refs/tags/v2.0.6)"
push branch-and-release green "$(line refs/heads/main)" "$(line refs/tags/v1.0.0)"
push delete-a-tag 'no v* tag is deleted' "(delete) $zero refs/tags/v1.0.0 $(g rev-parse refs/tags/v1.0.0)"
push release-as-a-branch 'it is no v* tag' "refs/tags/v1.0.0 $(g rev-parse 'v1.0.0^{commit}') refs/heads/x $zero"
(
	unset GRAGAS_NAMES_FILE
	push no-names-list 'is not set' "$(line refs/tags/v1.0.0)"
	GRAGAS_NAMES_FILE="$base/no-such-list"
	export GRAGAS_NAMES_FILE
	push unreadable-names-list 'names list cannot be read' "$(line refs/tags/v1.0.0)"
	[ "$bad" -eq 0 ]
) || bad=1
g switch -q -c without-the-list main
g rm -q gate/home-paths.allow
commit 'no list'
g update-ref refs/remotes/origin/main HEAD
reset_tree
tag v3.0.0 "$(built release HEAD)"
push parent-lacks-the-list 'home-paths.allow' "$(line refs/tags/v3.0.0)"

[ "$bad" -eq 0 ]
