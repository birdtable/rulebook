# shellcheck shell=bash
# A project set up as a user would, on a gragas and a rulebook the caller chose. The caller sets work, root,
# gragas (the binary), from (the rulebook's repository) and version. Sourced after gragas-tries-lib.sh.

export GIT_AUTHOR_NAME=try GIT_AUTHOR_EMAIL=try@example.invalid
export GIT_COMMITTER_NAME=try GIT_COMMITTER_EMAIL=try@example.invalid

# The plugins the release holds.
locked="ast-grep eslint golangci-lint markdownlint tsc"

# fetch_tools: each plugin's bundle from its public tag, held to tools.yaml's object and commit, and the
# golangci-lint release tools.yaml pins, first on PATH.
fetch_tools() {
	local name version digest ref tag object commit
	. .github/ci/release-checks.sh
	pins=$(lock_pins "$root" folder)
	mkdir -p "$work/bundles" "$work/bin"
	while read -r ref digest; do
		name=${ref%@*} version=${ref#*@}
		read -r tag object commit <<<"$(sed -n -E "s#^  ${ref//./\\.}: \{tag: ([^,]+), object: ([0-9a-f]{40}), commit: ([0-9a-f]{40}),.*#\1 \2 \3#p" tools.yaml)"
		[ -n "$commit" ] || { echo "::error file=tools.yaml::no pin of $ref"; return 1; }
		git clone -q --depth 1 --branch "$tag" https://github.com/birdtable/gragas-plugins "$work/bundles/$name"
		[ "$(git -C "$work/bundles/$name" rev-parse "refs/tags/$tag")" = "$object" ]
		[ "$(git -C "$work/bundles/$name" rev-parse HEAD)" = "$commit" ]
	done <<<"$pins"
	. .github/ci/golangci-lint.sh
	golangci_lint "$work/bin"
	export PATH="$work/bin:$work/bin/npm/bin:$PATH" GOBIN="$work/bin"
}

# machine <home>: what the gragas under test asks of a machine, written once: the network block on, which
# eslint and tsc are read behind, and each tool's program outside the project, since none is started below it.
machine() {
	local dir=$1/.config/gragas
	[ ! -f "$dir/settings.yaml" ] || return 0
	mkdir -p "$dir"
	printf 'version: 1\nsandbox: netblock\n' >"$dir/settings.yaml"
	printf 'version: 1\ntools:\n  ast-grep@0.51.0: %s\n  eslint@10.16.0: %s\n  golangci-lint@%s: %s\n  markdownlint-cli2@0.24.0: %s\n  tsc@6.0.3: %s\n' \
		"$work/bin/ast-grep" "$work/bin/npm/bin/eslint" "${lint_version:?}" "$work/bin/golangci-lint" \
		"$work/bin/npm/bin/markdownlint-cli2" "$work/bin/npm/bin/tsc" >"$dir/tools.yaml"
}

# gg <folder> <gragas arguments>: the gragas under test, or the one in GG, in that folder. GG_BASE is the base ref.
gg() {
	local folder=$1
	shift
	[ "${GG:-$gragas}" != "$gragas" ] || machine "$work/home-$(basename "$folder")"
	in_project "$folder" "$work/home-$(basename "$folder")" env GRAGAS_BASE_REF="${GG_BASE:-base}" \
		"${GG:-$gragas}" "$@" </dev/null
}

# add_plugins <folder> <name>...: each added, or upgraded where the project holds an older one of the name,
# and approved at the locked digest, with the tool it runs.
add_plugins() {
	local folder=$1 name ref digest install
	shift
	for name in "$@"; do
		read -r ref digest <<<"$(grep "^$name@" <<<"$pins")"
		echo "--- $ref"
		if jq -e --arg n "$name" 'any(.plugins[]; .name == $n)' "$folder/plugins/lock.json" >/dev/null 2>&1; then
			gg "$folder" plugin upgrade "$work/bundles/$name/plugins" "$ref" --apply
		else
			gg "$folder" plugin add "$work/bundles/$name/plugins/$name/${ref#*@}" --apply
		fi
		gg "$folder" plugin approve "$ref" --digest "$digest" --apply
		install=$(jq -r '.wiring.install // [] | @tsv' "$work/bundles/$name/plugins/$name/${ref#*@}/plugin.json")
		[ -n "$install" ] || continue
		local words
		IFS=$'\t' read -r -a words <<<"$install"
		case ${words[0]} in
		npm) npm_tools "${words[@]:2}" ;;
		go) [ "$name" = golangci-lint ] || "${words[@]}" ;;
		*) echo "::error::$name: an install line that is neither npm's nor go's"; return 1 ;;
		esac
	done
}

# npm_tools <install line's words>: the packages of an npm install line, global under work, no install script run.
# ast-grep's own script only puts its platform binary in place, so that is done here.
npm_tools() {
	local word packages=()
	for word in "$@"; do
		case $word in -*) ;; *) packages+=("$word") ;; esac
	done
	npm install --silent --ignore-scripts --no-audit --no-fund --legacy-peer-deps -g --prefix "$work/bin/npm" "${packages[@]}"
	case ${packages[0]} in
	@ast-grep/cli@*)
		local root_of
		root_of=$(npm root -g --prefix "$work/bin/npm")/@ast-grep
		cp "$(find "$root_of" -path '*cli-linux-x64-gnu/ast-grep' -type f | head -1)" "$work/bin/ast-grep"
		rm "$work/bin/npm/bin/ast-grep"
		;;
	esac
}

