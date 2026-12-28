#!/usr/bin/env bash
# The sample projects in samples/, each set up by gragas on the rulebook this commit releases, so that every
# linter file is the one built for the project: check ends 0 on the good state and 1 on a bad file, and the tool
# itself names its finding in a bad line. It approves plugins, so it runs on a hosted runner alone.
#
# usage, from the repository's root: bash .github/ci/samples.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard samples.sh
. .github/ci/gragas-project.sh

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

step go-good 0 - "Go alone, good state"
step go-bad 1 go.errors.1 "Go alone, a new ignore comment (golangci-lint)"
step go-tool 1 "(errcheck)" "Go alone, bad line, golangci-lint's own run"
# A ban on a Go import reaches a project where its rule does: by the parts it takes and by its kind.
step ban-cli 1 cli.config.7 "command-line program, flag imported outside cmd/"
step ban-library 0 - "library of the same parts, the same file"
step ban-no-arch 0 - "Go project without the part arch, syscall imported"
step ban-arch 1 arch.ports.24 "the same file with the part arch"
step ts-good 0 - "TypeScript server, good state"
step ts-bad 1 ts.type-safety.1 "TypeScript server, a new ignore comment (eslint)"
step ts-tool 1 @typescript-eslint/no-explicit-any "TypeScript server, bad line, eslint's own run"
# The pairs of the rules gragas's own checks hold, each in the sample of its language: check names the rule over
# the bad side and not over the good one. The end code only records, since the pair's files stand in a project
# that was not written around them.
pairs="ts-server:gates.shared.8 ts-server:supply.secrets.4 ts-server:ts.runtime.1 go-cli:gates.ratchets.1"
for entry in $pairs; do
	rule=${entry#*:}
	step "$rule-bad" any "$rule" "$rule, the pair's bad side in ${entry%:*}"
	step "$rule-good" any none "$rule, the pair's good side in ${entry%:*}"
done

# The golangci-lint pairs pairs-tools.sh lists, on the config built for the Go sample rather than the one in the
# release's presets/. The service rules are left out: the sample is no service.
go_pairs=$(grep -E '^go_pair ' .github/ci/pairs-tools.sh | grep -v -E '^go_pair service\.')
while read -r _ rule pair _; do
	step "lint-$rule-$pair" 0 - "golangci-lint pair, bad red and good clean"
done <<<"$go_pairs"

step ts-pairs-eslint 0 - "ESLint pairs of the TypeScript sample's parts, on its built config"

step ts-pairs-tsc 0 - "tsc pairs, on the TypeScript sample's built preset"
step ts-modes 0 - "tsc's module mode files, over the TypeScript sample's built preset"

step react-good 0 - "React app, good state"
step react-bad 1 ts.type-safety.1 "React app, a new ignore comment (eslint)"
step react-tool 1 react/no-array-index-key "React app, bad line, eslint's own run"
step react-pairs-eslint 0 - "ESLint pairs of the React sample's parts, on its built config"
# Astro: check alone, since no script here sets up an Astro project's own linter yet.
step astro-good 0 - "Astro site, good state"
step astro-bad 1 ts.type-safety.1 "Astro site, a new ignore comment"

trap 'table || exit 1' EXIT

build_gragas "$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)"
source=$work/build/source
rulebook_source
# A build with no version stamp calls itself older than the release asks for.
engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
stamped "$work/stamped/gragas" ""
gragas=$work/stamped/gragas
fetch_tools

# banned <step> <sample> <rule> <text>: one file that imports a banned package, judged by depguard alone on the
# config built for the sample.
banned() {
	linted "$1" "$work/$2" "$work/home-$2" internal/ledger/banned.go "$4" "$3" \
		golangci-lint run --config .gragas/presets/golangci-lint/.golangci.yml --enable-only depguard
}
flags=$'package ledger\n\nimport "flag"\n\nvar Verbose = flag.Bool("verbose", false, "say more")'
signals=$'package ledger\n\nimport "syscall"\n\nconst Stop = syscall.SIGTERM'

# sample <name> <ts|go> <parts> <kinds> [<source>]: the sample copied out, set up as a user would, its good state marked base.
sample() {
	local folder=$work/$1 part=$2
	cp -r ".github/ci/samples/${5:-$1}" "$folder"
	git -C "$folder" init -q -b main
	printf 'node_modules/\n' >"$folder/.gitignore"
	committed "$folder" sample
	local words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
		${hash:+--content-hash} ${hash:+"$hash"} --parts "$3" --kinds "$4")
	approve_release "$folder" "${words[@]}"
	gg "$folder" init "${words[@]}" --apply
	gg "$folder" fetch --apply
	if [ "$part" = ts ]; then eslint_package "$folder"; fi
	case ,$3, in
	*,react,*) react_package "$folder" ;;
	*,astro,*) (cd "$folder" && npm install --save-exact --legacy-peer-deps --ignore-scripts --no-audit --no-fund astro@7.5.1) ;;
	esac
	# shellcheck disable=SC2086
	add_plugins "$folder" $locked
	configure "$folder" "$part"
	case ,$3, in *,react,*)
		echo '{"extends":"./.gragas/presets/tsc/tsconfig.json","compilerOptions":{"jsx":"react-jsx"},"include":["src"]}' >"$folder/tsconfig.json"
		;;
	esac
	[ "$part" != go ] || exempt_tiers "$folder"
	committed "$folder" good
	git -C "$folder" branch -f base
}

