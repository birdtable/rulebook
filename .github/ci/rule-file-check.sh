#!/usr/bin/env bash
# Shows that gragas check works over the rulebook's real presets/ast-grep/rules.yml in a user's project.
#
#   rule-file-check.sh self-test   the counting and the pin rule, over made-up input: needs jq, runs no gragas
#   rule-file-check.sh run         on a hosted runner alone, since it approves a plugin
#
# run reads from the environment: GRAGAS_VERSION and GRAGAS_SHA256 (the linux_amd64 archive),
# AST_GREP_PLUGIN (a version the rulebook's plugins/ holds), BOOK (a checkout of the rulebook at the commit
# under test) and KINDS (program kinds, space separated).
#
# For each kind it makes two projects, runs check over each twice and then once more over a changed byte of the
# placed rules.yml, which has to be found. Every answer of the two is judged by rule-file-check/judge.jq:
#   release  no rules of its own: no plugin read runs, and the placed rules.yml is held by its bytes.
#   own      .gragas/presets/ast-grep/project.json: the merge is done, and the merged rule file is over the
#            64 KiB that one request may hold, so check does not read it entry by entry. That one row is the result
#            "known limit", never counted as held, and it has to come. A limit by time is red.
# Then, for the first kind alone, one project with its own rule in a folder of its own, named beside the placed
# one under ruleDirs. The run prints three answers, each "OWN FOLDER, ...: yes" or "no": does check pass with
# nothing "not checked", does ast-grep run both, is a changed byte of the placed file still found; then
# "OWN FOLDER: yes" where all three are. They are no part of the proof and red nothing.
# A call's time is not in check's output. Each read of a config is a journal run whose id holds its start in
# ns, so the gap to the next one (for the last, to check's end) is never shorter than the call. GOMAXPROCS=1
# keeps reads from overlapping. The plugin's merge is no read and is not timed here.
set -Eeuo pipefail
# a command that ends the run says where: a red with no message cannot be read
trap 'echo "::error::line $LINENO: $BASH_COMMAND ended $?" >&2' ERR

here=$(cd "$(dirname "$0")" && pwd)
data=$here/rule-file-check

fail() {
	echo "::error::$1" >&2
	exit 1
}

# judge <dir> <project> <release> <found> <end_ns> <plugin version>: prints the lines of dir's answer and its result, green,
# known limit or red, and fails where it is red.
judge() {
	local dir=$1 said
	said=$(jq -n --slurpfile answer "$dir/answer.json" --slurpfile runs "$dir/runs.json" \
		--rawfile bound "$dir/bound.txt" --rawfile placed "$dir/placed.txt" --rawfile nul "$dir/nul.txt" \
		--arg wasm "plugins/ast-grep/$6/plugin.wasm" \
		--arg project "$2" --arg release "$3" --arg found "$4" --argjson end "$5" -f "$data/judge.jq")
	jq -r '.lines[], (.red[] | "::error::" + .),
		"result: " + (if .red != [] then "red" elif .known then "known limit" else "green" end)' <<<"$said"
	jq -e '.red == []' <<<"$said" >/dev/null
}

