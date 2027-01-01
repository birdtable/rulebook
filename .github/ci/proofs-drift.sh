#!/usr/bin/env bash
# proofs.yml makes by hand the proofs ci.yml makes. Red unless each of its jobs is ci.yml's job of that name
# without the condition, and every job of ci.yml that hands out a grid, or checks the shards of one, is there, as
# are the two that run the pairs no cell is made for.
# Red too where a plugin a pair is asked of pins an npm package that no lock folder of the release holds at
# that version: its cells would be missing, or their age not compared. From the repository's root.
set -euo pipefail
ci=.github/workflows/ci.yml by_hand=.github/workflows/proofs.yml

# ids <file>: the ids of its jobs.
ids() { awk '/^jobs:$/ { on = 1; next } on && /^  [a-z][a-z-]*:$/ { sub(/:$/, ""); print $1 }' "$1"; }
# job <file> <id>: the job's lines, without comments and its condition.
job() {
	awk -v id="  $2:" '$0 == id { on = 1; print; next } on && /^  [^ #]/ { on = 0 }
		on && !/^ *#/ && !/^    if: / { print }' "$1"
}

red=0
for id in $(ids "$by_hand"); do
	if [ "$(job "$by_hand" "$id")" != "$(job "$ci" "$id")" ]; then
		echo "::error file=$by_hand::job $id is not ci.yml's job of that name"; red=1
	fi
done
for id in $(ids "$ci"); do
	if job "$ci" "$id" | grep -q -E 'dist/grid|-whole:$|^  (proofs-drift|other-pairs|rulebook-checks-pairs):$' && ! ids "$by_hand" | grep -q -x "$id"; then
		echo "::error file=$by_hand::ci.yml's proving job $id is not here"; red=1
	fi
done
if grep -q -E '^    if:|^  (push|pull_request|merge_group|schedule|workflow_call):|^    inputs:' "$by_hand"; then
	echo "::error file=$by_hand::it runs by hand alone, with no input and no condition"; red=1
fi
# The release names each of those jobs, and each shard, with the file it takes.
named=$(awk '/^jobs:$/ { on = 1; next } on && /^  [a-z][a-z-]*:$/ { sub(/:$/, ""); id = $1; art = ""; shards = "" }
	on && /^        shard: \[/ { shards = $0; sub(/.*\[/, "", shards); sub(/\].*/, "", shards); gsub(/,/, "", shards) }
	on && /^      validate-artifact-name: / { art = $2; sub(/-\$\{\{$/, "", art) }
	on && /^      secrets-range: / {
		if (shards == "") print id " / validate|" art
		else { n = split(shards, k, " "); for (i = 1; i <= n; i++) print id " (" k[i] ") / validate|" (art == "" ? "" : art "-" k[i]) }
	}' "$by_hand" | LC_ALL=C sort)
for release in .github/workflows/release.yml .github/workflows/release-dry.yml; do
	listed=$(sed -n -E 's/^ +\[?\{"job": "([^"]+)"(, "artifact": "([^"]+)", "file": "grid.json")?\}[],]$/\1|\3/p' "$release" | LC_ALL=C sort)
	if [ "$listed" != "$named" ]; then
		echo "::error file=$release::its proofs list is not the jobs of proofs.yml"; red=1
		diff <(echo "$named") <(echo "$listed") || true
	fi
done
# The folders are the ones release.sh's proofs_into installs.
bound=$(cat rulebook/*/*/rules/*.jsonl | jq -r '.bindings[]? | select(.pair != null) | .tool' | sort -u)
for plugin in $(sed -n -E 's/^  ([a-z0-9-]+)@([0-9.]+): .*/\1@\2/p' tools.yaml); do
	grep -q -x -F -- "${plugin%@*}" <<<"$bound" || continue
	for pin in $(jq -r '.wiring.install[]? | select(type == "string" and test("^@?[a-z0-9/._-]+@[0-9]"))' \
		"plugins/${plugin%@*}/${plugin#*@}/plugin.json"); do
		held=$(for lock in pairs-tools other-tools prove-cruiser prove-tools; do
			jq -r --arg n "${pin%@*}" '(.dependencies + .devDependencies)[$n] // empty' ".github/ci/$lock/package.json"
		done)
		if ! grep -q -x -F -- "${pin##*@}" <<<"$held"; then
			echo "::error file=tools.yaml::$plugin pins $pin, which no lock folder of the release holds"; red=1
		fi
	done
done
[ "$red" = 0 ] && echo "proofs.yml: $(ids "$by_hand" | wc -l | tr -d ' ') jobs, each as in ci.yml"
exit "$red"
