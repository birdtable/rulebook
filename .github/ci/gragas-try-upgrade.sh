#!/usr/bin/env bash
# A project really set up by the public gragas v0.5.0 with rulebook 2.0.0, holding a waiver, a baseline,
# a setting and an own check, moved by a newer gragas build: the lock file taken away, then init at the newer
# version. Each of the project's own things is kept or named; gone without a word is red. Then the good and the
# bad steps in the moved project. What v0.5.0 and v0.4.0 say is written down, not judged.
#
# kept: its file is byte for byte as it was and the new gragas reads it (broken on a copy, the new gragas says so).
# named: the move or the next check says its file or its id.
#
# usage, from the repository's root: bash .github/ci/gragas-try-upgrade.sh <full gragas sha> <v3.0.0|built>
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard gragas-try-upgrade.sh
. .github/ci/gragas-project.sh

work=$(mktemp -d "${RUNNER_TEMP:?}/try-upgrade.XXXXXX")
root=$PWD
: >"$work/steps"
: >"$work/got"
hash2=t2:ab43c897be2a993e6f6b5c010efe012f4e074222775f5f3ee5995b583dc56cdc
public=https://github.com/birdtable/rulebook.git

step old-setup 0 - "v0.5.0: init, fetch, plugins and the four things"
step old-newer any - "v0.5.0 on 2.0.0 with the newer release there"
step move-no-hash any - "init at the newer version with no --content-hash, planned only"
step lock-only any - "init with only the lock file taken away"
step move 0 - "init at the newer version"
step waiver 0 - "the waiver: kept or named"
step baseline 0 - "the baseline: kept or named"
step setting 0 - "the setting: kept or named"
step own-check 0 - "the own check: kept or named"
step moved-good 0 - "moved project, good state"
step moved-ts-bad 1 ts.type-safety.1 "moved project, bad file (eslint)"
step moved-ts-config 1 ts.compiler.1 "moved project, tsconfig turns a must rule off"
step moved-grep-bad 1 ts.gates.1 "moved project, bad file (ast-grep)"
step v040-setup 0 - "v0.4.0: init"
step v040-move 5 not-placed "v0.4.0 project, the same move is refused over a preset file"
step v040-way-on 0 - "v0.4.0: each file the refusal names taken away, its command typed"