# paired <sample> <tool of other parts>: each side of its pairs laid over the sample's good state, judged, and taken out again.
# The pairs' rules are bound at the run point land. The names pair's list is the one made-up word its pages use.
paired() {
	local entry rule side code red key folder=$work/$1 run_point=land
	echo zorblax >"$work/names.txt"
	printf 'names-file: %s\n' "$work/names.txt" >>"$work/home-$1/.config/gragas/settings.yaml"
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

# go_pair <rule> <pair> <pair_path> <linter> <expected message>: each side alone in a module of its own, under
# the Go sample's built config with that linter alone.
go_pair() {
	local rule=$1 pair=$2 path=$3 linter=$4 expected=$5 side dir code end=0 note=""
	for side in bad good; do
		dir=$work/go-pairs/$rule/$pair/$side
		mkdir -p "$dir/$(dirname "$path")"
		printf 'module example.test/pair\n\ngo %s\n' "$(. .github/ci/pins.sh && pin go)" >"$dir/go.mod"
		cp "$work/go-cli/.gragas/presets/golangci-lint/.golangci.yml" "$dir/.golangci.yml"
		cp "rulebook/pairs/$rule/$pair/$side.go" "$dir/$path"
		git init -q "$dir"
		code=0
		in_project "$dir" "$work/home-go-cli" golangci-lint run --config .golangci.yml --enable-only "$linter" \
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

# eslint_pairs <sample> <parts> <step>: pairs-tools' ESLint run, with the config built for the sample beside the
# packages it imports, over the bindings of the sample's parts.
eslint_pairs() {
	local end=0 node=$work/eslint-node-$1
	mkdir "$node"
	cp .github/ci/pairs-tools/{package.json,package-lock.json,eslint.mjs} "$node/"
	cp "$work/$1/.gragas/presets/eslint/eslint.config.mjs" "$node/"
	npm ci --prefix "$node" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
	PAIR_PARTS=$2 node "$node/eslint.mjs" "$node/eslint.config.mjs" "$node/run" "$root" || end=1
	got "$3" "$end" -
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
	eval "$go_pairs"
	banned ban-cli go-cli cli.config.7 "$flags"
	banned ban-no-arch go-cli arch.ports.24 "$signals"
)
try_library() (
	set -e
	sample go-library go code,tests,go,cli,gates,supply library go-cli
	banned ban-library go-library cli.config.7 "$flags"
)
try_arch() (
	set -e
	sample go-arch go code,tests,go,cli,gates,supply,arch cli go-cli
	banned ban-arch go-arch arch.ports.24 "$signals"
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
	eslint_pairs ts-server code,tests,ts,service,gates,supply ts-pairs-eslint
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
	eslint_pairs react-web code,tests,ts,web,react,gates,supply react-pairs-eslint
)
try_astro() (
	set -e
	sample astro-site ts code,tests,ts,web,astro,gates,supply site
	good astro-good "$work/astro-site" golangci-lint
	bad astro-bad "$work/astro-site" ts.type-safety.1 src/held.ts \
		$'// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const held: any = 1;' golangci-lint
)

for block in try_go try_library try_arch try_ts try_react try_astro; do
	echo "--- $block"
	set +e
	"$block"
	echo "$block ended $?"
	set -e
done
