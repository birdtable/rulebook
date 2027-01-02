# shellcheck shell=bash
# A project set up as a user would, on a gragas and a rulebook the caller chose. The caller sets work, root,
# gragas (the binary), source (the checkout it was built from), from (the rulebook's repository) and version.
# Sourced after gragas-tries-lib.sh. set_up also runs functions of samples-lib.sh, which its caller sources.

export GIT_AUTHOR_NAME=try GIT_AUTHOR_EMAIL=try@example.invalid
export GIT_COMMITTER_NAME=try GIT_COMMITTER_EMAIL=try@example.invalid

# The plugins whose tool a sample project runs. agnix, commitlint and dependency-cruiser are locked too,
# and none of them is run here: no sample's parts bind an active or trial rule of one.
locked="actionlint ast-grep conftest eslint golangci-lint jscpd knip markdownlint-cli2 syncpack tsc zizmor"
# Those of them that are of TypeScript alone: in a Go project check says they are of other parts, which is right.
ts_only="jscpd knip syncpack"

# fetch_tools: each plugin's bundle from its public tag, held to tools.yaml's object and commit, or, where the
# pin says untagged, from the pinned commit, downloaded once for all the plugins pinned to it; and the golangci-lint release tools.yaml pins, first on PATH.
fetch_tools() {
	local name version digest ref tag object commit
	. .github/ci/release-checks.sh
	pins=$(lock_pins "$root" folder) || return 1
	mkdir -p "$work/bundles" "$work/commits" "$work/bin"
	while read -r ref digest; do
		name=${ref%@*} version=${ref#*@}
		read -r tag object commit <<<"$(sed -n -E "s#^  ${ref//./\\.}: \{tag: ([^,]+), object: ([0-9a-f]{40}|untagged), commit: ([0-9a-f]{40}),.*#\1 \2 \3#p" tools.yaml)"
		[ -n "$commit" ] || { echo "::error file=tools.yaml::no pin of $ref"; return 1; }
		if [ "$object" = untagged ]; then
			# No tag to take yet: the pinned commit alone is fetched. Its tree is every plugin's, so a commit that
			# several are pinned to is fetched once and each of their folders is that checkout.
			if [ ! -d "$work/commits/$commit" ]; then
				git init -q "$work/commits/$commit" || return 1
				git -C "$work/commits/$commit" fetch -q --depth 1 --no-tags https://github.com/birdtable/gragas-plugins "$commit" || return 1
				git -C "$work/commits/$commit" checkout -q --detach "$commit" || return 1
			fi
			ln -s "$work/commits/$commit" "$work/bundles/$name" || return 1
		else
			# That plugin's folder alone: the whole tree at a tag takes some twenty seconds, seven times over.
			git clone -q --depth 1 --filter=blob:none --sparse --branch "$tag" https://github.com/birdtable/gragas-plugins "$work/bundles/$name" || return 1
			git -C "$work/bundles/$name" sparse-checkout set "plugins/$name" || return 1
			[ "$(git -C "$work/bundles/$name" rev-parse "refs/tags/$tag")" = "$object" ] || return 1
		fi
		[ "$(git -C "$work/bundles/$name" rev-parse HEAD)" = "$commit" ] || return 1
	done <<<"$pins"
	. .github/ci/golangci-lint.sh
	golangci_lint "$work/bin"
	# zizmor's plugin names no install line, so its release is taken, held to its sum. actionlint's plugin names one.
	local zizmor=zizmor-x86_64-unknown-linux-gnu.tar.gz
	curl --fail --silent --show-error --location --output "$work/bin/$zizmor" \
		"https://github.com/zizmorcore/zizmor/releases/download/v1.32.0/$zizmor" || return 1
	echo "bb110cc765eca9cd7efb2e284a956be5974c60027b0970f16397d86208a9957b  $work/bin/$zizmor" | sha256sum --check --quiet || return 1
	tar -xzf "$work/bin/$zizmor" -C "$work/bin" || return 1
	# conftest from its release, held to its sum, as zizmor above; its plugin's install line, which would build another
	# over it, is not run.
	local conftest=conftest_0.71.1_Linux_x86_64.tar.gz
	curl --fail --silent --show-error --location --output "$work/bin/$conftest" \
		"https://github.com/open-policy-agent/conftest/releases/download/v0.71.1/$conftest" || return 1
	echo "c3f6b2a753bd56e377a1e51a95ae3e057f926f2e9139f7d5b5dfbbaf810f7985  $work/bin/$conftest" | sha256sum --check --quiet || return 1
	tar -xzf "$work/bin/$conftest" -C "$work/bin" conftest || return 1
	# gragas leaves out, without a word, a PATH folder its trust walk refuses, and then says node is in none. So
	# node's own program goes beside the other tools, and each folder's mode is printed to show why.
	local real dir dirs
	real=$(node -p process.execPath)
	echo "node: $(command -v node), its own program $real"
	IFS=: read -r -a dirs <<<"$PATH"
	ls -ld "${dirs[@]}" || true
	dir=$real
	while [ "$dir" != / ]; do
		ls -ld "$dir"
		dir=$(dirname "$dir")
	done
	# what a person writes, before any gragas line.
	mkdir -p "$work/bin"
	install -m 755 "$real" "$work/bin/node"
	export PATH="$work/bin:$work/bin/npm/bin:$PATH" GOBIN="$work/bin"
}

# reads_tags, checks_ci, records_weaker: what the gragas under test takes and keeps. Its own source tells: init
# takes --tags in place of --parts and --kinds, check takes --ci and init prints a whole workflow, and weaker lines
# of a tool's config are held against a record.
reads_tags() { grep -q -F 'StringSliceVar(&f.tags, "tags"' "${source:?the checkout of the gragas under test}/internal/cli/root/init.go"; }
checks_ci() { grep -q -F 'const ciFlag = "ci"' "${source:?the checkout of the gragas under test}/internal/cli/cmd/check/project.go"; }
records_weaker() { grep -q -r -F '.gragas/baseline.jsonl' "${source:?the checkout of the gragas under test}/internal/core/api"; }
# ends_unjudged: a must rule whose own check could not run ends check not ready, with the cause in the row.
ends_unjudged() { grep -q -F 'CauseFolders GateCause = "check-folders"' "${source:?the checkout of the gragas under test}/internal/model/gate.go"; }

# name_places <folder> [<places>]: names in a new project's pin the places its ast-grep rules wait for, and places the
# files again. Without the second word they are the two React's rules wait for. A gragas that takes tags ends a check not ready until they are named; an older one is left as it is.
name_places() {
	reads_tags || return 0
	local places=${2:-'{"views":["src/views/**"],"routes":["src/routes/**"]}'}
	jq --argjson places "$places" '.rulebooks[0].places = $places' "$1/.gragas/pin.json" >"$work/named.json"
	cp "$work/named.json" "$1/.gragas/pin.json"
	gg "$1" preset --apply
}

# follow_words <parts> <kinds>: the words that tell init what the project follows; each list is comma separated.
follow_words() {
	if reads_tags; then
		echo "--tags part:${1//,/,part:},kind:${2//,/,kind:}"
	else
		echo "--parts $1 --kinds $2"
	fi
}

# check_line: the line of the project's CI that runs check.
check_line() {
	if checks_ci; then echo "gragas check --ci"; else echo "gragas check"; fi
}

# screen_workflow <file of init's screen>: the workflow init printed to be saved whole as gragas.yml, and after its
# last step, which runs check, one step for each tool's line it printed. Nothing where it printed no whole workflow.
screen_workflow() {
	awk '
		/^  ci [a-z0-9-]+  +/ { line = $0; sub(/^  ci [a-z0-9-]+  +/, "", line); tool[++tools] = line }
		/^(Or s|S)ave \.github\/workflows\/gragas\.yml whole( too)?:$/ { at = 1; next }
		at == 1 && /^  \|/ { at = 2 }
		at == 2 && !/^  \|/ { at = 3 }
		at == 2 { sub(/^  \| ?/, ""); print; whole = 1 }
		END { if (whole) for (i = 1; i <= tools; i++) print "      - run: " tool[i] }' "$1"
}

# table_workflow <file of init's screen> [<file of the steps check still names>]: where init printed no whole workflow
# for the one reason that a tool's line holds the digest of a table, a workflow of init's own ci lines at the place it
# names, /jobs/gragas/steps: check's and the other tools'. Each table's line, and each step of the second file, has a
# job of its own, as wire writes it: check, then the line, and nothing after it, which check asks of a table's line.
# Nothing for a screen that gives another reason, or none.
table_workflow() {
	awk -v extra="${2:-/dev/null}" '
		function job(name) {
			print "  " name ":\n    runs-on: ubuntu-latest\n    steps:"
			print "      - uses: actions/checkout@9c091bb21b7c1c1d1991bb908d89e4e9dddfe3e0 # v7.0.0"
			print "        with:\n          fetch-depth: 0\n          persist-credentials: false"
			print "      - run: " check
			print "        env:\n          GRAGAS_BASE_REF: origin/${{ github.base_ref || github.event.repository.default_branch }}"
		}
		/^  ci [a-z0-9-]+  +/ { line = $0; sub(/^  ci [a-z0-9-]+  +/, "", line)
			if (seen[line]++) next
			if (line ~ / --table sha256:/) table[++tables] = line; else tool[++tools] = line; next }
		/^  ci  +/ { check = $0; sub(/^  ci  +/, "", check) }
		/^no whole workflow: the line of [a-z0-9-]+ holds the digest of a table, and check asks for such a step first and alone$/ { said = 1 }
		END {
			if (!said || check == "" || !tables) exit
			print "name: gragas\non:\n  push:\n  pull_request:\npermissions:\n  contents: read\njobs:"
			job("gragas")
			for (i = 1; i <= tools; i++) print "      - run: " tool[i]
			for (i = 1; i <= tables; i++) { job("table-" i); print "      - run: " table[i] }
			while ((getline line < extra) > 0) { job("wired-" ++wired); print "      - run: " line }
		}' "$1"
}

# machine <home>: what the gragas under test asks of a machine, written once: the network block on, which
# eslint and tsc are read behind, and each tool's program outside the project, since none is started below it.
machine() {
	local dir=$1/.config/gragas tools
	[ ! -f "$dir/settings.json" ] || return 0
	mkdir -p "$dir"
	tools=$(jq -n --arg bin "$work/bin" --arg npm "$work/bin/npm/bin" --arg lint "${lint_version:?}" '{version: 1, tools: {
		"actionlint@1.7.12": "\($bin)/actionlint",
		"conftest@0.71.1": "\($bin)/conftest",
		"zizmor@1.32.0": "\($bin)/zizmor",
		"ast-grep@0.51.0": "\($bin)/ast-grep",
		"eslint@10.16.0": "\($npm)/eslint",
		"golangci-lint@\($lint)": "\($bin)/golangci-lint",
		"markdownlint-cli2@0.24.0": "\($npm)/markdownlint-cli2",
		"tsc@6.0.3": "\($npm)/tsc",
		"jscpd@5.4.4": "\($npm)/jscpd",
		"knip@6.56.0": "\($npm)/knip",
		"syncpack@15.5.0": "\($npm)/syncpack"}}') || return 1
	[ -z "${more_tools:-}" ] || tools=$(jq --argjson more "$more_tools" '.tools += $more' <<<"$tools") || return 1
	printf '%s\n' "$tools" >"$dir/tools.json"
	printf '{"version": 1, "sandbox": "netblock"}\n' >"$dir/settings.json"
}