# set_up <folder> <ts|go> <all|eslint>: an empty project, fetched and pinned, its plugins approved, its tools
# configured as their pages and plugins say, committed, with the good state marked as base.
set_up() {
	local folder=$1 part=$2 which=$3
	mkdir -p "$folder/src"
	git -C "$folder" init -q -b main
	printf 'node_modules/\n' >"$folder/.gitignore"
	if [ "$part" = ts ]; then
		echo '{"name":"try","private":true,"type":"module"}' >"$folder/package.json"
		echo 'export const answer = 42;' >"$folder/src/answer.ts"
	else
		printf 'module example.invalid/try\n\ngo 1.27\n' >"$folder/go.mod"
		printf 'package main\n\nfunc main() {}\n' >"$folder/main.go"
	fi
	committed "$folder" empty
	gg "$folder" init --kind project --rulebook gragas-rules --from "$from" --version "$version" \
		${hash:+--content-hash} ${hash:+"$hash"} --parts "$part" --kinds cli --apply
	gg "$folder" fetch --apply
	if [ "$part" = ts ]; then eslint_package "$folder"; fi
	if [ "$which" = eslint ]; then
		add_plugins "$folder" eslint
	else
		# shellcheck disable=SC2086
		add_plugins "$folder" $locked
	fi
	configure "$folder" "$part"
	committed "$folder" good
	git -C "$folder" branch -f base
}

# eslint_package <folder>: the ESLint page's own npm command, its source swapped for the release under test.
eslint_package() {
	local line words
	line=$(bash .github/ci/eslint-page.sh command npm)
	if [ "$from" != https://github.com/birdtable/rulebook ]; then
		line=${line//github:birdtable\/rulebook#v$version/git+file://$from#v$version}
	fi
	read -r -a words <<<"$line"
	[ "${words[0]}" = npm ] || { echo "::error file=docs/tools/eslint.md::no npm command"; return 1; }
	(cd "$1" && "${words[@]}" --ignore-scripts --no-audit --no-fund)
}

# configure <folder> <ts|go>: the project's own tool configs and its CI, from the pages and the plugins.
configure() {
	local folder=$1 part=$2 name ref line
	mkdir -p "$folder/.github/workflows"
	{
		printf 'on:\n  pull_request:\njobs:\n  gate:\n    runs-on: ubuntu-latest\n    steps:\n      - run: gragas check\n'
		for name in $locked; do
			read -r ref _ <<<"$(grep "^$name@" <<<"$pins")"
			line=$(jq -r '.wiring.run_line // ""' "$work/bundles/$name/plugins/$name/${ref#*@}/plugin.json")
			case $part:$name in
			ts:eslint | ts:tsc | go:golangci-lint) [ -z "$line" ] || printf '      - run: %s\n' "$line" ;;
			esac
		done
		[ "$part" != ts ] || printf '      - run: ast-grep scan\n'
	} >"$folder/.github/workflows/ci.yml"
	[ "$part" = ts ] || return 0
	awk '/^```js$/ { block = 1; text = ""; next }
		/^```$/ { if (block && text ~ /import rulebook from/) { printf "%s", text; exit } block = 0; next }
		block { text = text $0 "\n" }' docs/tools/eslint.md >"$folder/eslint.config.js"
	echo '{"extends":"./.gragas/presets/tsc/tsconfig.json","include":["src"]}' >"$folder/tsconfig.json"
	printf 'ruleDirs:\n  - .gragas/presets/ast-grep\n' >"$folder/sgconfig.yml"
}

# judged <folder>: check, its whole answer printed. Sets code, and red: the words that make a judged run count for
# nothing, "" for none. A locked plugin that was not checked is one; another tool is only printed.
judged() {
	code=0
	gg "$1" check --json >"$work/check.json" 2>"$work/check.err" || code=$?
	cat "$work/check.json" "$work/check.err"
	red=$(jq -r --arg locked "$locked markdownlint-cli2" '($locked | split(" ")) as $held | [.not_checked[]
		| select((.tool // "") as $t | ($held | index($t)) or (.msg | test("was not held to the lock|no installed build")))
		| .msg] | join("; ")' "$work/check.json" 2>/dev/null) || red="check printed no JSON"
	echo "tools not checked: $(jq -r '[.not_checked[].tool // empty] | unique | join(" ")' "$work/check.json" 2>/dev/null)"
}

# good <step> <folder>: for page-alone, the other four have to be named and the installed build found.
good() {
	local code red key=-
	judged "$2"
	if [ "$1" = page-alone ]; then
		local name
		for name in ast-grep tsc; do
			jq -e --arg t "$name" 'any(.not_checked[]; .tool == $t)' "$work/check.json" >/dev/null ||
				code="$code, $name not named"
		done
		! grep -q 'no installed build' "$work/check.json" || code="$code, no installed build"
		got "$1" "$code" "$key"
	elif [ -n "$red" ]; then
		got "$1" "$code, not judged" "$key" "$red"
	else
		got "$1" "$code" "$key"
	fi
}

# bad <step> <folder> <rule> <file> <text>: the one file added to the good state, judged, and taken out again.
bad() {
	local code red key
	mkdir -p "$(dirname "$2/$4")"
	printf '%s\n' "$5" >"$2/$4"
	committed "$2" "$1"
	judged "$2"
	key=$(jq -r --arg rule "$3" 'first(.findings[] | select(.rule == $rule) | .rule) // "-"' "$work/check.json" 2>/dev/null) || key=-
	if [ -n "$red" ]; then code="$code, not judged"; fi
	got "$1" "$code" "$key" "$red"
	git -C "$2" reset -q --hard base
}
