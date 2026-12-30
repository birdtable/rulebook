#!/usr/bin/env bash
# The example pairs of the rules gragas's own checks hold, which gragas prove runs for no key of its own at the
# pin. Each side is laid over a sample project set up on the rulebook this commit releases, committed and checked:
# check must name the rule over the bad side and not over the good one. The pairs are read from the rulebook,
# never listed here. It approves plugins, so it runs on a hosted runner alone. Run from the repository's root by
# ci.yml and pairs.yml. Nothing from the event reaches this script.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard prove-gragas.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
pinned_node "$work"
samples_setup
sample go-cli go code,tests,go,cli,gates,supply cli
sample ts-server ts code,tests,ts,service,gates,supply service
# The names check reads a list: here it holds the one made-up word its pair uses.
echo zorblax >"$work/names.txt"
for name in go-cli ts-server; do
	jq --arg f "$work/names.txt" '."names-file" = $f' "$work/home-$name/.config/gragas/settings.json" >"$work/settings.json"
	cp "$work/settings.json" "$work/home-$name/.config/gragas/settings.json"
done
run_point=land

jq -r 'select(.status == "active" and .strength == "must") | .id as $rule | .bindings[]?
	| select(.tool == "gragas" and .pair != null and .severity != "off" and .severity != "warn") | "\($rule) \(.pair) \(.pair_path)"' \
	rulebook/*/*/rules/*.jsonl >"$work/pairs"
failed=0 ran=0
while read -r rule pair path; do
	ran=$((ran + 1))
	src=rulebook/pairs/$rule/$pair
	sample_of=ts-server
	if [ -f "$src/bad/go.mod" ] || [[ $path == *.go ]]; then sample_of=go-cli; fi
	other=eslint
	[ "$sample_of" = go-cli ] || other=golangci-lint
	folder=$work/$sample_of
	for side in bad good; do
		if [ -d "$src/$side" ]; then
			cp -R "$src/$side/." "$folder"
		else
			mkdir -p "$folder/$(dirname "$path")"
			cp "$src/$side".* "$folder/$path"
		fi
		# gragas reads its checks file as one canonical line of JSON; a pair writes it to be read.
		if [ -f "$src/$side/.gragas/checks.json" ]; then
			jq -cS . "$src/$side/.gragas/checks.json" >"$folder/.gragas/checks.json"
		fi
		committed "$folder" "$rule-$side"
		judged "$folder" "$other"
		# A finding of a tool's config names its rule in its words alone.
		named=$(jq -r --arg rule "$rule" 'any(.findings[]; .rule == $rule or (.msg // "" | startswith($rule + " ")))' \
			"$work/check.json") || named=unknown
		want=false
		[ "$side" = good ] || want=true
		if [ -n "$red" ]; then
			echo "NOT PROVEN: $rule pair $pair, $side side: $red"; failed=1
		elif [ "$named" != "$want" ]; then
			echo "NOT PROVEN: $rule pair $pair, $side side: named is $named, not $want"; failed=1
		else
			echo "proven: $rule pair $pair, $side side"
		fi
		git -C "$folder" reset -q --hard base
		git -C "$folder" clean -qfd
	done
done <"$work/pairs"
echo "gragas pairs run: $ran"
[ "$ran" -gt 0 ] || { echo "::error::no gragas pair was read"; exit 1; }
exit "$failed"