# kept_answers <home>: how many answers of plugins the checks in that home have kept for the next one.
kept_answers() {
	local kept=${1:?the home whose answers are counted}/.cache/gragas/answers n=0
	[ ! -d "$kept" ] || n=$(find "$kept" -type f | wc -l)
	echo "$((n))"
}

# forget_answers <home>: takes those answers out, so that the next check asks every plugin again, and prints how many
# there were. A build with other linker flags is no other build to gragas under -trimpath, so it would answer from
# what the first one kept.
forget_answers() {
	kept_answers "$1"
	rm -rf "${1:?the home whose answers go}/.cache/gragas/answers"
}

# forget_kept <home>: takes out every other folder a check there keeps for the next one (gragas's cache lists the
# explain index, the tools' config, the tools' own caches, the speed copies and proof folders beside the answers) and
# prints their names. The fetched releases stay, as a new machine has them after gragas fetch.
forget_kept() {
	local folder names=""
	for folder in "${1:?the home whose kept files go}"/.cache/gragas/*/; do
		folder=${folder%/}
		case ${folder##*/} in releases | answers | '*') continue ;; esac
		[ -d "$folder" ] || continue
		names="$names ${folder##*/}"
		# a module cache a tool keeps there is read-only.
		chmod -R u+w "$folder"
		rm -rf "$folder"
	done
	echo "${names# }"
}

