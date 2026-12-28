#!/usr/bin/env bash
# A trial, never landed: stylelint 4.0.1 locked into the rulebook. It asks two things of one run.
#
# 1. A web project that changed nothing: set up on the newest released rulebook, moved by gragas upgrade to the
#    release this commit would publish, and its check read before and after, with the exit codes. Then what check
#    says of .scss and .astro files, and what stylelint itself says once it is installed.
# 2. Every pair of a stylelint binding, through stylelint itself: the rules gragas writes a config for on the config
#    built for that project, the proposed ones on a config of the binding's own entry.
#
# It approves plugins, so it runs on a GitHub-hosted runner alone. A step that only records prints its exit code;
# the script is red only where it could not ask, or where a pair did not end as written.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard trial-stylelint-walk.sh
export GOTOOLCHAIN=auto
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/trial.XXXXXX")
root=$PWD
. .github/ci/pins.sh
pinned_node "$work"

say() { echo "$*" | tee -a "${GITHUB_STEP_SUMMARY:?}"; }

# Which of the bound rules stylelint itself reaches in a .scss and an .astro file. It asks neither gragas nor the
# release, and runs first, so that a red run below still prints it. Each rule's bad pair, under its own entry alone.
rules_part() {
	local alone rule status pair entry value kind code hit
	npm_tools --save-dev --save-exact stylelint@18.2.0
	echo "=== bad pairs as .css, .scss and .astro, each entry alone"
	while IFS=$'\t' read -r rule status pair entry value; do
		[ -f "rulebook/pairs/$rule/$pair/bad.css" ] || continue
		alone=$work/reach/$rule-$pair-$entry
		mkdir -p "$alone"
		echo "export default $value;" >"$alone/stylelint.config.mjs"
		cp "rulebook/pairs/$rule/$pair/bad.css" "$alone/a.css"
		cp "$alone/a.css" "$alone/a.scss"
		{ printf -- '---\n---\n<style>\n'; cat "$alone/a.css"; printf '</style>\n'; } >"$alone/a.astro"
		for kind in css scss astro; do
			code=0
			(cd "$alone" && "$work/bin/npm/bin/stylelint" --config stylelint.config.mjs --formatter json --output-file "$kind.json" "a.$kind") >"$alone/$kind.out" 2>&1 || code=$?
			hit=$(jq --arg e "$entry" '[.[].warnings[] | select(.rule == $e)] | length' "$alone/$kind.json" 2>/dev/null) || hit="no report"
			echo "reach $rule $status pair $pair $entry .$kind: reported $hit, exit $code"
		done
	done < <(jq -r 'select(has("bindings")) | . as $r | .bindings[] | select(.tool == "stylelint" and .pair != null)
		| [$r.id, $r.status, (.pair | tostring), .entry, ({rules: {(.entry): (.value // true)}} | tojson)] | @tsv' \
		rulebook/*/*/rules/*.jsonl)
}
rules_part || say "- the reach of the rules was not read whole"

samples_setup
new=$version
old=$(. .github/ci/release-checks.sh && previous_tag "$root")
old=${old#v}
say "- released: $old; this commit's release: $new"
[ "$old" != "$new" ] || { echo "::error::this commit releases nothing new, so there is nothing to move to"; exit 1; }

folder=$work/web

# asked <what>: check of the project as it stands, its whole answer and its exit code. It never ends the run.
asked() {
	local code=0
	echo "=== check: $1"
	gg "$folder" check 2>&1 || code=$?
	say "- check, $1: exit $code"
	code=0
	gg "$folder" check --json >"$work/check.json" 2>"$work/check.err" || code=$?
	echo "--- --json, exit $code"
	cat "$work/check.json" "$work/check.err"
}

# A web project of the kind web-app, with a stylesheet of the sort such a project already has: it holds a 100vh.
version=$old
sample web ts code,tests,ts,web,react,gates,supply,arch web-app react-web
mkdir -p "$folder/src"
printf '.page {\n  min-height: 100vh;\n}\n' >"$folder/src/styles.css"
committed "$folder" stylesheet
git -C "$folder" branch -f base
asked "before, on $old"

# The move. Nothing of the project's own is edited.
echo "=== upgrade, the plan"
gg "$folder" upgrade --to "$new" 2>&1 || true
echo "=== upgrade, applied"
code=0
gg "$folder" upgrade --to "$new" --apply 2>&1 || code=$?
say "- upgrade --to $new --apply: exit $code"
git -C "$folder" status --short
git -C "$folder" diff --stat
committed "$folder" upgraded
git -C "$folder" branch -f base
asked "after the upgrade, nothing approved"

# What a machine does next: fetch and approve. No tool is installed.
add_plugins "$folder"
git -C "$folder" status --short
committed "$folder" approved
git -C "$folder" branch -f base
asked "after the upgrade, approved, stylelint not installed"
echo "=== what is in the built folder for stylelint"
ls -l "$folder/.gragas/presets/stylelint" || true

# Files the plugin does not read.
printf '$gap: 1px;\n.a {\n  min-height: 100vh;\n}\n' >"$folder/src/theme.scss"
printf -- '---\n---\n<div class="a"></div>\n<style>\n  .a {\n    min-height: 100vh;\n  }\n</style>\n' >"$folder/src/card.astro"
committed "$folder" other-files
asked "with a .scss and an .astro file, stylelint not installed"

# Installed as the plugin's README asks: outside the project, with a tool-paths line.
npm_tools --save-dev --save-exact stylelint@18.2.0
stylelint=$work/bin/npm/bin/stylelint
"$stylelint" --version
printf '  stylelint@18.2.0: %s\n' "$stylelint" >>"$work/home-web/.config/gragas/tools.yaml"
asked "with stylelint installed and named"

built=$folder/.gragas/presets/stylelint/stylelint.config.mjs
if [ ! -f "$built" ]; then
	echo "::error::$built is not there, so no pair can run on the built config"
	exit 1
fi
echo "=== the built config"
cat "$built"

# The tool itself over the project, a file kind at a time.
for file in src/styles.css src/theme.scss src/card.astro; do
	code=0
	echo "=== stylelint on $file"
	(cd "$folder" && "$stylelint" --config "$built" "$file") 2>&1 || code=$?
	say "- stylelint on $file, built config: exit $code"
done

# The pairs. A trial rule ships as a warning, so a side is judged by the entries reported, not by the exit code.
failed=0
ran=0
# side <config> <rule> <pair> <bad|good> <entry>
side() {
	local config=$1 rule=$2 pair=$3 which=$4 entry=$5 dir code=0 found hit
	dir=$work/pairs/$rule/$pair/$which
	mkdir -p "$dir/src"
	cp "rulebook/pairs/$rule/$pair/$which.css" "$dir/src/styles.css"
	cp "$config" "$dir/stylelint.config.mjs"
	(cd "$dir" && "$stylelint" --config stylelint.config.mjs --formatter json --output-file out.json src/styles.css) >"$dir/out.txt" 2>&1 || code=$?
	if ! found=$(jq -er '[.[] | (.warnings + .invalidOptionWarnings + .parseErrors)[] | (.rule // .text)] | unique | join(" ")' "$dir/out.json"); then
		echo "  $rule pair $pair $which: NO REPORT, exit $code"
		cat "$dir/out.txt"
		failed=1
		return
	fi
	hit=$(jq --arg e "$entry" '[.[].warnings[] | select(.rule == $e)] | length' "$dir/out.json")
	if { [ "$which" = bad ] && [ "$hit" -gt 0 ]; } || { [ "$which" = good ] && [ "$hit" = 0 ]; }; then
		echo "  $rule pair $pair $which: as written, exit $code, reported: ${found:-nothing}"
	else
		echo "  $rule pair $pair $which: NOT AS WRITTEN, exit $code, $entry $hit times, reported: ${found:-nothing}"
		failed=1
	fi
}

# One line a binding with a css pair: rule, status, pair, entry, and the config that entry alone would be.
jq -r 'select(has("bindings")) | . as $r | .bindings[] | select(.tool == "stylelint" and .pair != null)
	| [$r.id, $r.status, (.pair | tostring), .entry, ({rules: {(.entry): (.value // true)}} | tojson)] | @tsv' \
	rulebook/*/*/rules/*.jsonl >"$work/bindings.tsv"
echo "=== bindings, as the rule files hold the pair field"
cut -f1-4 "$work/bindings.tsv"
while IFS=$'\t' read -r rule status pair entry alone; do
	[ -f "rulebook/pairs/$rule/$pair/bad.css" ] || continue
	config=$built
	if [ "$status" != active ] && [ "$status" != trial ]; then
		config=$work/alone.mjs
		echo "export default $alone;" >"$config"
	fi
	side "$config" "$rule" "$pair" bad "$entry"
	side "$config" "$rule" "$pair" good "$entry"
	ran=$((ran + 1))
done <"$work/bindings.tsv"
say "- css pairs run through stylelint: $ran; all as written: $([ "$failed" = 0 ] && echo yes || echo NO)"
[ "$ran" = 49 ] || { echo "::error::$ran css pairs ran, not the 49 counted"; failed=1; }
exit "$failed"