self_test() {
	local n=0 name project want words got out end
	while IFS='|' read -r name project want words; do
		[[ -n $name && $name != \#* ]] || continue
		n=$((n + 1))
		got=green
		end=20000000000
		[ ! -f "$data/cases/$name/end" ] || end=$(<"$data/cases/$name/end")
		out=$(judge "$data/cases/$name" "$project" 0.0.0 "ast-grep 0.0.0" "$end" 0.0.0) || got=red
		grep -q -x 'result: known limit' <<<"$out" && got=limit
		[ "$got" = "$want" ] || fail "self-test $name: $got, wanted $want: $out"
		grep -q -F -- "$words" <<<"$out" || fail "self-test $name: it does not say '$words': $out"
	done <"$data/cases/list"
	[ "$n" -gt 0 ] || fail "self-test ran no case"
	echo "self-test: $n cases, each as wanted"
	approvals_test
	ids_test
	nul_test
}

# nul_files: the tracked files of the repository in the working folder that hold a NUL byte. check's names row
# counts such files and names none.
nul_files() {
	local f
	git ls-files -z | while IFS= read -r -d '' f; do
		[ "$(tr -dc '\0' <"$f" | wc -c)" -eq 0 ] || echo "$f"
	done
}

# nul_test: nul_files over a made-up repository.
nul_test() {
	local dir got
	dir=$(mktemp -d)
	git -C "$dir" init -q
	printf 'a\0b\n' >"$dir/made nul"
	echo plain >"$dir/plain"
	git -C "$dir" add -A
	got=$(cd "$dir" && nul_files)
	[ "$got" = 'made nul' ] || fail "self-test nul: not the one file that holds a NUL byte: $got"
	echo "self-test: the tracked files with a NUL byte are found"
}

# ids <rules.yml>: the id of each rule, one on a line. A release's file is YAML; a merged one holds each
# rule as JSON.
ids() {
	if grep -q '^{' "$1"; then
		grep -v -e '^#' -e '^---$' "$1" | jq -r .id
	else
		grep -E '^id:' "$1" | awk '{print $2}' | tr -d "\"'"
	fi
}

# ids_test: ids over a made-up file of each form.
ids_test() {
	local dir got
	dir=$(mktemp -d)
	printf '%s\n' '# made up' '---' 'id: made-a' 'language: go' '---' 'id: "made-b"' >"$dir/release.yml"
	printf '%s\n' '# made up' '---' '{"id":"made-a","language":"go"}' '---' '{"language":"go","id":"made-b"}' >"$dir/merged.yml"
	for got in release merged; do
		[ "$(ids "$dir/$got.yml")" = $'made-a\nmade-b' ] || fail "self-test ids: not the two ids of the $got file"
	done
	echo "self-test: the ids of a release's rule file and of a merged one are read"
}

# approvals <book>: prints "name@version digest" for each plugin of the book's lock, and prints none unless the
# book's tools.yaml pins every one of them once, at that digest: the lock does not vouch for itself. This is
# the rule of prepare.sh, held here while the check is a trial.
approvals() {
	local lock=$1/plugins/lock.json pins=$1/tools.yaml entries name version digest n k
	local re_name='^[a-z0-9]+(-[a-z0-9]+)*$'
	local re_version='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
	local re_digest='^sha256:[0-9a-f]{64}$'
	local refs=() digests=()
	entries=$(jq -er 'select(.contract == 3) | .plugins | select(type == "array" and length > 0)
		| .[] | [.name, .version, .digest] | if all(type == "string" and test("^[^ \n]+$")) then join(" ") else error("an entry") end' "$lock") ||
		fail "$lock is not a plugin lock this script reads, so no plugin is approved"
	while read -r name version digest; do
		[[ $name =~ $re_name && $version =~ $re_version && $digest =~ $re_digest ]] ||
			fail "an entry of $lock has a name, version or digest of another form, so no plugin is approved"
		refs+=("$name@$version") digests+=("$digest")
	done <<<"$entries"
	for k in "${!refs[@]}"; do
		n=$(grep -c -E -- "^  ${refs[$k]//./\\.}:" "$pins") || true
		[ "$n" = 1 ] || fail "${refs[$k]} has $n pins in tools.yaml, not one, so no plugin is approved"
		grep -q -E -- "^  ${refs[$k]//./\\.}: \{tag: [^,]+, object: [0-9a-f]{40}, commit: [0-9a-f]{40}, digest: \"${digests[$k]}\"\}$" "$pins" ||
			fail "${refs[$k]} at ${digests[$k]} is not the digest tools.yaml pins, so no plugin is approved"
	done
	for k in "${!refs[@]}"; do
		echo "${refs[$k]} ${digests[$k]}"
	done
}

# approvals_test: approvals over made-up books. A refused book has to print no plugin at all.
approvals_test() {
	local root dir name want words lock pins out got n=0
	local one two zero pin other
	one=sha256:$(printf '1%.0s' {1..64})
	two=sha256:$(printf '2%.0s' {1..64})
	zero=$(printf '0%.0s' {1..40})
	pin="  made-a@1.0.0: {tag: made-a/v1.0.0, object: $zero, commit: $zero, digest: \"$one\"}"
	other="  made-b@1.0.0: {tag: made-b/v1.0.0, object: $zero, commit: $zero, digest: \"$two\"}"
	lock=$(jq -cn --arg a "$one" --arg b "$two" '{contract: 3, plugins: [
		{name: "made-a", version: "1.0.0", digest: $a}, {name: "made-b", version: "1.0.0", digest: $b}]}')
	root=$(mktemp -d)
	# book <name> <want> <words> <lock> <pin line>...
	book() {
		name=$1 want=$2 words=$3
		dir=$root/$name
		mkdir -p "$dir/plugins"
		printf '%s\n' "$4" >"$dir/plugins/lock.json"
		shift 4
		printf '%s\n' 'plugins:' "$@" >"$dir/tools.yaml"
		got=green
		out=$(approvals "$dir" 2>"$dir/said") || got=red
		[ "$got" = "$want" ] || fail "self-test $name: $got, wanted $want"
		if [ "$want" = red ]; then
			[ -z "$out" ] || fail "self-test $name: it is refused and still prints a plugin"
			out=$(cat "$dir/said")
		fi
		grep -q -F -- "$words" <<<"$out" || fail "self-test $name: it does not say '$words': $out"
		n=$((n + 1))
	}
	book held green "made-b@1.0.0 $two" "$lock" "$pin" "$other"
	book unpinned red "made-b@1.0.0 has 0 pins" "$lock" "$pin"
	book twice red "made-b@1.0.0 has 2 pins" "$lock" "$pin" "$other" "$other"
	book other-digest red "not the digest tools.yaml pins" "$lock" "$pin" "${other//$two/$one}"
	book other-lock red "not a plugin lock" '{"contract": 2, "plugins": []}' "$pin"
	echo "self-test: $n books, each approved or refused as wanted"
}

# speed prints the ms of one fixed loop, so runs on unequal runners can be read beside each other.
speed() {
	local from i
	from=$(date +%s%N)
	for ((i = 0; i < 1000000; i++)); do :; done
	echo $((($(date +%s%N) - from) / 1000000))
}

runs_of() {
	gragas journal list --json | jq -c '.runs'
}

# one_check <out.json>: one check of the project in the working folder, from a cache that holds the fetched
# releases and nothing else: check never fetches, and reads a pinned release from there. It sets began and
# ended. Findings end check with a code of their own, so the document is what is judged, not the code.
one_check() {
	local code=0 cache
	cache=$(mktemp -d "$work/cache.XXXXXX")
	mkdir "$cache/gragas"
	cp -R "${XDG_CACHE_HOME:-$HOME/.cache}/gragas/releases" "$cache/gragas/"
	began=$(date +%s%N)
	GOMAXPROCS=1 XDG_CACHE_HOME=$cache gragas check --json >"$1" || code=$?
	ended=$(date +%s%N)
	jq -e '.command == "check"' "$1" >/dev/null || fail "check ended $code with no document"
}

# parts_of <kind>: every part that binds ast-grep and is no program part, and the kind's own program parts.
parts_of() {
	local of
	case $1 in
	cli) of='cli' ;;
	daemon) of='cli daemon' ;;
	service) of='service' ;;
	web-app) of='web' ;;
	*) fail "no program parts are known for the kind $1" ;;
	esac
	echo "arch code tests gates supply go ts react store postgres dynamodb aws lambda sst $of"
}