# gg <folder> <gragas arguments>: the gragas under test, in that folder, with the branch base as the base ref.
# gg_base, where set, stands for that assignment: empty gives no base ref. names_file, where set, is the list of
# names it is given.
gg() {
	local folder=$1
	shift
	machine "$work/home-$(basename "$folder")"
	# shellcheck disable=SC2086 # one assignment of a plain ref name, or nothing.
	in_project "$folder" "$work/home-$(basename "$folder")" env ${gg_base-GRAGAS_BASE_REF=base} \
		${names_file:+"GRAGAS_NAMES_FILE=$names_file"} "$gragas" "$@" </dev/null
}

# named_base <file of init's screen>: the ref in the one line the screen prints for the shell that runs check.
# Fails, printing what it read, where there is no such line, more than one, or anything else on the line.
named_base() {
	local line
	line=$(grep -F 'export GRAGAS_BASE_REF' "$1" | sed -E 's/^[[:space:]]+//') || line=""
	[ -n "$line" ] || { echo "init printed no line that sets GRAGAS_BASE_REF" >&2; return 1; }
	if [[ ! $line =~ ^export\ GRAGAS_BASE_REF=([A-Za-z0-9][A-Za-z0-9._/-]*)$ ]]; then
		printf 'not the one line ruled: %s\n' "$line" >&2
		return 1
	fi
	printf '%s\n' "${BASH_REMATCH[1]}"
}

