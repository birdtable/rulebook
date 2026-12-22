#!/usr/bin/env bash
# What a user of the newest rulebook release meets with the released gragas, not a build of its main.
# The archive is the one tools.yaml's gragas-user line pins, checked by its sha256 as prepare.sh checks
# the book's own gragas. Each gragas run gets an empty environment and a home of its own, so no runner
# setting reaches it. Every step holds an exit code and a text; a step that turns out otherwise is red,
# and the later steps still run so the log shows them all. Run from the repository's root by ci.yml.
set -euo pipefail

re='^gragas-user: \{version: ([0-9]+\.[0-9]+\.[0-9]+), linux_amd64: "sha256:([0-9a-f]{64})"\}$'
n=$(grep -c -E -- "$re" tools.yaml) || true
if [ "$n" != 1 ]; then
	echo "::error file=tools.yaml::gragas-user: $n lines of the shape the job reads, not one"
	exit 1
fi
want=$(sed -n -E "s#$re#\1#p" tools.yaml)
sum=$(sed -n -E "s#$re#\2#p" tools.yaml)

work=$(mktemp -d "${RUNNER_TEMP:?}/gragas-user.XXXXXX")
name="gragas_${want}_linux_amd64"
curl -fsSL --retry 3 -o "$work/gragas.tar.gz" \
	"https://github.com/birdtable/gragas/releases/download/v$want/$name.tar.gz"
got=$(sha256sum "$work/gragas.tar.gz" | awk '{print $1}')
if [ "$got" != "$sum" ]; then
	echo "::error file=tools.yaml::gragas $want's archive is sha256 $got, not the pinned $sum"
	exit 1
fi
tar -xzf "$work/gragas.tar.gz" -C "$work" --strip-components=1 "$name/gragas"

source=https://github.com/birdtable/rulebook
tag=$(git ls-remote --tags --refs "$source" 'v*' | sed -n -E 's#^.*refs/tags/v([0-9]+\.[0-9]+\.[0-9]+)$#\1#p' | sort -V | tail -n 1)
if [ -z "$tag" ]; then
	echo "::error::$source has no release tag"
	exit 1
fi
echo "gragas v$want against $source v$tag"

umask 022
git_path=$(command -v git)
mkdir "$work/home" "$work/first" "$work/init" "$work/project" "$work/move" "$work/move-home"
git -C "$work/first" init -q
git -C "$work/init" init -q
git -C "$work/project" init -q
git -C "$work/move" init -q
home=$work/home

# user <folder> <gragas arguments>: runs gragas as a user with git named, and keeps its output and code.
user() {
	local dir=$1
	shift
	code=0
	out=$(cd "$dir" && env -i HOME="$home" PATH=/usr/bin:/bin GRAGAS_GIT="$git_path" "$work/gragas" "$@" 2>&1) || code=$?
	printf '$ gragas %s\n%s\nexit %s\n' "$*" "$out" "$code"
}

failed=0
step=''
start() {
	step=$1
	echo "== $step"
}
# held <exit code> <text>...: the last run's exit code, and each text in its output, however it is wrapped.
held() {
	local code_want=$1 flat text
	shift
	flat=$(printf '%s' "$out" | tr '\n' ' ' | tr -s ' ')
	if [ "$code" != "$code_want" ]; then
		echo "::error::$step: exit $code, not $code_want"
		failed=1
	fi
	for text in "$@"; do
		if ! grep -q -F -- "$text" <<<"$flat"; then
			echo "::error::$step: the output lacks: $text"
			failed=1
		fi
	done
}

# A pin as a user writes it by hand, for the newest tag unless a version is given, and no content_hash.
write_pin() {
	mkdir -p "$1/.gragas"
	printf 'format: 3\nrulebook: gragas-rules\nsource: %s\nparts: [arch]\nversion: %s\n' "$source" "${2:-$tag}" >"$1/.gragas/pin.yaml"
}

# the hash of the tag's tree, which init asks for, read the one way a user can: from a first pin
hash_of() {
	grep -o -E 'content_hash: "t2:[0-9a-f]{64}"' <<<"$out" | head -n 1 | cut -d'"' -f2 || true
}

start "a fresh user with no git named is told to name it"
write_pin "$work/first"
code=0
out=$(cd "$work/first" && env -i HOME="$work/home" PATH=/usr/bin:/bin "$work/gragas" fetch --apply 2>&1) || code=$?
printf '$ gragas fetch --apply\n%s\nexit %s\n' "$out" "$code"
held 4 "set programs.git"

user "$work/first" fetch --apply
hash=$(hash_of)

start "step 1: init on the newest tag is refused, the tag holding no built release"
user "$work/init" init --kind project --from "$source" --rulebook gragas-rules --version "$tag" \
	--content-hash "${hash:-t2:0000000000000000000000000000000000000000000000000000000000000000}" --parts arch --apply
held 1 "refused (list-missing)" "the release holds no release/digests.txt"
if [ -e "$work/init/.gragas" ]; then
	echo "::error::$step: init wrote .gragas"
	failed=1
fi

start "step 2: a pin with no content_hash, and fetch prints the line to add"
write_pin "$work/project"
user "$work/project" fetch --apply
held 0 "nothing was kept: add the line above to .gragas/pin.yaml" 'content_hash: "t2:'
hash=$(hash_of)

start "step 3: with the line added, fetch keeps the release and check runs below the pin"
printf 'content_hash: "%s"\n' "$hash" >>"$work/project/.gragas/pin.yaml"
user "$work/project" fetch --apply
held 0 "is fetched, and its files have the pin's content hash $hash"
mkdir "$work/project/below"
user "$work/project/below" check
held 0 " not checked"

start "step 4: upgrade writes nothing"
files() {
	(cd "$work/project" && find . -path ./.git -prune -o -print0 | LC_ALL=C sort -z &&
		find . -path ./.git -prune -o -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum)
}
before=$(files | tr '\0' '\n')
user "$work/project" upgrade
held 4 "the project holds no release to upgrade from"
after=$(files | tr '\0' '\n')
if [ "$before" != "$after" ]; then
	echo "::error::$step: the project's files changed"
	diff <(echo "$before") <(echo "$after") || true
	failed=1
fi

# The README's way to move a hand pin: write the new version, take the content_hash line out, fetch again.
# write_pin writes the whole file anew, so the old line is gone.
# pin_and_fetch <version>
pin_and_fetch() {
	write_pin "$work/move" "$1"
	user "$work/move" fetch --apply
	held 0 "nothing was kept: add the line above to .gragas/pin.yaml" 'content_hash: "t2:'
	hash=$(hash_of)
	printf 'content_hash: "%s"\n' "$hash" >>"$work/move/.gragas/pin.yaml"
	user "$work/move" fetch --apply
	held 0 "release $1 of gragas-rules" "is fetched, and its files have the pin's content hash $hash"
}

start "step 5: a hand pin moves from 1.3.0 to the newest tag"
home=$work/move-home
pin_and_fetch 1.3.0
pin_and_fetch "$tag"
user "$work/move" check
held 0 " not checked"

exit "$failed"
