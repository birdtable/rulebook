#!/usr/bin/env bash
# Puts the released gragas tools.yaml's gragas line pins into the folder given, which must not exist yet:
# the linux_amd64 archive of that version, held to the line's sha256 before anything of it is unpacked. It
# prints the version.
#
# usage: bash .github/ci/gragas-release.sh <folder>, from the repository's root
set -euo pipefail

fail() {
	echo "::error file=tools.yaml::$1" >&2
	exit 1
}

out=${1:?the folder to put gragas into}
re='^gragas: \{version: ([0-9]+\.[0-9]+\.[0-9]+), linux_amd64: "sha256:([0-9a-f]{64})"\}$'
n=$(grep -c -E -- "$re" tools.yaml) || true
[ "$n" = 1 ] || fail "gragas: $n lines of the shape the job reads, not one"
want=$(sed -n -E "s#$re#\1#p" tools.yaml)
sum=$(sed -n -E "s#$re#\2#p" tools.yaml)

mkdir "$out"
name="gragas_${want}_linux_amd64"
curl -fsSL --retry 3 -o "$out/gragas.tar.gz" \
	"https://github.com/birdtable/gragas/releases/download/v$want/$name.tar.gz"
got=$(sha256sum "$out/gragas.tar.gz" | awk '{print $1}')
[ "$got" = "$sum" ] || fail "gragas $want's archive is sha256 $got, not the pinned $sum"
tar -xzf "$out/gragas.tar.gz" -C "$out" --strip-components=1 "$name/gragas"
echo "$want"