# base_ref_rows: a Go and a TypeScript project with no CI file, on the branch main alone. init prints the line that
# names the base ref; check ends 0 with that line run, and 4 with it left out, its row naming the step. No pinned
# gragas prints the line yet, so the rows say "not run" until BASE_REF_ROWS is on: the walk of the landing that
# carries the line turns it on, and the switch goes when the pin has that gragas. Ends 1 where a row is red.
base_ref_rows() {
	local part code=0
	for part in go ts; do
		if [ "${BASE_REF_ROWS:-}" = on ]; then
			base_ref_row "$part" || code=1
		else
			echo "base ref, $part, no CI file: not run"
		fi
	done
	return "$code"
}

# base_ref_row <go|ts>: the rows of one such project. No ref but the printed one reaches gragas. The line is left
# out in the Go project alone: package.json is one of the files check looks in, so a TypeScript project ends 0
# without a base ref too.
base_ref_row() (
	unset GRAGAS_BASE_REF
	gg_base=""
	folder=$work/base-ref-$1
	set_up "$folder" "$1" all
	cp "$work/init.screen" "$folder.screen"
	rm "$folder/.github/workflows/ci.yml"
	committed "$folder" no-ci
	git -C "$folder" branch -q -D base
	ref=$(named_base "$folder.screen") || { echo "base ref, $1: init printed no one line to run"; exit 1; }
	red_rows=0

	gg_base="GRAGAS_BASE_REF=$ref"
	judged "$folder"
	# with no workflow, actionlint and zizmor have nothing to judge, and their rows are let through: no other is.
	red="check printed nothing"
	if grep -q . "$work/check.json"; then
		jq '.not_checked |= map(select(((.tool == "actionlint" or .tool == "zizmor")
			and (.msg | contains("it has nothing to judge here"))) | not))' "$work/check.json" >"$work/check.rows.json" &&
			red=$(unchecked "$work/check.rows.json" "" "$folder") || red="check printed no JSON"
	fi
	echo "base ref, $1, the printed line run: ended $code${red:+, not judged: $red}"
	[ "$code" = 0 ] && [ -z "$red" ] || red_rows=1
	[ "$1" = go ] || exit "$red_rows"

	gg_base=""
	judged "$folder"
	# the row that ends the run, of the placed config no file names.
	named=yes
	[ "$(ended_by golangci-lint placed "export GRAGAS_BASE_REF=$ref")" != - ] || named=no
	echo "base ref, $1, the line left out: ended $code, golangci-lint's row names the step: $named"
	[ "$code" = 4 ] && [ "$named" = yes ] || red_rows=1
	exit "$red_rows"
)