# make_project <dir> <kind> <parts, comma separated>
make_project() {
	local rules=.gragas/presets/ast-grep
	mkdir -p "$1/src"
	cd "$1"
	git init -q
	echo 'export const made = 1;' >src/made.ts
	printf 'package main\n\nfunc main() {}\n' >src/made.go
	# gragas runs no program from inside a project for a plugin's read or merge: the settings name ast-grep for
	# this project, by its root with no link in it
	printf "version: 1\nprograms:\n  git: %s\ntool-paths:\n  '%s':\n    ast-grep@%s: '%s'\n" \
		"$(command -v git)" "$(pwd -P)" "${found#ast-grep }" "$astgrep" >"$HOME/.config/gragas/settings.yaml"
	gragas plugin add "$BOOK/plugins/ast-grep/$AST_GREP_PLUGIN" --apply
	gragas init --kind project --from "$work/releases" --content-hash "$hash" --rulebook "$book_name" \
		--kinds "$2" --parts "$3" --tools ast-grep --apply
	[ -f "$rules/rules.yml" ] || fail "the release placed no $rules/rules.yml"
	cmp "$rules/rules.yml" "$work/releases/$book_version/presets/ast-grep/rules.yml" ||
		fail "the placed rules.yml is not the release's"
}

run() {
	[ "${GITHUB_ACTIONS:-}" = true ] || fail "run approves a plugin, so it runs on a hosted runner alone"
	: "${GRAGAS_VERSION:?}" "${GRAGAS_SHA256:?}" "${AST_GREP_PLUGIN:?}" "${BOOK:?}" "${KINDS:?}" "${RUNNER_TEMP:?}"
	work=$(mktemp -d "$RUNNER_TEMP/rule-file-check.XXXXXX")
	self_test

	local name="gragas_${GRAGAS_VERSION}_linux_amd64"
	curl -fsSL --retry 3 -o "$work/gragas.tar.gz" \
		"https://github.com/birdtable/gragas/releases/download/v$GRAGAS_VERSION/$name.tar.gz"
	echo "$GRAGAS_SHA256  $work/gragas.tar.gz" | sha256sum -c - || fail "the gragas archive is not the one named"
	mkdir "$work/bin"
	tar -xzf "$work/gragas.tar.gz" -C "$work/bin" --strip-components=1 "$name/gragas"
	PATH=$work/bin:$PATH
	export XDG_STATE_HOME=$work/state
	umask 022
	mkdir -p "$HOME/.config/gragas"
	printf 'version: 1\nprograms:\n  git: %s\n' "$(command -v git)" >"$HOME/.config/gragas/settings.yaml"

	mkdir "$work/tools"
	cp "$here/prove-tools/package.json" "$here/prove-tools/package-lock.json" "$work/tools/"
	npm ci --prefix "$work/tools" --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
	astgrep=$work/tools/node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep
	local found
	found=$("$astgrep" --version)
	echo "$found"

	local digest
	digest=$(jq -er --arg v "$AST_GREP_PLUGIN" '.plugins[] | select(.name == "ast-grep" and .version == $v) | .digest' \
		"$BOOK/plugins/lock.json") || fail "the rulebook's lock holds no ast-grep $AST_GREP_PLUGIN"
	book_name=$(jq -r .name "$BOOK/rulebook/rulebook.jsonl")
	book_version=$(jq -r .version "$BOOK/rulebook/rulebook.jsonl")

	# the release, as the rulebook's next one would be cut; its plugins are approved only where tools.yaml pins
	# the lock's digests
	local approved
	approved=$(approvals "$BOOK") || fail "no plugin was approved"
	cd "$BOOK"
	while read -r ref sum; do
		gragas plugin approve "$ref" --digest "$sum" --apply
	done <<<"$approved"
	# release writes into a folder that is there already, and makes none
	mkdir "$work/releases"
	gragas release --releases "$work/releases" --apply | tee "$work/release.txt"
	# the first hash of release's own words, else of the bundle: no pipe is closed early under pipefail
	hash=$(cat "$work/release.txt" "$work/releases/$book_version/bundle.json" | grep -o -E 't2:[0-9a-f]{64}') ||
		fail "no content hash was found in what release wrote"
	hash=${hash%%$'\n'*}

	local reds=0 kind parts project dir t
	for kind in $KINDS; do
		parts=$(parts_of "$kind")
		jq -n -r --slurpfile bindings "$BOOK/rulebook/bindings.jsonl" --slurpfile rules "$BOOK/rulebook/rules.jsonl" \
			--slurpfile rule_scopes "$BOOK/rulebook/rule_scopes.jsonl" --slurpfile scope_tags "$BOOK/rulebook/scope_tags.jsonl" \
			--slurpfile exemptions "$BOOK/rulebook/exemptions.jsonl" --arg kind "$kind" \
			--argjson parts "$(jq -cn --arg p "$parts" '$p | split(" ")')" -f "$data/bound.jq" | sort -u >"$work/bound-$kind.txt"

		for project in release own; do
			dir=$work/$kind-$project
			make_project "$dir" "$kind" "${parts// /,}"
			if [ "$project" = own ]; then
				jq -n '{rules: [{id: "made-up-own-rule", language: "go", severity: "warning",
					message: "a made-up rule of the project", rule: {pattern: "panic($A)"}}]}' >.gragas/presets/ast-grep/project.json
				gragas preset --apply
			fi
			ids .gragas/presets/ast-grep/rules.yml >"$work/placed.txt"
			cp "$work/bound-$kind.txt" "$work/bound.txt"

			printf 'ruleDirs:\n  - .gragas/presets/ast-grep\n' >sgconfig.yml
			# check reads a repository's tracked files and holds its counts to a base: without both it writes
			# rows for what it could not judge
			git add -A
			git -c user.name=made -c user.email=made@example.invalid commit -q -m made
			git update-ref refs/remotes/origin/main HEAD
			nul_files >"$work/nul.txt"

			for t in 1 2; do
				echo "== $kind, $project rules, run $t; speed loop $(speed) ms"
				runs_of >"$work/before.json"
				one_check "$work/answer.json"
				runs_of | jq -c --slurpfile was "$work/before.json" \
					'($was[0] | map(.run)) as $ids | map(select(.run as $r | $ids | index($r) | not))' >"$work/runs.json"
				echo "check took $(((ended - began) / 1000000)) ms"
				if ! judge "$work" "$project" "$book_version" "$found" "$ended" "$AST_GREP_PLUGIN"; then
					reds=$((reds + 1))
					jq -c . "$work/answer.json"
				fi
			done

			planted || reds=$((reds + 1))
		done
	done
	own_folder "${KINDS%% *}"
	[ "$reds" = 0 ] || fail "$reds judged answer(s) are red"
}