# old_gragas <tag> <tag object> <commit> <asset sha256>: the public release's own binary, at $work/<tag>/gragas.
old_gragas() {
	local tag=$1 asset
	asset=gragas_${tag#v}_linux_amd64
	[ "$(git ls-remote https://github.com/birdtable/gragas "refs/tags/$tag" "refs/tags/$tag^{}" | cut -f1 | tr '\n' ' ')" = "$2 $3 " ] ||
		{ echo "::error::$tag is not the tag this try pins"; return 1; }
	mkdir -p "$work/$tag/get" "$work/$tag/out"
	curl -sSfL -o "$work/$tag/get/$asset.tar.gz" "https://github.com/birdtable/gragas/releases/download/$tag/$asset.tar.gz"
	echo "$4  $work/$tag/get/$asset.tar.gz" | sha256sum -c -
	tar -xzf "$work/$tag/get/$asset.tar.gz" -C "$work/$tag/out"
	cp "$work/$tag/out/$asset/gragas" "$work/$tag/gragas"
}

# old_init <folder> <binary>: an empty TypeScript project on rulebook 2.0.0.
old_init() {
	local folder=$1
	mkdir -p "$folder/src"
	git -C "$folder" init -q -b main
	printf 'node_modules/\n' >"$folder/.gitignore"
	echo '{"name":"try","private":true,"type":"module"}' >"$folder/package.json"
	echo 'export const answer: any = 42;' >"$folder/src/index.ts"
	committed "$folder" empty
	GG=$2 gg "$folder" init --kind project --rulebook gragas-rules --from "$public" --version 2.0.0 \
		--content-hash "$hash2" --parts ts --kinds cli --apply
}

# old_setup <folder>: fetched, the release's own plugins approved, and the four things of the project's own.
old_setup() {
	local folder=$1 name ref digest
	old_init "$folder" "$work/v0.5.0/gragas"
	local GG=$work/v0.5.0/gragas
	gg "$folder" fetch --apply
	git clone -q "$public" "$work/book2"
	git -C "$work/book2" checkout -q --detach 76b20b8b19f032c4fa19ea4326aaaeb96d05bef8
	while read -r name ref digest; do
		gg "$folder" plugin add "$work/book2/plugins/$name/$ref" --apply
		gg "$folder" plugin approve "$name@$ref" --digest "$digest" --apply
	done < <(jq -r '.plugins[] | "\(.name) \(.version) \(.digest)"' "$work/book2/plugins/lock.json")
	setup_code=0
	gg "$folder" waive ts.type-safety.1 --path src/index.ts --reason "kept for the try" \
		--waiver-kind planned-fix --waiver-owner try-owner --expiry 2027-03-01 --apply || setup_code=$?
	gg "$folder" baseline try-debt-any --rule ts.type-safety.1 --tool eslint --count 3 \
		--baseline-owner try-owner --zero-by 2027-06-01 --apply || setup_code=$?
	echo '{"size_guard_tokens":5000}' >"$folder/.gragas/settings.json"
	echo '{"format":1,"checks":[{"rule":"code.comments.3","command":"true","wired":{"file":".github/workflows/own.yml","name":"own"}}]}' \
		>"$folder/.gragas/checks.json"
	mkdir -p "$folder/.github/workflows"
	printf 'on:\n  pull_request:\njobs:\n  own:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n' >"$folder/.github/workflows/own.yml"
	for name in waivers baselines settings checks; do
		[ -s "$folder/.gragas/$name.json" ] || setup_code=1
	done
	ls -a "$folder" "$folder/.gragas"
	echo "agent files: $(cd "$folder" && ls -d AGENTS.md CLAUDE.md .claude .codex 2>/dev/null | tr '\n' ' ')"
	committed "$folder" "on 2.0.0"
}

# words <step> <folder> <binary> <argument>...: the command's end code and words, printed and written down.
words() {
	local id=$1 folder=$2 binary=$3 code=0
	shift 3
	GG=$binary gg "$folder" "$@" >"$work/$id.txt" 2>&1 || code=$?
	echo "--- $id: gragas $* ended $code"
	cat "$work/$id.txt"
	said="$(grep -m 3 -v '^$' "$work/$id.txt" | tr '\n|\t' '  /')"
	got "$id" "$code" - "$said"
}

# way_on <folder> <file with the refusal> <init argument>...: what a person does with a refusal that says to
# move a file away: it is taken away and init typed again, for each file named. Sets code; every answer is
# added to <file with the refusal>.
way_on() {
	local folder=$1 said=$2 file turn
	shift 2
	for turn in 1 2 3 4 5 6 7 8; do
		file=$(sed -n -E 's#^ *move (\.gragas/[^ ]+) away, or delete it.*#\1#p' "$said" | tail -1)
		[ "$code" = 5 ] && [ -n "$file" ] && [ -f "$folder/$file" ] || return 0
		echo "--- $turn: $file taken away"
		rm "$folder/$file"
		code=0
		GG=$gragas gg "$folder" init --kind project "$@" --apply >"$said.next" 2>&1 || code=$?
		cat "$said.next"
		cat "$said.next" >>"$said"
	done
}

# fate <step> <file under .gragas> <id in it>: kept, named or gone.
fate() {
	local id=$1 file=$2 key=$3 probe="$work/probe-$1" verdict="" line
	if [ -f "$work/moved/.gragas/$file" ] && cmp -s "$work/old-$file" "$work/moved/.gragas/$file"; then
		cp -a "$work/moved" "$probe"
		cp -a "$work/home-moved" "$work/home-probe-$id"
		echo '{broken' >"$probe/.gragas/$file"
		{ gg "$probe" check --json; gg "$probe" status --json; } >"$probe.txt" 2>&1 || true
		if grep -q -F "$file" "$probe.txt"; then verdict=kept; fi
	fi
	# The move may name the file or the id; a later check prints rule ids anyway, so there the file alone counts.
	if [ -z "$verdict" ]; then
		line=$(grep -h -m 1 -F -e "$file" -e "$key" "$work/move.txt" || grep -h -m 1 -F "$file" "$work/after.txt" || true)
		[ -z "$line" ] || verdict="named: $(cut -c1-200 <<<"$line" | tr '|\t' '  ')"
	fi
	if [ -n "$verdict" ]; then
		got "$id" 0 - "$verdict"
	else
		got "$id" 1 - "gone without a word"
	fi
}

trap 'table || exit 1' EXIT
build_gragas "${1:?the full sha of gragas}"
gragas=$work/build/gragas
rulebook_source "${2:?v3.0.0 or built}"
[ "${version%%.*}" -ge 3 ] || { echo "::error::the move is to 3.0.0 or newer, not $version"; exit 1; }
old_gragas v0.5.0 314648c62a66b9db825eefda5ca4a991be376783 3c9a1fa43e4023389f3d4521dff12ff25bdc41a9 \
	76e1f1cb1641fd700abf667ffce2644c611c3f1542cc2272d86103538f4998a7
old_gragas v0.4.0 8d9d449132d7dc66fca96d6853cf81f66374a175 dea0150da4cc75d5baeb9eb98094e04eca9df550 \
	36febeafc3c56724a7bebcad839d873f3431f5e630dd6bc7e0b2fffea2251402
fetch_tools

try_v050() (
	set -e
	old_setup "$work/old"
	got old-setup "$setup_code" -
	# Under v0.5.0 the newer release is asked of the public repository, or of the built one.
	cp -a "$work/old" "$work/newer"
	cp -a "$work/home-old" "$work/home-newer"
	GG=$work/v0.5.0/gragas gg "$work/newer" status || true
	GG=$work/v0.5.0/gragas gg "$work/newer" check || true
	words old-newer "$work/newer" "$work/v0.5.0/gragas" init --version "$version" --from "$from" --apply

	cp -a "$work/old" "$work/moved"
	# Both gragases look for a project's state under the same home.
	mkdir -p "$work/home-moved"
	cp -a "$work/home-old/." "$work/home-moved/"
	for name in waivers baselines settings checks; do
		[ ! -f "$work/moved/.gragas/$name.json" ] || cp "$work/moved/.gragas/$name.json" "$work/old-$name.json"
	done
	rm -f "$work/moved/.gragas/lock.json"
	# Over a pin, init fills in the pinned release's hash unless one is given. Planned only, so it changes nothing.
	words move-no-hash "$work/moved" "$gragas" init --version "$version" --from "$from"
	local at=(--version "$version" --from "$from" ${hash:+--content-hash} ${hash:+"$hash"})
	gg "$work/moved" init "${at[@]}" || true
	words lock-only "$work/moved" "$gragas" init "${at[@]}" --apply
	cp "$work/lock-only.txt" "$work/move.txt"
	code=$(awk -F '\t' '$1 == "lock-only" { print $2 }' "$work/got")
	if [ "$code" != 0 ]; then
		way_on "$work/moved" "$work/move.txt" "${at[@]}"
		got move "$code" - "after the way on that the refusal gives"
	else
		got move 0 - "the lock file alone"
	fi

	# The rows after this say what they can, whatever ends here.
	gg "$work/moved" fetch --apply || true
	eslint_package "$work/moved" || true
	# shellcheck disable=SC2086
	add_plugins "$work/moved" $locked || true
	{ gg "$work/moved" check --json; gg "$work/moved" status --json; } >"$work/after.txt" 2>&1 || true
	cat "$work/after.txt"
	fate waiver waivers.json ts.type-safety.1
	fate baseline baselines.json try-debt-any
	fate setting settings.json size_guard_tokens
	fate own-check checks.json code.comments.3

	configure "$work/moved" ts
	committed "$work/moved" moved
	git -C "$work/moved" branch -f base
	good moved-good "$work/moved"
	bad moved-ts-bad "$work/moved" ts.type-safety.1 src/held.ts \
		$'// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const held: any = 1;'
	bad moved-ts-config "$work/moved" ts.compiler.1 tsconfig.json \
		'{"extends":"./.gragas/presets/tsc/tsconfig.json","compilerOptions":{"strict":false},"include":["src"]}'
	bad moved-grep-bad "$work/moved" ts.gates.1 gates/names.ts \
		$'// ast-grep-ignore: ts-gates-1-process-exit\nif (process.argv.length > 2) process.exit(1);'
)

try_v040() (
	set -e
	code=0
	old_init "$work/v040" "$work/v0.4.0/gragas" >"$work/v040-setup.txt" 2>&1 || code=$?
	cat "$work/v040-setup.txt"
	got v040-setup "$code" - "$(grep -m 3 -v '^$' "$work/v040-setup.txt" | tr '\n|\t' '  /')"
	[ "$code" = 0 ] || exit 1
	committed "$work/v040" "on 2.0.0"
	rm -f "$work/v040/.gragas/lock.json"
	local at=(--version "$version" --from "$from" ${hash:+--content-hash} ${hash:+"$hash"})
	code=0 key=-
	gg "$work/v040" init "${at[@]}" --apply >"$work/v040-move.txt" 2>&1 || code=$?
	cat "$work/v040-move.txt"
	! grep -q -F 'there and gragas did not place it' "$work/v040-move.txt" || key=not-placed
	got v040-move "$code" "$key" "$(grep -m 2 -E '^ *(refused|move) ' "$work/v040-move.txt" | tr '\n|\t' '  /')"
	way_on "$work/v040" "$work/v040-move.txt" "${at[@]}"
	got v040-way-on "$code" -
)

for block in try_v050 try_v040; do
	echo "--- $block"
	set +e
	"$block"
	echo "$block ended $?"
	set -e
done