# add_plugins <folder> <name>...: the project's lock approved, every plugin held to the digest of the files a release
# ships of it, and each named plugin given the tool it runs. One approval covers every plugin, so a later call finds
# them approved: that is taken as done only where every plugin the plan shows is approved and each named one is shown
# approved at its digest. The digest of the approval comes from the plan's last line unread. That is for this try
# alone: a throwaway hosted runner, a state folder of the run's own, no secret in the job.
add_plugins() {
	local folder=$1 name ref digest install shown joined one doc shipped
	shift
	# A release ships two files of each plugin, so a project's digests are over those, not the lock's.
	shipped=$(shipped_pins "$root" "$pins") || return 1
	# A name the lock does not pin would leave nothing to search for, which any text holds.
	for name in "$@"; do
		read -r ref digest <<<"$(grep "^$name@" <<<"$shipped")"
		[ -n "$ref" ] && [ -n "$digest" ] || { echo "::error::$name: the lock pins no such plugin"; return 1; }
	done
	gg "$folder" fetch --apply
	shown=$(gg "$folder" plugin approve --from-lock 2>&1) || { echo "$shown"; return 1; }
	echo "$shown"
	# gragas breaks its screen at a width, piped too, so the words are joined before they are searched.
	joined=$(tr -s '[:space:]' ' ' <<<"$shown")
	one=$(grep -o -e 'gragas plugin approve --from-lock --digest sha256:[0-9a-f]\{64\} --apply' <<<"$joined" | tail -n 1 |
		grep -o -e 'sha256:[0-9a-f]\{64\}') || one=""
	# Every plugin that the one approval covers is held to the lock, read as fields, before it is recorded.
	doc=$(gg "$folder" plugin approve --from-lock --json) || { echo "$doc"; return 1; }
	shown_pinned "$doc" "$shipped" || return 1
	if [ -n "$one" ]; then
		shown=$(gg "$folder" plugin approve --from-lock --digest "$one" --apply 2>&1) || { echo "$shown"; return 1; }
		echo "$shown"
		joined=$(tr -s '[:space:]' ' ' <<<"$shown")
	else
		already_approved "$doc" "$shipped" "$@" ||
			{ echo "::error::add_plugins $(basename "$folder"): the plan printed no line with a digest"; return 1; }
	fi
	for name in "$@"; do
		read -r ref digest <<<"$(grep "^$name@" <<<"$shipped")"
		echo "--- $ref"
		[ -z "$one" ] || grep -q -F "$ref approved as $digest" <<<"$joined" ||
			{ echo "::error::$name: $ref was not approved as $digest, the sum of the files a release ships"; return 1; }
		install=$(jq -r '.wiring.install // [] | @tsv' "$work/bundles/$name/plugins/$name/${ref#*@}/plugin.json")
		[ -n "$install" ] || continue
		local words
		IFS=$'\t' read -r -a words <<<"$install"
		case ${words[0]} in
		npm) npm_tools "${words[@]:2}" ;;
		go) case $name in golangci-lint | conftest) ;; *) "${words[@]}" ;; esac ;;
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

# approve_release <folder> <init's words>...: init writes nothing until the release's plugins are approved on this
# machine, so its plan is read first and the line it prints is run; the digest is taken unread, as in add_plugins.
# A plan with no such line names no plugin left to approve.
approve_release() {
	local folder=$1 shown line one words
	shift
	shown=$(gg "$folder" init "$@" 2>&1) || true
	echo "$shown"
	line=$(tr -s '[:space:]' ' ' <<<"$shown" |
		grep -o -e 'gragas plugin approve --from [^ ]* --version [^ ]* --content-hash t2:[0-9a-f]\{64\}' | tail -n 1) || return 0
	read -r -a words <<<"$line"
	shown=$(gg "$folder" "${words[@]:1}" 2>&1) || { echo "$shown"; return 1; }
	echo "$shown"
	one=$(tr -s '[:space:]' ' ' <<<"$shown" | grep -o -e '--digest sha256:[0-9a-f]\{64\} --apply' | tail -n 1 |
		grep -o -e 'sha256:[0-9a-f]\{64\}') || { echo "::error::approve_release: no line with a digest"; return 1; }
	gg "$folder" "${words[@]:1}" --digest "$one" --apply
}

