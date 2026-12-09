#!/usr/bin/env bash
# The prepare script ci.yml names: the shared content workflow runs it in its validate job, before
# the validate command, on the checkout of the commit under test (birdtable/ci docs/content.md).
# It installs the gragas engine tools.yaml pins and readies it to check the book:
#
# - The gragas pin is one line of tools.yaml, read by its exact shape: none, or more than one, ends
#   the script. The release's linux_amd64 archive is refused unless its sha256 is the pinned one,
#   and the gragas it holds unless it names the pinned version (supply.provenance.7). Its folder
#   goes on PATH for the validate step after this one.
# - gragas starts git only as a settings file names it, and a runner holds none, so the script
#   writes one in its account's home that neither a group nor another account can write.
# - An empty book is red here, never green on no input.
# - gragas check opens each plugin plugins/lock.yaml holds, and a fresh runner has approved none.
#   The script approves exactly those, each by the digest the lock holds, and only where tools.yaml
#   pins that plugin at that digest: a lock line it cannot read, or one tools.yaml does not pin,
#   ends it before anything is approved. gragas plugin approve then refuses a bundle whose bytes are
#   not the lock's digest and a digest that is not the bundle's, and records the grants the manifest
#   declares. The same step is in gragas's own landing job.
set -euo pipefail

fail() {
	echo "::error file=$1::$2"
	exit 1
}

n=$(grep -c -E -- '^gragas: \{version: [0-9]+\.[0-9]+\.[0-9]+, linux_amd64: "sha256:[0-9a-f]{64}"\}$' tools.yaml) || true
[ "$n" = 1 ] || fail tools.yaml "gragas: $n lines of the shape the job reads, not one"
want=$(sed -n -E 's#^gragas: \{version: ([0-9.]+), linux_amd64: "sha256:([0-9a-f]{64})"\}$#\1#p' tools.yaml)
sum=$(sed -n -E 's#^gragas: \{version: ([0-9.]+), linux_amd64: "sha256:([0-9a-f]{64})"\}$#\2#p' tools.yaml)

name="gragas_${want}_linux_amd64"
dir="$RUNNER_TEMP/gragas"
mkdir "$dir"
curl -fsSL --retry 3 -o "$dir/gragas.tar.gz" \
	"https://github.com/birdtable/gragas/releases/download/v$want/$name.tar.gz"
got=$(sha256sum "$dir/gragas.tar.gz" | awk '{print $1}')
[ "$got" = "$sum" ] || fail tools.yaml "gragas $want's archive is sha256 $got, not the pinned $sum"
tar -xzf "$dir/gragas.tar.gz" -C "$dir" --strip-components=1 "$name/gragas"
read -r _ said _ < <("$dir/gragas" version)
[ "$said" = "v$want" ] || fail tools.yaml "the gragas in the pinned archive says it is $said, not v$want"
echo "$dir" >>"$GITHUB_PATH"
echo "gragas $said, sha256 $got"

umask 022
mkdir -p "$HOME/.config/gragas"
printf 'version: 1\nprograms:\n  git: %s\n' "$(command -v git)" >"$HOME/.config/gragas/settings.yaml"

if [ ! -f rulebook/rulebook.yaml ] || [ -z "$(git ls-files -- rulebook/)" ]; then
	echo "::error::rulebook/ holds no book, so there is nothing to check"
	exit 1
fi

re_name='^    name: ([a-z0-9]+(-[a-z0-9]+)*)$'
re_version='^    version: ((0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))$'
re_source='^    source: [^[:space:]]+$'
re_digest='^    digest: "(sha256:[0-9a-f]{64})"$'
refs=() digests=() i=0 name='' version=''
while IFS= read -r line || [ -n "$line" ]; do
	i=$((i + 1))
	case $i:$(((i + 2) % 5)) in
	1:*) [ "$line" = 'version: 1' ] ;;
	2:*) [ "$line" = 'plugins:' ] ;;
	*:0) [ "$line" = '  -' ] ;;
	*:1) [[ $line =~ $re_name ]] && name=${BASH_REMATCH[1]} ;;
	*:2) [[ $line =~ $re_version ]] && version=${BASH_REMATCH[1]} ;;
	*:3) [[ $line =~ $re_source ]] ;;
	*:4) [[ $line =~ $re_digest ]] && refs+=("$name@$version") && digests+=("${BASH_REMATCH[1]}") ;;
	esac || fail "plugins/lock.yaml,line=$i" "not the line a lock entry holds here, so no plugin is approved"
done <plugins/lock.yaml
if [ "$i" -le 2 ] || [ $(((i - 2) % 5)) -ne 0 ]; then
	fail plugins/lock.yaml "it holds no plugin, or ends inside an entry, so no plugin is approved"
fi
for k in "${!refs[@]}"; do
	pin="^  ${refs[$k]//./\\.}: \{tag: [^,]+, object: [0-9a-f]{40}, commit: [0-9a-f]{40}, digest: \"${digests[$k]}\"\}$"
	grep -q -E -- "$pin" tools.yaml || fail plugins/lock.yaml "${refs[$k]} at ${digests[$k]} is not a plugin tools.yaml pins at that digest, so no plugin is approved"
done
for k in "${!refs[@]}"; do
	"$dir/gragas" plugin approve "${refs[$k]}" --digest "${digests[$k]}" --apply
done
"$dir/gragas" plugin list
