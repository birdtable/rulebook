#!/usr/bin/env bash
# The prepare script ci.yml names: the shared content workflow runs it in its validate job, before
# the validate command, on the checkout of the commit under test (birdtable/ci docs/content.md).
# It builds the gragas tools.yaml pins and readies it to check the book:
#
# - gragas is built by .github/ci/gragas-build.sh from the one commit of its main that tools.yaml
#   pins, and read back from the binary's build information (supply.provenance.7). Its folder goes on
#   PATH for the validate step after this one.
# - gragas starts git only as a settings file names it, and a runner holds none, so the script
#   writes one in its account's home that neither a group nor another account can write.
# - An empty book is red here, never green on no input.
# - gragas check opens each plugin plugins/lock.json holds, and a fresh runner has approved none.
#   The script approves exactly those plugins/lock.json holds, each by its digest, and only where
#   tools.yaml pins that plugin once, at that digest: a lock it cannot read, a missing pin, a second
#   one or another digest ends it before anything is approved.
#   gragas plugin approve then refuses a bundle whose bytes are
#   not the lock's digest and a digest that is not the bundle's, and records the grants the manifest
#   declares. The same step is in gragas's own landing job.
# - The shared workflow runs this before every extra check too, and most run no gragas: there it does
#   nothing. An extra check that runs gragas calls it with "now" and puts $RUNNER_TEMP/gragas on its PATH.
set -euo pipefail

if [ "${GITHUB_JOB:-}" = extra-check ] && [ "${1:-}" != now ]; then
	echo "an extra check that runs gragas builds it itself"
	exit 0
fi

fail() {
	echo "::error file=$1::$2"
	exit 1
}

dir="$RUNNER_TEMP/gragas"
bash .github/ci/gragas-build.sh "$dir"
echo "$dir" >>"$GITHUB_PATH"

umask 022
mkdir -p "$HOME/.config/gragas"
jq -n --arg git "$(command -v git)" '{version: 1, programs: {git: $git}}' >"$HOME/.config/gragas/settings.json"

if [ ! -f rulebook/rulebook.json ] || [ -z "$(git ls-files -- rulebook/)" ]; then
	echo "::error::rulebook/ holds no book, so there is nothing to check"
	exit 1
fi

# Each entry of the lock as "name version digest". A lock of another shape ends the job here.
lock=plugins/lock.json
entries=$(jq -er 'select(.contract == 4) | .plugins | select(type == "array" and length > 0)
	| .[] | [.name, .version, .digest] | if all(type == "string" and test("^[^ \n]+$")) then join(" ") else error("an entry") end' "$lock") ||
	fail "$lock" "not a plugin lock this job reads, so no plugin is approved"

re_name='^[a-z0-9]+(-[a-z0-9]+)*$'
re_version='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
re_digest='^sha256:[0-9a-f]{64}$'
refs=() digests=()
while read -r name version digest; do
	[[ $name =~ $re_name && $version =~ $re_version && $digest =~ $re_digest ]] ||
		fail "$lock" "an entry whose name, version or digest has another form, so no plugin is approved"
	refs+=("$name@$version") digests+=("$digest")
done <<<"$entries"

# The lock does not vouch for itself: tools.yaml holds each of its plugins on one line, at the same digest.
for k in "${!refs[@]}"; do
	ref=${refs[$k]}
	n=$(grep -c -E -- "^  ${ref//./\\.}:" tools.yaml) || true
	[ "$n" = 1 ] || fail "$lock" "$ref has $n pins in tools.yaml, not one, so no plugin is approved"
	pin="^  ${ref//./\\.}: \{tag: [^,]+, object: ([0-9a-f]{40}|untagged), commit: [0-9a-f]{40}, digest: \"${digests[$k]}\"\}$"
	grep -q -E -- "$pin" tools.yaml || fail "$lock" "$ref at ${digests[$k]} is not the digest tools.yaml pins, so no plugin is approved"
done
for k in "${!refs[@]}"; do
	"$dir/gragas" plugin approve "${refs[$k]}" --digest "${digests[$k]}" --apply
done
"$dir/gragas" plugin list