# set_up <folder> <ts|go|react|gates> <all|eslint>: an empty project, fetched and pinned, its plugins approved, its
# tools configured as their pages and plugins say, committed, with the good state marked as base. react is a
# TypeScript project that follows the parts ts and react, of the kind web-app, since most of React's lint rules
# hold for that kind alone. gates is a Go project that follows the parts go, gates and supply. All but react are of
# the kind cli.
# It is set up as the samples are, by their functions: where the caller ran more_programs, a Go project too installs
# the release's package; the installed manifests are made and, in a TypeScript project, their places named; gates has
# the Go sample's hooks and licence exceptions, its levels lowered and its licence lists; and with all, wire adds what
# check says is missing. A caller that gave eslint calls wire itself, once it has added its other plugins.
set_up() {
	local folder=$1 part=$2 which=$3 parts=$2 kinds=cli
	if [ "$part" = react ]; then part=ts parts=ts,react kinds=web-app; fi
	if [ "$part" = gates ]; then part=go parts=go,gates,supply; fi
	# A caller may say which parts the project follows.
	parts=${set_up_parts:-$parts}
	mkdir -p "$folder/src"
	git -C "$folder" init -q -b main
	printf 'node_modules/\n.gragas/made/\nall.json\nprod.json\n' >"$folder/.gitignore"
	[ "$2" != gates ] || cp -r .github/ci/samples/go-cli/hooks .github/ci/samples/go-cli/licence-exceptions.json "$folder"
	if [ "$part" = ts ]; then
		echo '{"name":"try","private":true,"type":"module"}' >"$folder/package.json"
		echo 'export const answer = 42;' >"$folder/src/answer.ts"
	else
		printf 'module example.invalid/try\n\ngo 1.27\n' >"$folder/go.mod"
		printf 'package main\n\nfunc main() {}\n' >"$folder/main.go"
	fi
	committed "$folder" empty
	local follows
	read -r -a follows <<<"$(follow_words "$parts" "$kinds")"
	local words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
		${hash:+--content-hash} ${hash:+"$hash"} "${follows[@]}" --publisher birdtable)
	if [ "$part" = ts ]; then
		release_package "$folder"
		words+=(--installed gragas-rules)
	elif [ -n "${more_tools:-}" ]; then
		# The rulebook's own checker is read from the package, by its CI step.
		release_package "$folder"
	fi
	approve_release "$folder" "${words[@]}"
	# the screen is kept: one try takes its workflow from it.
	gg "$folder" init "${words[@]}" --apply | tee "$work/init.screen" ||
		{ release_differs "$folder" "$from" "v$version"; return 1; }
	gg "$folder" fetch --apply
	if [ "$part" = ts ]; then eslint_package "$folder"; fi
	if [ "$2" = react ]; then react_package "$folder"; fi
	[ "$which" != all ] || which=$locked
	# shellcheck disable=SC2086
	add_plugins "$folder" $which
	# check waits for the installed manifests' place to be named. react's places are the sample's without the
	# layers, whose folders this project has not.
	case $2 in
	ts) name_places "$folder" "$(sample_places react | jq -c '{manifests, "installed-manifests"}')" ;;
	react) name_places "$folder" "$(sample_places react | jq -c 'del(.layers)')" ;;
	gates) let_down "$folder" "$part" ;;
	esac
	configure "$folder" "$part"
	# React's JSX is compiled by the automatic runtime, as a new React project's own tsconfig says.
	if [ "$2" = react ]; then
		echo '{"extends":"./.gragas/presets/tsc/tsconfig.json","compilerOptions":{"jsx":"react-jsx"},"include":["src"]}' >"$folder/tsconfig.json"
	fi
	[ ! -d "$folder/node_modules" ] || made_manifests "$folder"
	[ "$2" != gates ] || licence_lists "$folder"
	[ "$part" != go ] || exempt_tiers "$folder"
	committed "$folder" good
	git -C "$folder" branch -f base
	if [ "$3" = all ] && [ -n "${more_tools:-}" ]; then wire "$folder"; fi
}

