#!/usr/bin/env bash
# Whether a project's own line of `level` makes a linter end red on a rule that is on trial: a made-up project, set up
# by gragas on the rulebook this commit holds, and each linter run by itself on the config gragas placed there. Each
# tool's bad and good example is judged first without the line and then with it. It approves plugins, so it runs on a
# hosted runner alone.
#
# Without the line the bad example is a warning and ends green; with it the same example has to end red and name the
# entry at error. The good example is green both times and does not name the entry. Every row is run and printed,
# whatever the one before it gave.
#
# usage, from the repository's root: bash .github/ci/level-sample.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard level-sample.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/prove.sh
. .github/ci/pins.sh

# The gragas under test. The same run on another commit is this one value changed.
gragas_commit=e48fe78777e5ccf23e3ddf9999d6a8f6f9b12a67

# A tool is added by its folder in level-sample/, which holds bad.* and good.*, and one line here:
# tool | rule | the file the example stands at | entry | what the bad example gives without the line, and with it, as
# <end code> <the entry's word>, by reading the source at gragas_commit | the placed config | the tool's own command,
# the file's path after it
tools='ast-grep|sst.state.1|src/index.ts|sst-state-1-imported|0 warning|1 error|.gragas/presets/ast-grep/rules.yml|ast-grep scan
spectral|service.contract.3|openapi.yaml|operation-operationId|0 warning|1 error|.gragas/presets/spectral/spectral.yaml|spectral lint --ruleset .gragas/presets/spectral/spectral.yaml
squawk|postgres.migrations.2|migrations/0008_parcels.sql|ban-drop-table|1 warning|1 warning|.gragas/presets/squawk/squawk.toml|squawk --config .gragas/presets/squawk/squawk.toml'
# Squawk ends red on every finding and has no level below that, so its rows say nothing about the line: they are
# the same with it and without it.

# heard <file of a tool's answer>: each finding in it as "<word> <entry>", once. The three print
# "error[entry]: ...", "warning[entry]: ..." or "7:9  error  entry  ...".
heard() {
	grep -o -E '\b(error|warning)(\[[A-Za-z0-9-]+\]| +[a-z]+-[A-Za-z0-9-]+)' "$1" | tr -s '[] ' ' ' | sed 's/ $//' | LC_ALL=C sort -u || true
}
# The plants: both forms are read, and a count of problems is no finding.
planted=$(mktemp "${RUNNER_TEMP:?}/planted.XXXXXX")
printf 'error[a-b]: x\nwarning[c-d]: y\n 7:9  error    operation-operationId  Operation\n1 problem (1 error, 0 warnings)\n' >"$planted"
[ "$(heard "$planted" | paste -sd, -)" = "error a-b,error operation-operationId,warning c-d" ] ||
	{ echo "::error::the planted findings were read as: $(heard "$planted" | paste -sd, -)"; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:?}/level.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
while IFS='|' read -r tool rule _ entry before after _; do
	step "$tool-without-bad" "${before% *}" "${before#* } $entry" "$rule, no line, bad example"
	step "$tool-without-good" 0 none "$rule, no line, good example"
	step "$tool-with-bad" "${after% *}" "${after#* } $entry" "$rule at error, bad example"
	step "$tool-with-good" 0 none "$rule at error, good example"
done <<<"$tools"
trap 'table || exit 1' EXIT

pinned_node "$work"

