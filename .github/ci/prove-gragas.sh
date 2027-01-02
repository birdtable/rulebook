#!/usr/bin/env bash
# The example pairs of the rules gragas's own checks hold, which gragas prove runs for no key of its own at the
# pin. Each side is laid over a sample project set up on the rulebook this commit releases, committed and checked:
# check must name the rule over the bad side and not over the good one. The pairs are read from the rulebook,
# never listed here, but for those of a record- binding, which prove-record.sh proves. It approves plugins, so it runs on a hosted runner alone. Run from the repository's root by
# ci.yml and pairs.yml. Nothing from the event reaches this script.
#
# usage: bash .github/ci/prove-gragas.sh <go-cli|ts-server>
# One job for each sample, side by side. Each reads every pair, says which it runs and which it leaves to the other,
# and sets up its own sample alone. The script is red where a workflow's list of samples is not its own.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard prove-gragas.sh
samples=(go-cli ts-server)
mine=${1:-}
case " ${samples[*]} " in
*" $mine "*) ;;
*) echo "::error::prove-gragas.sh has no sample '$mine'"; exit 1 ;;
esac
# A sample a workflow does not run would take its pairs with it, and every job left would be green.
listed_samples=$(printf '%s, ' "${samples[@]}")
for workflow in .github/workflows/ci.yml .github/workflows/pairs.yml; do
	grep -qxF "        sample: [${listed_samples%, }]" "$workflow" || {
		echo "::error file=$workflow::gragas-pairs does not run exactly the samples prove-gragas.sh has"; exit 1
	}
done
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
# The libraries read the checkout's own files by this path.
root=$PWD
pinned_node "$work"
samples_setup
# Every place a sample's parts wait for is named: until then check ends not ready and judges nothing.
every_place=1
go_parts=code,tests,go,cli,gates,supply,arch
ts_parts=code,tests,ts,service,gates,supply
case $mine in
go-cli) sample go-cli go "$go_parts" cli ;;
ts-server) sample ts-server ts "$ts_parts" service ;;
esac
# The names check reads a list: here it holds the one made-up word its pair uses.
echo zorblax >"$work/names.txt"
jq --arg f "$work/names.txt" '."names-file" = $f' "$work/home-$mine/.config/gragas/settings.json" >"$work/settings.json"
cp "$work/settings.json" "$work/home-$mine/.config/gragas/settings.json"
run_point=land

jq -r 'select(.status == "active" and .strength == "must") | .id as $rule | (input_filename | split("/")[2]) as $part | .bindings[]?
	| select(.tool == "gragas" and ((.entry // "") | startswith("record-") | not) and .pair != null and .severity != "off" and .severity != "warn") | "\($rule) \($part) \(.pair) \(.pair_path)"' \
	rulebook/*/*/rules/*.jsonl >"$work/pairs"
failed=0 ran=0 left=0 neither=0
# On a descriptor of its own, so that no tool reads the rest of the list as its input.
while read -r rule part pair path <&3; do
	src=rulebook/pairs/$rule/$pair
	sample_of=ts-server
	if [ -f "$src/bad/go.mod" ] || [[ $path == *.go ]]; then sample_of=go-cli; fi
	other=eslint
	[ "$sample_of" = go-cli ] || other=golangci-lint
	folder=$work/$sample_of
	parts=$ts_parts
	[ "$sample_of" != go-cli ] || parts=$go_parts
	case ,$parts, in
	*,"$part",*) ;;
	*)
		echo "NOT PROVEN: $rule pair $pair: $sample_of does not follow the part $part, so no rule of it applies"; failed=1
		neither=$((neither + 1))
		continue
		;;
	esac
	if [ "$sample_of" != "$mine" ]; then
		echo "left to $sample_of: $rule pair $pair"
		left=$((left + 1))
		continue
	fi
	echo "run here, on $mine: $rule pair $pair"
	ran=$((ran + 1))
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
		# The Go sample's exception for this rule would hide the finding; the reset below brings it back.
		[ "$rule" != gates.command.1 ] || rm "$folder/gate/exemptions.json"
		# The bad side of this pair is a tree with no pre-push hook, so the Go sample's own goes; the reset brings it back.
		[ "$rule $side" != "gates.hooks.1 bad" ] || rm "$folder/hooks/pre-push"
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
done 3<"$work/pairs"
listed=$(grep -c . "$work/pairs") || true
echo "gragas pairs on $mine: $ran run, $left left to the other sample, $neither of neither, $listed listed"
[ "$((ran + left + neither))" = "$listed" ] || { echo "::error::$((ran + left + neither)) of $listed gragas pairs were read"; exit 1; }
[ "$ran" -gt 0 ] || { echo "::error::no gragas pair was run on $mine"; exit 1; }
exit "$failed"