# exempt_tiers <folder>: a new Go project has no Taskfile, so it takes the exception the finding's own words
# offer, as a person would: the rule, why, an owner and an end day.
exempt_tiers() {
	local row
	mkdir -p "$1/gate"
	row=$(jq -n '{id: "gates-command-1", rule: "gates.command.1", path: ".",
		reason: "a new project with no tiers yet; retired when go.mod gets its Taskfile",
		exit: "go.mod", owner: "try", expires: "2027-06-30"}') || return 1
	jq '{exemptions: [.]}' <<<"$row" >"$1/gate/exemptions.json"
}

# release_package <folder>: the ESLint page's own npm command for the release, by the commit of the built tag, from
# the repository that holds it. A project with ESLint rules has it before init, which is then told --installed gragas-rules.
release_package() {
	local line words
	line=$(bash .github/ci/eslint-page.sh release npm)
	[[ $line == *" gragas-rules@git+https://"* ]] || { echo "::error file=docs/tools/eslint.md::no npm command for the release"; return 1; }
	line=${line%git+https://*}git+file://$from#$(git -C "$from" rev-parse "v$version^{commit}")
	read -r -a words <<<"$line"
	(cd "$1" && "${words[@]}" --ignore-scripts --no-audit --no-fund)
}

# eslint_package <folder>: the ESLint page's own npm command.
eslint_package() {
	local line words
	line=$(bash .github/ci/eslint-page.sh command npm)
	read -r -a words <<<"$line"
	[ "${words[0]}" = npm ] || { echo "::error file=docs/tools/eslint.md::no npm command"; return 1; }
	(cd "$1" && "${words[@]}" --ignore-scripts --no-audit --no-fund)
}

# react_package <folder>: React and its types, which a React project has before any gragas line.
react_package() {
	(cd "$1" && npm install --save-exact --legacy-peer-deps --ignore-scripts --no-audit --no-fund \
		react@19.3.1 @types/react@19.3.4)
}

# configure <folder> <ts|go>: the project's own tool configs and its CI, from the pages and the plugins.
configure() {
	local folder=$1 part=$2 name ref line
	mkdir -p "$folder/.github/workflows"
	{
		printf 'on:\n  pull_request:\npermissions:\n  contents: read\njobs:\n  gate:\n    runs-on: ubuntu-latest\n    steps:\n      - run: %s\n' "$(check_line)"
		for name in $locked; do
			read -r ref _ <<<"$(grep "^$name@" <<<"$pins")"
			line=$(jq -r '.wiring.run_line // ""' "$work/bundles/$name/plugins/$name/${ref#*@}/plugin.json")
			case $part:$name in
			*:actionlint | *:zizmor | ts:eslint | ts:tsc | ts:jscpd | ts:knip | ts:syncpack | go:golangci-lint) [ -z "$line" ] || printf '      - run: %s\n' "$line" ;;
			esac
		done
		printf '      - run: node_modules/.bin/ast-grep scan --no-ignore hidden\n'
	} >"$folder/.github/workflows/ci.yml"
	# ast-grep holds rules of both parts, so each project names the preset's folder and runs the scan.
	printf 'ruleDirs:\n  - .gragas/presets/ast-grep\n' >"$folder/sgconfig.yml"
	[ "$part" = ts ] || return 0
	awk '/^```js$/ { block = 1; text = ""; next }
		/^```$/ { if (block && text ~ /import rulebook from/) { printf "%s", text; exit } block = 0; next }
		block { text = text $0 "\n" }' docs/tools/eslint.md >"$folder/eslint.config.js"
	echo '{"extends":"./.gragas/presets/tsc/tsconfig.json","include":["src"]}' >"$folder/tsconfig.json"
}

# unchecked <answer> <tool> [<folder>]: the words of each tool not checked that count. The rows let through are
# those where check says that a tool is of other parts than the project's: the row of <tool>, "" for none, and,
# where the folder is a Go project, the rows of the tools of TypeScript alone.
unchecked() {
	local other=$2
	[ -z "${3:-}" ] || [ ! -f "$3/go.mod" ] || other="$other $ts_only"
	jq -r --arg locked "$locked" --arg other "$other" '($locked | split(" ")) as $held | ($other | split(" ")) as $away
		| [.not_checked[]
		| select((.tool // "") as $t | ($held | index($t)) or (.msg | test("was not held to the lock|no installed build")))
		| select((.left.other_parts == true and ((.tool // "") as $t | $away | index($t) != null)) | not)
		| .msg] | join("; ")' "$1"
}

# judged <folder> [<tool of other parts>]: check, its whole answer printed. Sets code, and red: the words that make a judged run count for
# nothing, "" for none. A locked plugin that was not checked is one, and so is an empty answer; another tool is
# only printed. Sets took too,
# the milliseconds of that check. run_point, where set, is the run point the check is run at; ci, where set, is
# the word --ci.
judged() {
	local began
	code=0
	began=$(date +%s%N)
	gg "$1" check ${ci:+"$ci"} ${run_point:+--run-point "$run_point"} --json >"$work/check.json" 2>"$work/check.err" || code=$?
	took=$((($(date +%s%N) - began) / 1000000))
	cat "$work/check.json" "$work/check.err"
	red=$(unchecked "$work/check.json" "${2:-}" "$1" 2>/dev/null) || red="check printed no JSON"
	grep -q . "$work/check.json" || red="check printed nothing"
	echo "tools not checked: $(jq -r '[.not_checked[].tool // empty] | unique | join(" ")' "$work/check.json" 2>/dev/null)"
}

# ended_by <tool> <cause> <words>: the words, where the last answer has a row of that tool and cause that ends the
# run not ready and says them, and - where it has none.
ended_by() {
	local said
	said=$(jq -r --arg tool "$1" --arg cause "$2" --arg words "$3" 'first(.not_checked[]
		| select(.tool == $tool and .cause == $cause and (.bindings // 0) > 0 and (.msg | contains($words))) | $words) // "-"' \
		"$work/check.json" 2>/dev/null) || said=-
	echo "${said:--}"
}

# left: every finding that fails and every tool not ready in the last answer, one a line.
left() {
	jq -r '(.findings[] | select(.fails == true) | "left: finding \(.kind) \(.msg)"),
		(.not_checked[] | select(.cause == "tool" or .cause == "installed-build") | "left: not ready \(.msg)")' "$work/check.json" 2>/dev/null || true
}

# good <step> <folder> [<tool of other parts>] [<note for the row>]: the good state, judged.
good() {
	local code red key=-
	judged "$2" "${3:-}"
	left
	if [ -n "$red" ]; then
		got "$1" "$code, not judged" "$key" "${4:+$4; }$red"
	else
		got "$1" "$code" "$key" "${4:-}"
	fi
}

# bad <step> <folder> <rule or finding's kind> <file> <text> [<tool of other parts>]: the one file added to the good state, judged, and
# taken out again. A finding that cites no rule answers by its kind.
bad() {
	local code red key
	mkdir -p "$(dirname "$2/$4")"
	printf '%s\n' "$5" >"$2/$4"
	committed "$2" "$1"
	judged "$2" "${6:-}"
	jq -c '.findings[]?' "$work/check.json" 2>/dev/null || true
	left
	key=$(jq -r --arg k "$3" 'first(.findings[] | select(.fails == true and (.rule == $k or .kind == $k)) | $k) // "-"' "$work/check.json" 2>/dev/null) || key=-
	if [ -n "$red" ]; then code="$code, not judged"; fi
	got "$1" "$code" "$key" "$red"
	git -C "$2" reset -q --hard base
}

# linted <step> <folder> <home> <file> <text> <word> <command>...: check runs no linter, so the tool itself judges
# the one bad file; the key is <word> where the tool's answer holds it.
linted() {
	local step=$1 folder=$2 home=$3 file=$4 text=$5 word=$6 code=0 key=-
	shift 6
	mkdir -p "$(dirname "$folder/$file")"
	printf '%s\n' "$text" >"$folder/$file"
	in_project "$folder" "$home" "$@" >"$work/lint.out" 2>&1 || code=$?
	cat "$work/lint.out"
	! grep -q -F -- "$word" "$work/lint.out" || key=$word
	got "$step" "$code" "$key"
	rm "$folder/$file"
}