# on_trial <rule>: puts a proposed rule on trial in this checkout by gragas's own commands, and commits it here, since
# a release is built from a commit. The checkout is thrown away with the runner, and nothing is pushed.
on_trial() {
	local rule=$1 slug status
	slug=level-sample-${rule//./-}
	status=$(jq -r --arg rule "$rule" 'select(.id == $rule) | .status' rulebook/*/*/rules/*.jsonl)
	echo "$rule is $status in the rulebook"
	[ "$status" = proposed ] || return 0
	git config user.name "$GIT_AUTHOR_NAME"
	git config user.email "$GIT_AUTHOR_EMAIL"
	in_project "$root" "$work/home-book" "$work/build/gragas" decision new --slug "$slug" \
		--title "$rule enters trial in a sample" \
		--text "A sample asks whether a project can hold a rule on trial at error. This decision stays in the checkout of the run." \
		--rejected "leave it proposed: no preset holds an entry for a proposed rule, so there is nothing to try" --apply </dev/null
	in_project "$root" "$work/home-book" "$work/build/gragas" rule promote "$rule" --decision "$slug" --apply </dev/null
	status=$(jq -r --arg rule "$rule" 'select(.id == $rule) | .status' rulebook/*/*/rules/*.jsonl)
	echo "$rule is $status after the promotion"
	[ "$status" = trial ] || { echo "::error::$rule did not go on trial"; return 1; }
	git add rulebook
	git commit -q -m "$rule on trial, in this run alone"
}

# squawk_program: Squawk's npm package fetches its program in an install script, and none is run here: the release
# tools.yaml pins. release_fetch sets version, which is the rulebook's in this script, so it gets one of its own.
squawk_program() {
	local version fetched
	release_fetch "$work" squawk 'https://github.com/sbdchd/squawk/releases/download/v{v}/squawk-linux-x64'
	install -m 755 "$fetched" "$work/bin/squawk"
}

build_gragas "$gragas_commit"
source=$work/build/source
while IFS='|' read -r _ rule _; do on_trial "$rule"; done <<<"$tools"
rulebook_source
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
stamped "$work/stamped/gragas" ""
gragas=$work/stamped/gragas
fetch_tools
squawk_program
# machine names no path for Spectral of its own.
# shellcheck disable=SC2034 # read by machine, in gragas-project.sh.
more_tools=$(jq -n --arg npm "$work/bin/npm/bin" '{"spectral@6.17.1": "\($npm)/spectral"}')

# The project: a TypeScript service with Postgres and SST, set up in the order of set_up.
folder=$work/project
mkdir -p "$folder/src"
git -C "$folder" init -q -b main
printf 'node_modules/\n.gragas/made/\nall.json\nprod.json\n' >"$folder/.gitignore"
echo '{"name":"try","private":true,"type":"module"}' >"$folder/package.json"
echo 'export const answer = 42;' >"$folder/src/answer.ts"
printf 'ruleDirs:\n  - .gragas/presets/ast-grep\n' >"$folder/sgconfig.yml"
committed "$folder" empty
words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
	${hash:+--content-hash} ${hash:+"$hash"} --tags "part:ts,part:service,part:postgres,part:sst,kind:service" --publisher birdtable
	--installed gragas-rules)
release_package "$folder"
approve_release "$folder" "${words[@]}"
gg "$folder" init "${words[@]}" --apply
gg "$folder" fetch --apply
eslint_package "$folder"
add_plugins "$folder" ast-grep spectral
gg "$folder" preset --apply
committed "$folder" good
git -C "$folder" branch -f base

# tried <without|with>: each tool on its two examples, by its own command on the placed config.
tried() {
	local when=$1 tool at entry config run side code said key note out words
	while IFS='|' read -r tool _ at entry _ _ config run; do
		echo "--- $tool $when the line: $config"
		# ast-grep's file holds every rule of the project's parts, so of a long one the entry's place is shown.
		if [ "$(wc -l <"$folder/$config")" -lt 150 ]; then cat "$folder/$config"; else grep -n -B 3 -A 12 -F -- "$entry" "$folder/$config"; fi ||
			echo "::error::$config does not hold $entry"
		read -r -a words <<<"$run"
		for side in bad good; do
			out=$work/$tool-$when-$side.txt
			mkdir -p "$(dirname "$folder/$at")"
			cp "$root/.github/ci/level-sample/$tool/$side.${at##*.}" "$folder/$at"
			code=0
			in_project "$folder" "$work/home-project" "${words[@]}" "$at" >"$out" 2>&1 </dev/null || code=$?
			rm "$folder/$at"
			echo "--- $tool $when the line, $side example: $run $at ended $code"
			cat "$out"
			said=$(heard "$out")
			key=$(grep -E "^(error|warning) $entry\$" <<<"$said" | head -n 1) || key=none
			note="it said $(paste -sd, - <<<"${said:-nothing}")"
			if [ "$tool" = squawk ]; then note="$note; says nothing about the line"; fi
			got "$tool-$when-$side" "$code" "$key" "$note"
		done
	done <<<"$tools"
}

echo "gragas $gragas_commit"
tried without
level=$(while IFS='|' read -r _ rule _; do echo "$rule"; done <<<"$tools" | jq -R -c '{for: "rule:\(.)", is: "error"}' | jq -s -c .)
jq --argjson level "$level" '.level = $level' "$folder/.gragas/pin.json" >"$work/pin.json"
cp "$work/pin.json" "$folder/.gragas/pin.json"
echo "the lines the project adds to .gragas/pin.json: $level"
gg "$folder" preset --apply || echo "::error::gragas preset ended $? with the lines"
echo "what the lines changed in the placed files:"
git -C "$folder" diff -- .gragas/presets
tried with