# own_folder <kind>: the project's own rule in a folder of its own, beside the placed one under ruleDirs, with no
# project.json and the placed file untouched. Prints the three answers apart: check's answer passes the judge as
# "beside"; ast-grep reports both the own rule and one of the release over the same line; a changed byte of the
# placed file is found.
own_folder() {
	local kind=$1 dir parts held=yes both=yes byte=yes said=no ran
	dir=$work/$kind-beside
	parts=$(parts_of "$kind")
	make_project "$dir" "$kind" "${parts// /,}"
	mkdir own-rules
	jq -n '{id: "made-up-own-rule", language: "go", severity: "warning",
		message: "a made-up rule of the project", rule: {pattern: "panic($A)"}}' >own-rules/made.yml
	printf 'package main\n\nfunc main() {\n\tpanic("not implemented")\n}\n' >src/made.go
	ids .gragas/presets/ast-grep/rules.yml >"$work/placed.txt"
	cp "$work/bound-$kind.txt" "$work/bound.txt"
	printf 'ruleDirs:\n  - .gragas/presets/ast-grep\n  - own-rules\n' >sgconfig.yml
	git add -A
	git -c user.name=made -c user.email=made@example.invalid commit -q -m made
	git update-ref refs/remotes/origin/main HEAD
	nul_files >"$work/nul.txt"

	echo "== $kind, own rules in a folder of their own; speed loop $(speed) ms"
	runs_of >"$work/before.json"
	one_check "$work/answer.json"
	runs_of | jq -c --slurpfile was "$work/before.json" \
		'($was[0] | map(.run)) as $ids | map(select(.run as $r | $ids | index($r) | not))' >"$work/runs.json"
	echo "check took $(((ended - began) / 1000000)) ms"
	if ! judge "$work" beside "$book_version" "$found" "$ended" "$AST_GREP_PLUGIN"; then
		held=no
		jq -c . "$work/answer.json"
	fi
	# a match of severity error ends scan with a code of its own, and its report is still what is read
	ran=$({ "$astgrep" scan --json=compact src/made.go || true; } | jq -c '[.[].ruleId] | unique') || ran='[]'
	echo "ast-grep reports over src/made.go: $ran"
	jq -e 'index("made-up-own-rule") != null and index("cli-commands-9-not-implemented") != null' \
		<<<"$ran" >/dev/null || both=no
	# last, as it runs a check of its own; its "::error::" is taken off, since this case reds nothing
	planted | sed 's/^::error:://' || byte=no
	[ "$held$both$byte" != yesyesyes ] || said=yes
	echo "OWN FOLDER, check passes with nothing not checked: $held"
	echo "OWN FOLDER, ast-grep runs both folders: $both"
	echo "OWN FOLDER, a changed byte of the placed file is found: $byte"
	echo "OWN FOLDER: $said"
}

# planted: with one line added to the placed file, check has to say it differs.
planted() {
	local rules=.gragas/presets/ast-grep/rules.yml
	cp "$rules" "$work/whole.yml"
	echo '#' >>"$rules"
	one_check "$work/planted.json"
	cp "$work/whole.yml" "$rules"
	if ! jq -e '[.findings[] | ((.entity // "") + " " + (.msg // "")) | select(test("presets/ast-grep/rules\\.yml"))] != []' \
		"$work/planted.json" >/dev/null; then
		echo "::error::a changed byte of the placed file was not found"
		jq -c . "$work/planted.json"
		return 1
	fi
	echo "planted: a changed byte of the placed file is found"
}

case ${1:-} in
self-test) self_test ;;
run) run ;;
*) fail "usage: rule-file-check.sh self-test | run" ;;
esac
