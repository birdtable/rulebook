#!/usr/bin/env bash
# usage: bash .github/ci/tag-scan.sh <source checkout> <clone holding the release> <tag> <new folder> [<second tag>]
#
# The leak scan the tag push runs before it pushes anything, run over the tags a dry run made and the two
# records as that build wrote them. The scripts are birdtable/ci's own, fetched at the commit below. They
# are read without credentials. The script run is go-lib/tag-push-leaks.sh, as tag-push.yml@main runs it.
set -euo pipefail
shared=a7c0fe5a638843d9fe9e907201bd6be16c55c7f7

{ [ "$#" = 4 ] || [ "$#" = 5 ]; } && [ ! -e "$4" ] || { echo "::error::tag-scan takes a source, a release clone, a tag, a new folder and at most one more tag"; exit 1; }
src=$1 built=$2 tag=$3 second=${5:-}
mkdir -p "$4/records/rulebook"
work=$(cd "$4" && pwd)

git init -q "$work/ci"
git -C "$work/ci" fetch -q --depth 1 https://github.com/birdtable/ci "$shared"
git -C "$work/ci" checkout -q --detach FETCH_HEAD

# A clone of its own, so the source checkout gets no tag. Its origin/main is the source's.
git clone -q "$src" "$work/repo"
# A clone takes the source's branches alone, so main is fetched by its name.
git -C "$work/repo" fetch -q --no-tags origin +refs/remotes/origin/main:refs/remotes/origin/main
tags=("$tag")
[ -z "$second" ] || tags+=("$second")
for t in "${tags[@]}"; do
	git -C "$work/repo" fetch -q --no-tags "$built" "refs/tags/$t:refs/tags/$t"
done
list=$(printf '%s\n' "${tags[@]}" | jq -R . | jq -s -c .)
cp "$built/rulebook/rulebook.json" "$built/rulebook/history.jsonl" "$work/records/rulebook/"
# The two pages the push run's records hold besides.
bash "$src/.github/ci/release-pages.sh" write "$built" "$work/records"

cd "$work/repo"
DEFAULT_BRANCH=main TAGS="$list" RECORDS_DIR="$work/records" SECRETS_CONFIG='' TOOLS="$work/tools" \
	bash "$work/ci/go-lib/tag-push-leaks.sh"
