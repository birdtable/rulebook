#!/usr/bin/env bash
# The sample projects in samples/, each set up by gragas on the rulebook this commit releases, so that every
# linter file is the one built for the project: check ends 0 on the good state and 1 on a bad file, and the tool
# itself names its finding in a bad line. It approves plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/samples.sh [go|ts|react|astro]...
# With no name it runs all four. samples.yml gives each a job of its own, so a name added here is added there.
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard samples.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh

# A Go sample is told that ESLint is of other parts, and a TypeScript one that golangci-lint is, which is right.
# The plants: such a row of the sample's own linter still counts, or a sample with nothing checked would be green.
for pair in golangci-lint:eslint eslint:golangci-lint; do
	planted=$(echo '{"not_checked":[{"tool":"'"${pair%:*}"'","left":{"other_parts":true},"msg":"planted"}]}' |
		unchecked /dev/stdin "${pair#*:}")
	[ "$planted" = planted ] || { echo "::error::a ${pair%:*} row of other parts did not count"; exit 1; }
done

work=$(mktemp -d "${RUNNER_TEMP:?}/samples.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
# The validate job sets up no Node of its own.
. .github/ci/pins.sh
pinned_node "$work"

# The pairs of the rules gragas's own checks hold, each in the sample of its language: check names the rule over
# the bad side and not over the good one. The end code only records, since the pair's files stand in a project
# that was not written around them.
pairs="ts-server:gates.shared.8 ts-server:supply.secrets.4 ts-server:ts.runtime.1 go-cli:gates.ratchets.1 go-cli:gates.hooks.4 go-cli:gates.command.1"
# pair_steps <sample>: declares the two rows of each of its pairs.
pair_steps() {
	local entry rule
	for entry in $pairs; do
		[ "${entry%:*}" = "$1" ] || continue
		rule=${entry#*:}
		step "$rule-bad" any "$rule" "$rule, the pair's bad side in $1"
		step "$rule-good" any none "$rule, the pair's good side in $1"
	done
}

# The golangci-lint pairs pairs-tools.sh lists, on the config built for the Go sample rather than the one in the
# release's presets/. The service rules are left out: the sample is no service.
go_pairs=$(grep -E '^go_pair ' .github/ci/pairs-tools.sh | grep -v -E '^go_pair service\.')

# rc_steps <prefix> <what> <check/entry>: the rows of rulebook-checks in a sample. gragas never starts its checkers:
# check holds their built config to the rulebook, and the findings in the project's files come from the run line
# gragas prints for CI.
rc_steps() {
	step "$1-rc-check" 0 judged "$2, rulebook-checks judged by check, good state"
	step "$1-rc-run" 0 - "$2, rulebook-checks' run line, good state"
	step "$1-rc-lowered" 1 rulebook-checks "$2, one entry of its built config lowered, check"
	step "$1-rc-broken" 1 "$3" "$2, a file that breaks a rule, the run line"
	step "$1-rc-absent" "not 0" not-installed "$2, the release's package taken out, check"
}

# Each sample declares its own rows, so that a job of one sample is judged on those alone.
steps_go() {
	step go-good 0 - "Go alone, good state"
	step go-bad 1 go.errors.1 "Go alone, a new ignore comment (golangci-lint)"
	step go-tool 1 "(errcheck)" "Go alone, bad line, golangci-lint's own run"
	pair_steps go-cli
	rc_steps go "Go alone" structure/go-layout-1
	while read -r _ rule pair _; do
		step "lint-$rule-$pair" 0 - "golangci-lint pair, bad red and good clean"
	done <<<"$go_pairs"
	step dg-noarch 0 - "depguard without part arch: the earlier bans less arch's, none new"
	step dg-arch 0 - "depguard with part arch: the earlier bans, none gone, none new"
	step ban-no-arch 0 - "syscall in a project without part arch"
	step ban-arch 1 arch.ports.24 "syscall in a project with part arch"
	step half-style 1 cli.look.1 "a styling library, with cli.look.1 and without arch.shared.7"
	step half-terminal 0 - "a terminal library, with cli.look.1 and without arch.shared.7"
}
steps_ts() {
	step ts-good 0 - "TypeScript server, good state"
	step ts-bad 1 ts.type-safety.1 "TypeScript server, a new ignore comment (eslint)"
	step ts-tool 1 @typescript-eslint/no-explicit-any "TypeScript server, bad line, eslint's own run"
	pair_steps ts-server
	rc_steps ts "TypeScript server" project-config/ts-lint-config-2-pruned
	step ts-pairs-eslint 0 - "ESLint pairs of the TypeScript sample's parts, on its built config"
	step ts-pairs-tsc 0 - "tsc pairs, on the TypeScript sample's built preset"
	step ts-modes 0 - "tsc's module mode files, over the TypeScript sample's built preset"
}
steps_react() {
	step react-good 0 - "React app, good state"
	step react-bad 1 ts.type-safety.1 "React app, a new ignore comment (eslint)"
	step react-tool 1 react/no-array-index-key "React app, bad line, eslint's own run"
	rc_steps react "React app" web-source/web-accessibility-6-zoom
	step react-pairs-eslint 0 - "ESLint pairs of the React sample's parts, on its built config"
}
steps_astro() {
	# Astro: check alone, since no script here sets up an Astro project's own linter yet.
	step astro-good 0 - "Astro site, good state"
	step astro-bad 1 ts.type-safety.1 "Astro site, a new ignore comment"
	rc_steps astro "Astro site" web-source/astro-lint-1-inline
}

if [ $# = 0 ]; then set -- go ts react astro; fi
for name; do "steps_$name"; done

trap 'table || exit 1' EXIT

samples_setup
# shellcheck disable=SC2034
every_place=1
# The npm tools the samples' rules run besides: add_plugins installs each by its plugin's line.
locked="$locked dependency-cruiser spectral html-validate stylelint"
more_programs

# paired <sample> <tool of other parts>: each side of its pairs laid over the sample's good state, judged, and taken out again.
# The pairs' rules are bound at the run point land. The names pair's list is the one made-up word its pages use.
paired() {
	local entry rule side code red key folder=$work/$1 run_point=land
	echo zorblax >"$work/names.txt"
	jq --arg f "$work/names.txt" '."names-file" = $f' "$work/home-$1/.config/gragas/settings.json" >"$work/settings.json"
	cp "$work/settings.json" "$work/home-$1/.config/gragas/settings.json"
	for entry in $pairs; do
		[ "${entry%:*}" = "$1" ] || continue
		rule=${entry#*:}
		# A pair the rulebook does not hold leaves its rows "not run", and the rest goes on.
		[ -d "rulebook/pairs/$rule/1" ] || continue
		for side in bad good; do
			cp -r "rulebook/pairs/$rule/1/$side/." "$folder"
			# gragas reads its checks file as one canonical line of JSON; a pair writes it to be read.
			if [ -f "rulebook/pairs/$rule/1/$side/.gragas/checks.json" ]; then
				jq -cS . "rulebook/pairs/$rule/1/$side/.gragas/checks.json" >"$folder/.gragas/checks.json"
			fi
			# The Go sample's exception for this rule would hide the finding; the reset below brings it back.
			[ "$rule" != gates.command.1 ] || rm "$folder/gate/exemptions.json"
			committed "$folder" "$rule-$side"
			judged "$folder" "${2:-}"
			# A finding of a tool's config names its rule in its words alone.
			key=$(jq -r --arg rule "$rule" 'if any(.findings[]; .rule == $rule or (.msg // "" | startswith($rule + " "))) then $rule else "none" end' \
				"$work/check.json" 2>/dev/null) || key=-
			[ -z "$red" ] || code="$code, not judged"
			got "$rule-$side" "$code" "$key" "$red"
			git -C "$folder" reset -q --hard base
		done
	done
}

# run_line <sample>: the run line of rulebook-checks, letter for letter as gragas printed it and wire put it in the
# sample's CI. Sets code, its answer in run.out.
run_line() {
	local words
	read -r -a words <<<"$line"
	code=0
	# The base ref gg gives check: without one the entries that compare are not judged.
	in_project "$work/$1" "$work/home-$1" env ${gg_base-GRAGAS_BASE_REF=base} "${words[@]}" >"$work/run.out" 2>&1 || code=$?
	cat "$work/run.out"
}

# rc_rows <prefix> <sample> <check/entry> <file> <text> <tool of other parts>: the five rows rc_steps declares.
rc_rows() {
	local folder=$work/$2 code red key line built=.gragas/presets/rulebook-checks/checks.json
	# The broken file's row stands on an entry that turns a run red: one that only warns would end the run with 0.
	if ! jq -e --arg id "$3" '.checks[$id].level == "error"' "$folder/$built" >/dev/null; then
		echo "::error::$2: $3 is not at error in $built, so a broken file could not turn its run line red"
		return 1
	fi
	judged "$folder" "$6"
	left
	key=$(jq -r 'if any(.not_checked[]; .tool == "rulebook-checks") then "not-judged" else "judged" end' "$work/check.json" 2>/dev/null) || key=-
	got "$1-rc-check" "$code" "$key" "$red"

	line=$(sed -n -E 's#^ *- run: (node .*/checkers/rulebook-checks/run\.mjs .*)$#\1#p' "$folder/.github/workflows/ci.yml" | head -n 1)
	if [ -z "$line" ]; then
		echo "::error::$2: gragas put no run line of rulebook-checks in the sample's CI"
	else
		run_line "$2"
		got "$1-rc-run" "$code" -
		mkdir -p "$(dirname "$folder/$4")"
		printf '%s\n' "$5" >"$folder/$4"
		committed "$folder" "$1-rc-broken"
		run_line "$2"
		key=-
		! grep -q -F "finding $3 " "$work/run.out" || key=$3
		got "$1-rc-broken" "$code" "$key"
		git -C "$folder" reset -q --hard base
	fi

	# The first entry at error is set to info, every other byte kept.
	if sed -E '0,/("level": ?)"error"/s//\1"info"/' "$folder/$built" >"$work/lowered" && ! cmp -s "$work/lowered" "$folder/$built"; then
		cp "$work/lowered" "$folder/$built"
		committed "$folder" "$1-rc-lowered"
		judged "$folder" "$6"
		left
		key=$(jq -r 'if any(.findings[]; .fails == true and (tostring | contains("rulebook-checks"))) then "rulebook-checks" else "-" end' "$work/check.json" 2>/dev/null) || key=-
		got "$1-rc-lowered" "$code" "$key"
		git -C "$folder" reset -q --hard base
	else
		echo "::error::$2: $built has no entry at error to lower"
	fi

	mv "$folder/node_modules/gragas-rules" "$work/$1.release"
	judged "$folder" "$6"
	left
	# The row of rulebook-checks itself: ESLint's preset comes from the same package and says the same of it.
	key=$(jq -r 'if any(.not_checked[]; .tool == "rulebook-checks" and (.msg // "" | contains("gragas-rules is not installed"))) then "not-installed" else "-" end' "$work/check.json" 2>/dev/null) || key=-
	[ "$code" = 0 ] || code="not 0"
	got "$1-rc-absent" "$code" "$key"
	mv "$work/$1.release" "$folder/node_modules/gragas-rules"
}

# go_pair <rule> <pair> <pair_path> <linter> <expected message>: each side alone in a module of its own, under
# the Go sample's built config with that linter alone.
go_pair() {
	local rule=$1 pair=$2 path=$3 linter=$4 expected=$5 side dir code end=0 note=""
	for side in bad good; do
		dir=$work/go-pairs/$rule/$pair/$side
		mkdir -p "$dir/$(dirname "$path")"
		printf 'module example.test/pair\n\ngo %s\n' "$(. .github/ci/pins.sh && pin go)" >"$dir/go.mod"
		# A side that is a folder is a module of its own, as in pairs-tools.sh.
		if [ -d "rulebook/pairs/$rule/$pair/$side" ]; then
			cp -R "rulebook/pairs/$rule/$pair/$side/." "$dir"
		else
			cp "rulebook/pairs/$rule/$pair/$side.go" "$dir/$path"
		fi
		# After the side, so that no side brings a config of its own.
		cp "$work/${pair_sample:-go-cli}/.gragas/presets/golangci-lint/.golangci.yml" "$dir/.golangci.yml"
		git init -q "$dir"
		code=0
		in_project "$dir" "$work/home-${pair_sample:-go-cli}" golangci-lint run --config .golangci.yml --enable-only "$linter" \
			--output.json.path "$dir/out.json" ./... >"$dir/out.txt" 2>&1 || code=$?
		if [ "$side" = bad ]; then
			[ "$code" = 1 ] && jq -e --arg linter "$linter" --arg want "$expected" \
				'.Issues // [] | length > 0 and all((.FromLinter as $from | $linter | split(",") | index($from)) and (.Text | contains($want)))' "$dir/out.json" >/dev/null 2>&1 ||
				{ end=1 note="$note bad not as expected (exit $code)"; cat "$dir/out.txt"; }
		else
			[ "$code" = 0 ] || { end=1 note="$note good not clean (exit $code)"; cat "$dir/out.txt"; }
		fi
	done
	got "lint-$rule-$pair" "$end" - "$note"
}

# depguard_bans <step> <sample> <sed script over the earlier bans>: the bans of the rules whose lists left
# presets/golangci-lint/settings.yml, as the sample's built file has them, against depguard-bans.txt, the lists as
# that file held them. The script takes out the bans the sample's parts no longer bring.
depguard_bans() {
	local end=0 rules
	rules=$(cut -f3 .github/ci/depguard-bans.txt | cut -d: -f1 | cut -d, -f1 | LC_ALL=C sort -u | paste -sd'|' -)
	sed -e "$3" .github/ci/depguard-bans.txt | LC_ALL=C sort -u >"$work/$1.want"
	yq -o=json '.linters.settings.depguard.rules' "$work/$2/.gragas/presets/golangci-lint/.golangci.yml" |
		jq -r --arg rules "^(${rules//./\\.})[:,]" '.[] | (.files | join(" ")) as $files | .deny[] | select(.desc | test($rules)) | [$files, .pkg, .desc] | @tsv' |
		LC_ALL=C sort -u >"$work/$1.got" || end=1
	echo "--- $1: gone (-) and new (+) against the earlier bans of this sample"
	diff -u "$work/$1.want" "$work/$1.got" || end=1
	got "$1" "$end" -
}

# ban <step> <sample> <word> <import>: golangci-lint's depguard alone, on one file of the sample that imports it.
ban() {
	linted "$1" "$work/$2" "$work/home-$2" internal/ledger/banned.go \
		$'package ledger\n\nimport _ "'"$4"'"' "$3" \
		golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml --enable-only depguard
}

# stubbed <sample> <module>...: each module as an empty one inside the sample, so that an import of it loads
# with nothing fetched.
stubbed() {
	local folder=$work/$1 module name go
	shift
	# The sample's own go line: go refuses a requirement newer than the main module.
	go=$(sed -n 's/^go //p' "$folder/go.mod")
	for module in "$@"; do
		name=${module##*/}
		mkdir -p "$folder/stubs/$name"
		printf 'module %s\n\ngo %s\n' "$module" "$go" >"$folder/stubs/$name/go.mod"
		echo "package $name" >"$folder/stubs/$name/$name.go"
		printf '\nrequire %s v0.0.0\n\nreplace %s => ./stubs/%s\n' "$module" "$module" "$name" >>"$folder/go.mod"
	done
}

# eslint_pairs <sample> <parts> <kinds> <step>: pairs-tools' ESLint run, with the config built for the sample beside
# the packages it imports, over the bindings of the sample's parts that reach its kinds.
eslint_pairs() {
	local end=0 node=$work/eslint-node-$1
	mkdir "$node"
	cp .github/ci/pairs-tools/{package.json,package-lock.json,eslint.mjs} "$node/"
	cp "$work/$1/.gragas/presets/eslint/eslint.config.mjs" "$node/"
	npm ci --prefix "$node" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
	# The preset imports the rulebook's own checker through the release's package: the one the sample installed is set
	# beside the others, after npm ci, which empties node_modules.
	cp -R "$work/$1/node_modules/gragas-rules" "$node/node_modules/"
	PAIR_PARTS=$2 PAIR_KINDS=$3 node "$node/eslint.mjs" "$node/eslint.config.mjs" "$node/run" "$root" || end=1
	got "$4" "$end" -
}

# tsc_pairs: tsc-pairs.sh on the preset built for the TypeScript sample, by the typescript the pairs' lock holds.
tsc_pairs() {
	local end=0
	TSC_PRESET_DIR=$work/ts-server/.gragas/presets/tsc \
		bash .github/ci/tsc-pairs.sh "$work/eslint-node-ts-server/node_modules/typescript/bin/tsc" || end=1
	got ts-pairs-tsc "$end" -
	end=0
	npm ci --prefix checkers/eslint-plugin --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
	TSC_PRESET_DIR=$work/ts-server/.gragas/presets/tsc node --test held/tsc/test/modes.test.mjs || end=1
	got ts-modes "$end" -
}

# Each block is a shell of its own, so that a red one hides none of the others.
try_go() (
	set -e
	sample go-cli go code,tests,go,cli,gates,supply cli
	good go-good "$work/go-cli" eslint
	bad go-bad "$work/go-cli" go.errors.1 internal/ledger/clear.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path) //nolint:errcheck\n}' eslint
	linted go-tool "$work/go-cli" "$work/home-go-cli" internal/ledger/clear.go \
		$'package ledger\n\nimport "os"\n\nfunc Clear(path string) {\n\tos.Remove(path)\n}' \
		'(errcheck)' golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml
	paired go-cli eslint
	rc_rows go go-cli structure/go-layout-1 pkg/store/store.go "$(cat rulebook/pairs/go.layout.1/1/bad/pkg/store/store.go)" eslint
	eval "$(grep -v -E '^go_pair (go\.libraries|arch)\.' <<<"$go_pairs")"
	# The same sample with part arch: its bans, and the pairs of its rules, are built for it alone.
	sample go-arch go code,tests,go,cli,gates,supply,arch cli go-cli
	pair_sample="go-arch"
	eval "$(grep '^go_pair arch\.' <<<"$go_pairs")"
	pair_sample="go-cli"
	depguard_bans dg-noarch go-cli '/\tarch\./d'
	depguard_bans dg-arch go-arch ''
	ban ban-no-arch go-cli arch.ports.24 syscall
	ban ban-arch go-arch arch.ports.24 syscall
	stubbed go-cli github.com/fatih/color golang.org/x/term
	ban half-style go-cli cli.look.1 github.com/fatih/color
	ban half-terminal go-cli arch.shared.7 golang.org/x/term
	git -C "$work/go-cli" reset -q --hard base
	rm -rf "$work/go-cli/stubs"
	# Last, since it changes the sample's pin and so its built config.
	every_library go-cli
	eval "$(grep '^go_pair go\.libraries\.' <<<"$go_pairs")"
)
try_ts() (
	set -e
	sample ts-server ts code,tests,ts,service,gates,supply service
	good ts-good "$work/ts-server" golangci-lint
	bad ts-bad "$work/ts-server" ts.type-safety.1 src/held.ts \
		$'// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const held: any = 1;' golangci-lint
	linted ts-tool "$work/ts-server" "$work/home-ts-server" src/held.ts 'export const held: any = 1;' \
		@typescript-eslint/no-explicit-any npx --no-install eslint src/held.ts
	paired ts-server golangci-lint
	rc_rows ts ts-server project-config/ts-lint-config-2-pruned package.json "$(cat rulebook/pairs/ts.lint-config.2/1/bad/package.json)" golangci-lint
	eslint_pairs ts-server code,tests,ts,service,gates,supply service ts-pairs-eslint
	tsc_pairs
)

try_react() (
	set -e
	sample react-web ts code,tests,ts,web,react,gates,supply web-app
	good react-good "$work/react-web" golangci-lint
	bad react-bad "$work/react-web" ts.type-safety.1 src/held.ts \
		$'// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const held: any = 1;' golangci-lint
	linted react-tool "$work/react-web" "$work/home-react-web" src/rows.tsx \
		'export const Rows = ({ names }: { names: string[] }) => names.map((name, at) => <li key={at}>{name}</li>);' \
		react/no-array-index-key npx --no-install eslint src/rows.tsx
	rc_rows react react-web web-source/web-accessibility-6-zoom index.html "$(cat rulebook/pairs/web.accessibility.6/1/bad/index.html)" golangci-lint
	every_library react-web
	eslint_pairs react-web code,tests,ts,web,react,gates,supply web-app react-pairs-eslint
)
try_astro() (
	set -e
	sample astro-site ts code,tests,ts,web,astro,gates,supply site
	good astro-good "$work/astro-site" golangci-lint
	bad astro-bad "$work/astro-site" ts.type-safety.1 src/held.ts \
		$'// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const held: any = 1;' golangci-lint
	rc_rows astro astro-site web-source/astro-lint-1-inline src/pages/index.astro "$(cat rulebook/pairs/astro.lint.1/2/bad/src/pages/index.astro)" golangci-lint
)

for name; do
	block=try_$name
	echo "--- $block"
	set +e
	"$block"
	echo "$block ended $?"
	set -e
done
