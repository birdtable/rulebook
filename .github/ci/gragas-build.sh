#!/usr/bin/env bash
# Builds gragas from the one commit of its main that tools.yaml pins, into the folder given, which
# must not exist yet. Every job that runs a gragas of main over this book builds it with this script.
# Run from the repository's root, on Linux with git, a C compiler and a Go that can fetch a toolchain.
#
# - The pin is one line of tools.yaml, read by its exact shape: none, or more than one, ends the
#   script.
# - The source is that commit alone, fetched from the public repository with no credential, and built
#   with the go release tools.yaml pins, its modules held to go.sum and the checksum database.
# - The commit is read back from the binary's own build information: one built from another commit,
#   or from a changed tree, ends the script.
#
# usage: bash .github/ci/gragas-build.sh <folder>
set -euo pipefail
. .github/ci/pins.sh

fail() {
	echo "::error file=tools.yaml::$1"
	exit 1
}

out=${1:?the folder to build gragas into}
re='^gragas-main: \{commit: ([0-9a-f]{40})\}$'
n=$(grep -c -E -- "$re" tools.yaml) || true
[ "$n" = 1 ] || fail "gragas-main: $n lines of the shape the job reads, not one"
sha=$(sed -n -E "s#$re#\1#p" tools.yaml)
go_want=$(pin go)

mkdir "$out"
out=$(cd "$out" && pwd)
src="$out/source"
git init -q "$src"
git -C "$src" fetch -q --depth 1 https://github.com/birdtable/gragas "$sha"
git -C "$src" checkout -q --detach FETCH_HEAD

export GOTOOLCHAIN="go$go_want" GOWORK=off GOFLAGS=-mod=readonly CGO_ENABLED=1
go -C "$src" build -trimpath -buildvcs=true -ldflags "-X main.commit=$sha" -o "$out/gragas" ./cmd/gragas

built=$(go version -m "$out/gragas")
grep -q -x -F -- $'\tbuild\tvcs.revision='"$sha" <<<"$built" || fail "the gragas built does not say it is of commit $sha"
grep -q -x -F -- $'\tbuild\tvcs.modified=false' <<<"$built" || fail "the gragas built says its source tree was changed"
echo "gragas of commit $sha, built with go$go_want"
"$out/gragas" version
