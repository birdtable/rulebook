# shellcheck shell=bash
# The conditions release.sh puts on a release, one function each. release-checks-test.sh tries them.

# previous_tag <repository>: the tag of the newest version, taken from the v<major>.<minor>.<patch> tags alone.
previous_tag() {
	local tag
	tag=$(git -C "$1" tag -l 'v*' | grep -E -x 'v[0-9]+\.[0-9]+\.[0-9]+' | sort -V | tail -n 1) || tag=
	if [ -z "$tag" ]; then
		echo "::error::found no version tag, so there is no previous release" >&2
		return 1
	fi
	echo "$tag"
}

# previous_folder <repository> <folder>: unpacks the tree of that tag into a new folder.
previous_folder() {
	local tag
	tag=$(previous_tag "$1") || return 1
	mkdir "$2" && git -C "$1" archive "$tag^{commit}" | tar -x -C "$2"
}

# release_form <previous folder> <its tag>: how a release is planned against that folder. A release tag's tree is
# the release's folder. Prints previous where it holds rulebook.json, and is red where it does not.
release_form() {
	if [ ! -f "$1/rulebook.json" ]; then
		echo "::error::the folder of $2 holds no rulebook.json" >&2
		return 1
	fi
	echo previous
}

# gragas unpacks a release from one tar of its tagged commit, as git archive writes it. At 2c40d2be it takes at
# most 256 MiB of files (releaseBytes in internal/host/git/remote.go) and a tar of 64 MiB more (maxArchive in
# archive.go). This bound is far below both, at the 64 MiB an older gragas read. A project cannot take a heavier
# release than its gragas reads, though it can be published: raise it only with a min_engine that reads more.
release_max=67108864

# release_weight <repository> <tag> <bound>: prints the weight of the tagged commit's tar and the room left, and
# fails past the bound. It prints nothing where there is no tar to weigh.
release_weight() {
	local bytes
	bytes=$(git -C "$1" -c core.autocrlf=false -c core.eol=lf archive --format=tar "$2^{commit}" | wc -c) || return 1
	bytes=$((bytes))
	echo "the release's tar is $bytes bytes of $3 that gragas reads, $(($3 - bytes)) left"
	[ "$bytes" -le "$3" ]
}

# one_parent <repository> <tag> <source sha>: the source commit is the only parent of the tagged commit.
one_parent() {
	local parents
	parents=$(git -C "$1" rev-list --parents -n 1 "refs/tags/$2^{commit}" | cut -d' ' -f2-)
	if [ "$parents" != "$3" ]; then
		echo "::error::expected $3 as the only parent of $2, found '$parents'"
		return 1
	fi
}

# no_change <plan's output> <version>: the plan reports no change since that version.
no_change() {
	if ! grep -q -F -- "nothing to release: nothing changed since $2" <<<"$1"; then
		echo "::error::planning against $2 still finds something to release, or did not say"
		return 1
	fi
}

# on_main <repository> <commit> <main>: prints yes if main contains the commit, otherwise no.
on_main() {
	if git -C "$1" merge-base --is-ancestor "$2" "$3" 2>/dev/null; then echo yes; else echo no; fi
}

# source_of <repository> <main> <refuse or report>: prints the commit to build. That is the merge base of HEAD
# and main when HEAD differs from it under .github only. Otherwise report prints HEAD, and refuse fails.
source_of() {
	local base
	if ! base=$(git -C "$1" merge-base HEAD "$2"); then
		echo "::error::no merge base between HEAD and $2" >&2
		return 1
	fi
	if git -C "$1" diff --quiet "$base" HEAD -- . ':(exclude).github'; then
		echo "$base"
	elif [ "$3" = report ]; then
		git -C "$1" rev-parse HEAD
	else
		echo "::error::since $base, the last commit shared with main, files outside .github differ" >&2
		return 1
	fi
}

# proofs_grid <joined file> <source sha> <out>: the grid of the file join-cells.sh wrote, where it is of that
# commit. What that file says of itself is worth no more than the script that wrote it, so the commit is the
# release's own. Messages go to stderr.
proofs_grid() {
	[ -f "$1" ] || { echo "::error::a release needs the proofs of its commit, and there is no file of them" >&2; return 1; }
	jq -e --arg s "$2" '.source == $s' "$1" >/dev/null ||
		{ echo "::error::the proofs are of $(jq -r .source "$1"), not of $2" >&2; return 1; }
	jq -e '.grid.cells | type == "array" and length > 0' "$1" >/dev/null ||
		{ echo "::error::the file of proofs holds no cell" >&2; return 1; }
	jq .grid "$1" >"$3"
}

# proofs_carried <the release's proof.json> <grid>: the release holds every passing cell it was handed, and no
# other. gragas leaves out a cell whose inputs are not the release's.
proofs_carried() {
	local passing='.cells[] | select(.result == "pass") | "\(.tool) \(.binding)"'
	[ -f "$1" ] || { echo "::error::the release holds no proof.json" >&2; return 1; }
	diff <(jq -r "$passing" "$2" | LC_ALL=C sort) <(jq -r "$passing" "$1" | LC_ALL=C sort) ||
		{ echo "::error::the release does not hold the cells it was handed" >&2; return 1; }
}

# ages_compared <gragas release's plan>: gragas says of no tool that it could not compare the age of its cells.
ages_compared() {
	! grep -E "the age of .+'s proofs was not compared" <<<"$1" >&2
}

# main_ok <refuse or report> <what> <yes or no>: fails unless the answer is yes or the first word is report.
main_ok() {
	if [ "$3" != yes ] && [ "$1" != report ]; then
		echo "::error::main does not contain $2, so it cannot be released"
		return 1
	fi
}

# clean_of <folder> <path>...: fails if any file below the folder contains one of the given strings, or if
# there is no file or one cannot be read.
clean_of() {
	local folder=$1 path found status
	shift
	if [ -z "$(find "$folder" -type f -print -quit)" ]; then
		echo "::error::found no file to search in $folder"
		return 1
	fi
	for path in "$@"; do
		if [ -z "$path" ]; then
			echo "::error::one of the paths to search for is empty"
			return 1
		fi
		status=0
		found=$(grep -r -l -F -- "$path" "$folder") || status=$?
		if [ "$status" -gt 1 ]; then
			echo "::error::searching $folder failed"
			return 1
		fi
		if [ -n "$found" ]; then
			echo "::error::$path, a path of this machine, is in: $found"
			return 1
		fi
	done
}

# lock_pins <clone> [folder]: prints "name@version digest" for every plugin in plugins/lock.json. Each needs exactly one
# line in tools.yaml with the same digest, so that changing the lock alone is not enough. One failure prints
# none. prepare.sh applies the same rule, but that it takes `object: untagged`, as folder does here: neither
# publishes anything. A release takes a tagged pin alone. Messages go to stderr because the caller captures stdout.
lock_pins() {
	local lock=$1/plugins/lock.json entries name version digest ref n pin said=()
	local re_name='^[a-z0-9]+(-[a-z0-9]+)*$'
	local re_version='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
	local re_digest='^sha256:[0-9a-f]{64}$' re_object='[0-9a-f]{40}'
	if [ "${2:-}" = folder ]; then re_object='([0-9a-f]{40}|untagged)'; fi
	entries=$(jq -er 'select(.contract == 4) | .plugins | select(type == "array" and length > 0)
		| .[] | [.name, .version, .digest] | if all(type == "string" and test("^[^ \n]+$")) then join(" ") else error("an entry") end' "$lock") || {
		echo "::error::cannot read plugins from $lock" >&2
		return 1
	}
	while read -r name version digest; do
		if ! [[ $name =~ $re_name && $version =~ $re_version && $digest =~ $re_digest ]]; then
			echo "::error::$lock has a malformed name, version or digest" >&2
			return 1
		fi
		ref=$name@$version
		n=$(grep -c -E -- "^  ${ref//./\\.}:" "$1/tools.yaml") || true
		if [ "$n" != 1 ]; then
			echo "::error::tools.yaml needs one line for $ref and has '$n'" >&2
			return 1
		fi
		pin="^  ${ref//./\\.}: \{tag: [^,]+, object: $re_object, commit: [0-9a-f]{40}, digest: \"$digest\"\}$"
		if ! grep -q -E -- "$pin" "$1/tools.yaml"; then
			echo "::error::tools.yaml does not pin $ref at $digest" >&2
			return 1
		fi
		said+=("$ref $digest")
	done <<<"$entries"
	printf '%s\n' "${said[@]}"
}

# go_tag <source> <clone> <release tag>: tags the Go analyzers on the release's commit in <clone> as
# checkers/go-analyzers/v<major>.<minor>.0, the major being the module path's, and sets gotag. The first is
# v<major>.0.0, each later one the next minor after the highest in <source>, and where the release holds that
# tag's analyzers, byte for byte, gotag is empty. A module path with no major of 2 or more is refused.
go_tag() {
	local src=$1 clone=$2 at=$3 dir=checkers/go-analyzers major last now before minor=0
	gotag=
	major=$(git -C "$clone" show "$at:$dir/go.mod" |
		sed -n -E 's#^module +[^ ]+/checkers/go-analyzers/v([2-9]|[1-9][0-9]+)$#\1#p') && [ -n "$major" ] || {
		echo "::error::the release holds no go.mod of the Go analyzers whose module path ends in its major"
		return 1
	}
	last=$(git -C "$src" for-each-ref --sort=-v:refname --count=1 --format='%(refname)' "refs/tags/$dir/v$major.*") ||
		return 1
	if [ -n "$last" ]; then
		before=$(git -C "$src" rev-parse --verify -q "$last:$dir") || { echo "::error::could not read $last"; return 1; }
		now=$(git -C "$clone" rev-parse --verify -q "$at:$dir") || { echo "::error::could not read $dir of $at"; return 1; }
		[ "$now" != "$before" ] || return 0
		[[ $last =~ /v$major\.([0-9]+)\.[0-9]+$ ]] || { echo "::error::$last is not a version of the Go analyzers"; return 1; }
		minor=$((BASH_REMATCH[1] + 1))
	fi
	gotag=$dir/v$major.$minor.0
	git -C "$clone" tag -a -m "release go-analyzers v$major.$minor.0" "$gotag" "$at^{commit}"
}

# planned_number <plan's output>: the version in ../releases/<version>, if the output names exactly one.
planned_number() {
	local found
	found=$(grep -o -E '\.\./releases/[0-9]+\.[0-9]+\.[0-9]+' <<<"$1" | sort -u) || found=
	if [ -z "$found" ] || [ "$(wc -l <<<"$found")" != 1 ]; then
		return 1
	fi
	echo "${found##*/}"
}

# proved_rules <root>: "<rule id> <checker>" for each binding gragas release holds to a proof: its checker is one
# of the rulebook's own, its rule isn't retired, and it is neither at off nor a review's (rung 6). go-analyzers is
# Go source a project builds itself, and no proof loads it.
proved_rules() {
	local own
	own=$(jq -cs '[.[] | select(.from == null and .name != "go-analyzers") | .name]' "$1/rulebook/checkers.jsonl") || return 1
	jq -r --argjson own "$own" 'select(.status != "retired") | .id as $id | .bindings[]?
		| select(.checker != null and (.checker | IN($own[])) and .severity != "off" and (.rung // 0) < 6)
		| "\($id) \(.checker)"' "$1"/rulebook/*/*/rules/*.jsonl
}

# own_cells <rulebook folder> <grid> <file it writes>: each binding of proved_rules has its cell in the grid,
# and each cell passes at isolated, the level our own checkers load at, or above. A cell does not say which
# binding of its rule and tool it is of, so all of them are counted and all their cells judged.
own_cells() {
	local own want
	own=$(jq -cs '[.[] | select(.from == null and .name != "go-analyzers") | .name]' "$1/rulebook/checkers.jsonl") || return 1
	want=$(jq -cs --argjson own "$own" '[.[] | select(.status != "retired") | .id as $id | .bindings[]?
		| select(.severity != "off" and (.rung // 0) < 6)
		| {rule: $id, tool, own: (.checker != null and (.checker | IN($own[]))), pair} | select(.own or .pair != null)]
		| group_by([.rule, .tool]) | map(select(any(.[]; .own)) | {rule: .[0].rule, tool: .[0].tool, n: length})' \
		"$1"/rulebook/*/*/rules/*.jsonl) || return 1
	jq -r --argjson want "$want" '. as $grid | if ($want | length) == 0 then empty else
		$want[] | . as $w | [$grid.cells[] | select(.tool == $w.tool and (.binding | startswith($w.rule + "#")) and .reason != "no pair")]
		| select(length < $w.n or (all(.result == "pass" and (.reached_level | IN("isolated", "sandboxed"))) | not))
		| "\($w.rule) under \($w.tool) is not proven" end' "$2" >"$3" || return 1
	[ ! -s "$3" ] || { sed 's/^/::error::/' "$3" >&2; return 1; }
}

# own_proven <rulebook folder> <prove's exit> <its --json report> <grid>: gragas prove ends on findings for every
# binding with a checker, its cell being below the level governance names, so the grid's cells judge the proof.
# Of the other ends only done goes on.
own_proven() {
	if [ "$2" != 0 ]; then
		{ [ "$2" = 1 ] && jq -e '.ended == "findings"' "$3" >/dev/null; } ||
			{ echo "::error::gragas prove ended $2, and not on its findings" >&2; return 1; }
	fi
	own_cells "$1" "$4" "$3.unproven"
}

# keep_proof_out <clone> <checker>...: the clone's own exclude file takes exactly what a proof of those checkers
# leaves there, so records_only sees every other file as before. The files stay on disk, where gragas reads them.
keep_proof_out() {
	local clone=$1 name
	shift
	{
		printf '/node_modules/\n/rulebook/proof/grid.json\n'
		for name in "$@"; do printf '/checkers/%s/dist/\n' "$name"; done
	} >>"$clone/.git/info/exclude"
}

# records_only <clone>: the changed files are history.jsonl and rulebook.json, no more and no fewer. The pull
# request and the texts' sum cover only these.
records_only() {
	local changed
	changed=$(git -C "$1" status --porcelain --untracked-files=all | cut -c4- | sort) || return 1
	if [ "$changed" != $'rulebook/history.jsonl\nrulebook/rulebook.json' ]; then
		echo "::error::unexpected set of changed files: ${changed//$'\n'/, }"
		return 1
	fi
}

# carry_rules <clone> <folder>: copies the clone's .gitleaks.toml to the release folder's root. The scan the
# tag push runs refuses a range that drops it, and a release's tree holds nothing but the folder.
carry_rules() {
	if [ ! -f "$1/.gitleaks.toml" ] || [ -L "$1/.gitleaks.toml" ]; then
		echo "::error::the source holds no .gitleaks.toml as a plain file"
		return 1
	fi
	if [ -e "$2/.gitleaks.toml" ] || [ -L "$2/.gitleaks.toml" ]; then
		echo "::error::the release folder already holds a .gitleaks.toml"
		return 1
	fi
	cp "$1/.gitleaks.toml" "$2/.gitleaks.toml"
}

# carries_rules <repo> <tag> <source>: fails unless the tag's tree holds the source's .gitleaks.toml at its
# root, with the same mode and blob.
carries_rules() {
	local want got
	want=$(git -C "$1" ls-tree "$3" -- .gitleaks.toml) || return 1
	got=$(git -C "$1" ls-tree "refs/tags/$2^{commit}" -- .gitleaks.toml) || return 1
	if [ -z "$want" ] || [ "$got" != "$want" ]; then
		echo "::error::the tag $2 does not hold the source's .gitleaks.toml"
		return 1
	fi
}

# tag_fingerprint <repo> <tag>: the fingerprint the tag's message states, the one of the folder it was made of.
tag_fingerprint() {
	local message found
	message=$(git -C "$1" for-each-ref --format='%(contents)' "refs/tags/$2") || return 1
	found=$(sed -n -E 's/^fingerprint: (t2:[0-9a-f]{64})$/\1/p' <<<"$message")
	if [[ ! $found =~ ^t2:[0-9a-f]{64}$ ]]; then
		echo "::error::the tag $2 states no one fingerprint" >&2
		return 1
	fi
	echo "$found"
}

# fixed_history <clone> <out>: copies history.jsonl with the new line's "when" and "plan" values masked. It
# fails unless the old lines are untouched, exactly one line was added and both values are well formed.
fixed_history() {
	git -C "$1" show HEAD:rulebook/history.jsonl >"$2.old" || return 1
	node -e '
const fs = require("fs")
const [old, now, out] = process.argv.slice(1)
const a = fs.readFileSync(old, "utf8"), b = fs.readFileSync(now, "utf8")
const fail = (m) => { console.log("::error::history.jsonl: " + m); process.exit(1) }
if (!b.startsWith(a) || !b.endsWith("\n")) fail("earlier lines differ")
const added = b.slice(a.length, -1)
if (added === "" || added.includes("\n")) fail("expected one added line")
const row = JSON.parse(added)
let line = added
for (const [key, form] of [["when", /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/], ["plan", /^sha256:[0-9a-f]{64}$/]]) {
	if (typeof row[key] !== "string" || !form.test(row[key])) fail("malformed " + key)
	const pair = JSON.stringify(key) + ":" + JSON.stringify(row[key])
	if (line.split(pair).length !== 2) fail("expected " + key + " exactly once")
	line = line.replace(pair, JSON.stringify(key) + ":\"masked\"")
}
fs.writeFileSync(out, a + line + "\n")
' "$2.old" "$1/rulebook/history.jsonl" "$2"
}

# pr_title <workflow> <out>: saves the workflow's pr-title value and fails unless it is a single line.
pr_title() {
	sed -n 's/^      pr-title: //p' "$1" >"$2"
	[ "$(grep -c . "$2")" = 1 ]
}

# book_of <rulebook folder> <out>: one JSON value of a book's rule lines and decision lines, and its review_days. It
# fails if the folder holds no rule file.
book_of() {
	local files=() found
	# Matched below the folder alone: where the checkout lies must not choose the files.
	found=$(cd "$1" && find . -type f -path '*/rules/*.jsonl' | sort) || return 1
	[ -n "$found" ] || return 1
	mapfile -t files <<<"$found"
	# Into a file first: a rule file that cannot be read must stop the read, not shrink it.
	(cd "$1" && cat "${files[@]}") >"$2.rules" || return 1
	jq -n --slurpfile rules "$2.rules" \
		--slurpfile decisions "$1/decisions.jsonl" \
		--slurpfile book "$1/rulebook.json" \
		'{rules: $rules, decisions: $decisions, review_days: $book[0].review_days}' >"$2"
}

# The jq definitions that judge a line of the list: line_fault gives why it excuses nothing, or null.
line_jq='
def day: strptime("%Y-%m-%d") | mktime;
# A date is YYYY-MM-DD and a day that exists, so that it also sorts as text.
def dated: type == "string" and test("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") and (try (day | strftime("%Y-%m-%d")) catch "") == .;
def worded: type == "string" and test("\\S");
def flat: gsub("[[:cntrl:]]"; " ");
def line_fault($b; $id; $is; $today):
	if .kind != "person" and .kind != "outside" then "its line has a kind that is neither person nor outside"
	elif ([.why, .signed_by] | all(worded)) | not then "its line lacks why or signed_by"
	elif (.decision as $d | $b.decisions | any(.decision_id == $d and (.cited_rules | type) == "array"
		and any(.cited_rules[]; . == $id))) | not then "its line has no decision that cites it"
	elif ([.again_by, .signed_on] | all(dated)) | not then "its line has a date that is not YYYY-MM-DD"
	elif .signed_on > $today then "its line is signed on a day to come"
	elif .again_by <= .signed_on then "its line has an again_by that is not after signed_on"
	elif .again_by < $today then "its line is past again_by"
	# Counted from the signature, so a renewed line needs a new one. No book may ask for more than 90 days.
	elif (.again_by | day) > (.signed_on | day) + ([$b.review_days, 90] | min) * 86400 then "its line reaches further than review_days"
	elif .kind == "person" and $is.question != true then "a person line, and the rule has no review question"
	elif .kind == "outside" and ((.ends | worded) | not) then "an outside line without ends"
	else null end;
'

# pairs_record <sha>: of an answer to "the runs of pairs.yml" on stdin, newest first, the id of the newest run of
# the commit that was dispatched on main of this repository. Red unless that run ended success. A run of another
# commit, branch, event or repository is no record.
pairs_record() {
	jq -er --arg s "$1" '[.workflow_runs[] | select(.head_sha == $s and .event == "workflow_dispatch"
		and .head_branch == "main" and .head_repository.full_name == "birdtable/rulebook")] | first
		| select(.conclusion == "success") | .id'
}

# The tools pairs.yml uploads a record for.
pairs_tools="actionlint agnix ast-grep changie commitlint conftest dependency-cruiser eslint golangci-lint goreleaser gragas jscpd knip lychee publint rulebook-checks squawk stylelint syncpack tsc zizmor"

# pairs_names: of an answer to "the artifacts of a run" on stdin, the tools whose pairs ran, on one line. An
# artifact pairs-ran-<name> of a name that is no tool of the list is red.
pairs_names() {
	local names name
	names=$(jq -r '.artifacts[] | select(.expired == false) | .name | select(startswith("pairs-ran-")) | ltrimstr("pairs-ran-") | @json') || return 1
	while IFS= read -r name; do
		[ -n "$name" ] || continue
		name=${name#\"} name=${name%\"}
		if [[ " $pairs_tools " != *" $name "* ]] || [[ $name == *" "* ]]; then
			echo "::error::the pairs record names '$name', which is no tool of the list" >&2
			return 1
		fi
		echo "$name"
	done <<<"$names" | sort -u | paste -sd ' ' -
	return "${PIPESTATUS[0]}"
}

# rules_at_release <repository> <source sha> <tools whose pairs ran> <new folder> <today>: red for a rule that is
# worse than at the previous release, and the whole count printed by name. The rules and the list are the source
# commit's. The list and rules before are those of the only parent of the previous release's tag, whose own tree
# holds no .github. That release's pairs are read as run.
rules_at_release() {
	local src=$1 sha=$2 ran=$3 at=$4 today=$5 tag parent tree list=.github/ci/unheld-rules.jsonl
	tag=$(previous_tag "$src") || return 1
	parent=$(git -C "$src" rev-parse "$tag^{commit}^") || return 1
	tree=$(git -C "$src" rev-parse "$sha^{tree}") || return 1
	mkdir -p "$at/before" "$at/now" || return 1
	git -C "$src" archive "$parent" rulebook "$list" | tar -x -C "$at/before" || return 1
	git -C "$src" archive "$sha" rulebook "$list" | tar -x -C "$at/now" || return 1
	: >"$at/proven"
	standing_of "$tree" "$at/now/rulebook/pairs" "$at/proven" "$at/now/rulebook" "$ran" >"$at/now.json" || return 1
	held_count "$at/now.json" "the release" || return 1
	standing_of before "$at/before/rulebook/pairs" "$at/proven" "$at/before/rulebook" "$pairs_tools" >"$at/before.json" || return 1
	held_count "$at/before.json" "the previous release" || return 1
	rules_held report "$today" "$tree" "$at/now/rulebook" "$at/now.json" "$at/now/$list" \
		"$at/before/rulebook" "$at/before.json" "$at/before/$list"
}

# unheld <book_of's file> <standing> <list> <today> <tree> <mode>: every active must rule that no check holds and
# that no good line of the list excuses, as "id: why", one a line, then nothing else. Only the mode compare lets a
# pair left for later pass.
# <standing> is {"tree", "knows_warns", "rules": [{"id", "standing", "marks", "pairs", "question"}]}.
unheld() {
	jq -r -n --slurpfile book "$1" --slurpfile standing "$2" --slurpfile list "$3" \
		--arg today "$4" --arg tree "$5" --arg mode "${6:?the mode}" "$line_jq"'
	$book[0] as $b | $standing[0] as $s
	| (if $s.knows_warns != true then error("the engine is too old: it would call a warning enforced") else . end)
	| (if $s.tree != $tree then error("the pairs ran on another tree, so they did not run") else . end)
	| (INDEX($s.rules[]; .id)) as $st
	| $b.rules[] | select(.status == "active" and .strength == "must") | . as $r
	| ($st[$r.id]) as $is
	| [$list[] | select(.rule == $r.id)] as $lines
	| (if $is == null then "the engine gave no standing for it"
		elif $is.standing == "enforced" then
			if $is.pairs == "ran" or ($is.pairs == "later" and $mode == "compare") then null elif $is.pairs == "later" then "the record of its pair is missing" elif $is.pairs == "none" then "its check has no pair" else "its pair did not run" end
		elif ($lines | length) == 0 then
			([$is.standing] + ($is.marks // []) | join(", ")) + ": no check that can fail a run, and not on the list"
		elif ($lines | length) > 1 then "it has two lines in the list"
		else $lines[0] | line_fault($b; $r.id; $is; $today) end) as $why
	| select($why != null) | "\($r.id): \($why)" | flat'
}

# new_lines <book> <standing> <list before> <list now> <today>: every new or changed line of the list must be
# needed and good, whether or not its rule was unheld before, as "id: why". A line that did not change is not
# judged again here, so time alone turns nothing red.
new_lines() {
	jq -r -n --slurpfile book "$1" --slurpfile standing "$2" --slurpfile was "$3" --slurpfile is "$4" \
		--arg today "$5" "$line_jq"'
	$book[0] as $b
	| (INDEX($b.rules[]; .id)) as $rules
	| (INDEX($standing[0].rules[]; .id)) as $st
	| $is[] | . as $l
	# Counted, so that a line written twice is new.
	| select(([$was[] | select(. == $l)] | length) < ([$is[] | select(. == $l)] | length))
	| ($l.rule | tostring) as $id
	| $rules[$id] as $r | $st[$id] as $e
	| (if $r == null or $r.status != "active" or $r.strength != "must" or $e.standing == "enforced"
		then "needs no line: its rule is enforced, is no active must rule or is not in the book"
		elif ([$is[] | select(.rule == $l.rule)] | length) > 1 then "it has two lines in the list"
		else $l | line_fault($b; $id; $e; $today) end) as $why
	| select($why != null) | "\($id): \($why)" | flat'
}

# worse <before> <now> <list before> <list now>: what a change may not do to the rules, as "id: why".
worse() {
	jq -r -n --slurpfile before "$1" --slurpfile now "$2" --slurpfile was "$3" --slurpfile is "$4" '
	$before[0] as $b | $now[0] as $n
	| (INDEX($n.rules[]; .id)) as $rules
	| (INDEX($b.decisions[]; .decision_id)) as $old
	# cited_rules is a list: as a text, one id would be found inside another.
	| def cites($id): (.cited_rules | type) == "array" and any(.cited_rules[]; . == $id);
	  def new_decision($id): $n.decisions | any(cites($id) and ($old[.decision_id] == null));
	  ($b.rules[] | . as $r | $rules[$r.id] as $x
		| if $x == null then "\($r.id): gone, and an id is never deleted"
		  elif $r.status == "active" and $r.strength == "must" and ($x.status != "active" or $x.strength != "must")
			and (new_decision($r.id) | not) then "\($r.id): lowered without a new decision"
		  else empty end),
	  ($is[] | . as $l | ([$was[] | select(.rule == $l.rule)][0]) as $p
		# A new or changed line needs a decision of its own: in the book, new, and citing its rule.
		| if $p != $l and (($n.decisions | any(.decision_id == $l.decision and $old[.decision_id] == null
			and cites($l.rule))) | not)
		  then "\($l.rule): a line of the list is new or changed without a new decision" | gsub("[[:cntrl:]]"; " ") else empty end)'
}

# lower <standing before> <standing now>: the rules whose standing fell, as "id: why". An unheld rule may
# stay as it was, but not get worse.
lower() {
	jq -r -n --slurpfile before "$1" --slurpfile now "$2" '
	def rank: if . == null then 0
		elif .standing == "enforced" then (if .pairs == "ran" then 6 elif .pairs == "none" then 4 else 5 end)
		elif ((.marks // []) | index("warns")) then 3
		elif .standing == "reviewed" then 2
		else 1 end;
	(INDEX($now[0].rules[]; .id)) as $n
	| $before[0].rules[] | select(($n[.id] | rank) < rank) | "\(.id): worse than before"'
}

# reaches_less <before> <now>: the rules still must and active whose files, scopes, exemptions, misses or
# binding files changed. A program cannot weigh that, so it is printed and never red.
reaches_less() {
	jq -r -n --slurpfile before "$1" --slurpfile now "$2" '
	def reach: {files, scopes, exemptions, misses: [.bindings[]?.misses | values],
		binding_files: [.bindings[]?.options?.files | values]};
	def must: select(.status == "active" and .strength == "must");
	(INDEX($now[0].rules[] | must; .id)) as $rules
	| $before[0].rules[] | must | . as $r | $rules[$r.id] | values
	| select(reach != ($r | reach)) | "\($r.id): was \($r | reach | tojson), is \(reach | tojson)"'
}

# standing_of <tree> <pairs folder> <proven ids> <rulebook folder> [<tools whose pairs ran>]: the standing file rules_held reads, one row for
# each active must rule, from its line alone. It is gragas's derivation (internal/core/link/derive.go at the pin),
# with "has a pair" in place of "its pair passed", which only a proof grid can say:
# - a binding that is off counts for nothing;
# - one below rung 6 with a pair, at severity error or none, makes the rule enforced;
# - a binding at rung 6 whose pair the rule has makes it reviewed, where none enforces it;
# - anything else is planned, marked warns where a check with a pair only warns or informs.
# What gragas calls blocked, an open conflict between bindings, is not looked for here: it is a finding of
# gragas check, which the ci job runs, and verdict needs that job.
# <proven ids> holds, one a line, the rules whose ast-grep pairs all passed. A rule with no pair folder has no pair.
# One enforced by ast-grep did not run unless it is in that file. Pairs of any other tool are not judged here, under
# the tools' names, unless the tool is one of <tools whose pairs ran>, ast-grep among them.
standing_of() {
	local tree=$1 pairs=$2 proven=$3 book=$4 named=${5:-} with
	with=$(cd "$pairs" && find . -mindepth 2 -maxdepth 2 -type d | cut -d/ -f2 | sort -u | jq -R . | jq -s .) || return 1
	cat "$book"/*/*/rules/*.jsonl | jq -s --arg tree "$tree" --argjson with "$with" --rawfile proven "$proven" --arg named "$named" '
		($proven | split("\n")) as $ran
		| ($named | split(" ")) as $told
		| {tree: $tree, knows_warns: true, rules: [.[] | select(.status == "active" and .strength == "must") | . as $r
			| [$r.bindings[]? | select(.severity != "off")] as $on
			| [$on[] | select(.rung < 6 and (.pair // 0) > 0)] as $checks
			| [$checks[] | select((.severity // "") | . == "" or . == "error") | .tool] as $strong
			| any($on[]; .rung == 6 and (.pair as $p | any($r.pairs[]?; .number == $p))) as $reviewed
			| (($strong | unique) - $told) as $tools
			| ($tools - ["ast-grep"]) as $others
			| {id: $r.id, question: any($on[]; .tool == "review")}
			+ if ($strong | length) > 0 then {standing: "enforced"}
				+ if ($with | index([$r.id])) == null then {pairs: "none"}
					elif ($tools | index(["ast-grep"])) != null and ($ran | index([$r.id])) == null then {pairs: "skipped"}
					elif ($others | length) == 0 then {pairs: "ran"}
					else {pairs: "later", tools: $others} end
				else {standing: (if $reviewed then "reviewed" else "planned" end),
					marks: (if any($checks[]; .severity == "warning" or .severity == "info") then ["warns"] else [] end)} end]}'
}
# held_count <standing file> <whose>: how many of the rules are held, planned and reviewed. Red where none is held,
# for a gate that reads every rule as unheld, before and now, can never turn red over a lost check.
held_count() {
	jq -r --arg whose "$2" '.rules as $r
		| [$r[] | select(.standing == "enforced" and (.pairs == "ran" or .pairs == "later"))] as $held
		| "\($whose): \($r | length) active must rules: \($held | length) held, \([$r[] | select(.standing == "planned")] | length) planned, \([$r[] | select(.standing == "reviewed")] | length) reviewed, \([$r[] | select(.standing == "enforced")] | length - ($held | length)) with a check whose pair is missing or did not run"' "$1" || return 1
	jq -e 'any(.rules[]; .standing == "enforced" and (.pairs == "ran" or .pairs == "later"))' "$1" >/dev/null && return 0
	echo "::error::rule-gate: $2: no active must rule reads as held"
	return 1
}
# rules_held <compare|report|refuse> <today> <tree> <now folder> <now standing> <now list> <before folder>
# <before standing> <before list>: compare is for a pull request, red only for what is worse than before;
# report, the release's (rules_at_release), prints the whole count and is red only for what is worse, a held rule
# whose pair has no record among it; refuse is red for the whole count too. No release calls refuse yet. No switch or variable goes round
# the gate. report is a passing stage: it is taken out whole, never switched.
# At a release the list before is the one in the only parent of the previous release's tag (one_parent),
# read by git: the tag's own tree holds no .github.
rules_held() {
	local mode=$1 today=$2 tree=$3 now=$4 standing=$5 list=$6 before=$7 standing_before=$8 list_before=$9
	local tmp total refused bad='' was
	case $mode in compare | report | refuse) ;; *)
		echo "::error::'$mode' is no mode of rules_held"
		return 1
		;;
	esac
	tmp=$(mktemp -d "${TMPDIR:-/tmp}/rules-held.XXXXXX") || return 1
	if ! book_of "$now" "$tmp/now"; then
		echo "::error::read no rule of $now"
		return 1
	fi
	total=$(jq '[.rules[] | select(.status == "active" and .strength == "must")] | length' "$tmp/now") || return 1
	if [ "$total" = 0 ]; then
		echo "::error::read 0 active must rules"
		return 1
	fi
	refused=$(unheld "$tmp/now" "$standing" "$list" "$today" "$tree" "$mode") || return 1
	echo "read $total active must rules, $(grep -c . <<<"$refused") of them unheld"
	[ -z "$refused" ] || sed 's/^/unheld: /' <<<"$refused"
	# A pull request runs the pairs of some tools alone. The rules that wait for another tool's are named with it,
	# and are not said to have passed.
	if [ "$mode" = compare ]; then
		jq -r -n --slurpfile book "$tmp/now" --slurpfile standing "$standing" '
			(INDEX($standing[0].rules[]; .id)) as $st
			| [$book[0].rules[] | select(.status == "active" and .strength == "must") | $st[.id]
				| select(. != null and .standing == "enforced" and .pairs == "later")
				| if (.tools | type == "array" and length > 0) then .tools[] else error("a pair left for later names no tool") end]
			| group_by(.)[] | "not judged here, their pairs did not run: \(.[0] | tojson), \(length) rules"' || return 1
	fi
	# As JSON, so that no field can start a line of its own in the log.
	jq -r '"listed: \(.rule | tojson) (\(.kind | tojson)) until \(.again_by | tojson): \(.why | tojson)"' "$list" || return 1
	jq -r --arg today "$today" 'def day: strptime("%Y-%m-%d") | mktime;
		select((.again_by | type == "string" and test("^[0-9]{4}-[0-9]{2}-[0-9]{2}$")) and (.again_by | day) - ($today | day) <= 14 * 86400)
		| "due: \(.rule | tojson), again_by \(.again_by)"' "$list" || return 1
	if book_of "$before" "$tmp/before"; then
		if [ ! -f "$list_before" ] || [ ! -r "$list_before" ]; then
			# An empty list is no lines before; a list that is not there is not read as one.
			echo "::error::the list before is absent or cannot be read"
			return 1
		fi
		bad=$(worse "$tmp/before" "$tmp/now" "$list_before" "$list") || return 1
		reaches_less "$tmp/before" "$tmp/now" || return 1
		if [ "$mode" != refuse ]; then
			# Only the rules unheld now and not before. The tree of "before" is its own.
			was=$(unheld "$tmp/before" "$standing_before" "$list_before" "$today" "$(jq -r .tree "$standing_before")" compare) || return 1
			bad+=$'\n'$(awk -F: 'NR == FNR { old[$1] = 1; next } !($1 in old)' <(echo "$was") <(echo "$refused"))
			local fallen
			fallen=$(lower "$standing_before" "$standing") || return 1
			bad+=$'\n'$(awk -F: 'NR == FNR { unheld[$1] = 1; next } $1 in unheld' <(echo "$refused") <(echo "$fallen"))
			local lines
			lines=$(new_lines "$tmp/now" "$standing" "$list_before" "$list" "$today") || return 1
			bad+=$'\n'$lines
		fi
	else
		echo "::error::cannot read the rules of $before"
		return 1
	fi
	[ "$mode" != refuse ] || bad+=$'\n'$refused
	bad=$(sort -u <<<"$bad" | sed '/^$/d') || return 1
	local status=0
	if [ -n "$bad" ]; then
		sed 's/^/::error::/' <<<"$bad"
		status=1
	fi
	# The number is report's last line, so that a passing step does not read as every rule being held.
	[ "$mode" != report ] || echo "$(grep -c . <<<"$refused") unheld of $total active must rules. The release does not refuse them yet, only what got worse since the previous release."
	return "$status"
}

# shown_pinned <the plan's --json answer> <pins>: red unless every plugin the plan shows is a line of the pins, by
# name, version and digest. Not the other way round: the lock names plugins that a release doesn't ship.
shown_pinned() {
	local lines line
	lines=$(jq -er '[.. | objects | select(has("name") and has("version") and has("digest"))]
		| if length > 0 then .[] | "\(.name)@\(.version) \(.digest)" else error("no plugin") end' <<<"$1") ||
		{ echo "::error::the plan's answer names no plugin"; return 1; }
	while IFS= read -r line; do
		grep -q -x -F -e "$line" <<<"$2" ||
			{ echo "::error::the plan shows $line, which is no line of the lock"; return 1; }
	done <<<"$lines"
}

# approved_at <plan's json> <pins>: each of the pins is shown approved at its digest.
approved_at() {
	local ref digest
	while read -r ref digest; do
		jq -e --arg r "$ref" --arg d "$digest" 'any(.. | objects;
			has("name") and has("version") and "\(.name)@\(.version)" == $r and .digest == $d and .approved == true)' \
			<<<"$1" >/dev/null || { echo "::error::$ref is not shown approved as $digest"; return 1; }
	done <<<"$2"
}

# already_approved <plan's json> <pins> <name>...: a plan with no digest line left to type. Every plugin it shows is
# approved, and each named one is shown approved at its digest. The pins also name plugins that no plan shows.
already_approved() {
	local doc=$1 pins=$2 name
	shift 2
	jq -e '[.. | objects | select(has("name") and has("version") and has("digest"))]
		| length > 0 and all(.approved == true)' <<<"$doc" >/dev/null ||
		{ echo "::error::the plan shows a plugin that is not approved"; return 1; }
	for name in "$@"; do
		approved_at "$doc" "$(grep "^$name@" <<<"$pins")" || return 1
	done
}

# bundle_sum <folder>: gragas's digest of a bundle of the files named on stdin, paths below the folder
# (internal/pluginbundle, Digest): each in the byte order of its path as its path's length, the path, its byte count
# and its sum, and the whole summed.
bundle_sum() {
	local LC_ALL=C folder=$1 f
	LC_ALL=C sort | while IFS= read -r f; do
		[ -f "$folder/$f" ] || exit 1
		printf '%s:%s%s:%s\n' "${#f}" "$f" "$(($(wc -c <"$folder/$f")))" "$(sha256sum "$folder/$f" | cut -d' ' -f1)"
	done | sha256sum | sed 's/ .*//; s/^/sha256:/'
}

# shipped_pins <root> <pins>: each pinned plugin with the digest of what a release ships of it, plugin.json and
# plugin.wasm alone, which is what a project's plan and approval show. Red where the whole folder does not sum to the
# pin, so that the two files are the pinned plugin's.
shipped_pins() {
	local ref digest folder whole two
	while read -r ref digest; do
		folder=$1/plugins/${ref%@*}/${ref#*@}
		whole=$(cd "$folder" && find . -type f | sed 's|^\./||' | bundle_sum .) || return 1
		[ "$whole" = "$digest" ] ||
			{ echo "::error::plugins/${ref%@*}/${ref#*@} sums to $whole, not to the pin's $digest" >&2; return 1; }
		two=$(printf 'plugin.json\nplugin.wasm\n' | bundle_sum "$folder") || return 1
		printf '%s %s\n' "$ref" "$two"
	done <<<"$2"
}

# release_differs <project> <repository> <tag>: what to say where init refuses the installed release. gragas names no
# file, so this names each one the package adds, lacks or holds differently against the tag's tree. The package's own
# node_modules at its root is left out. It prints nothing where the project names no release, and judges nothing.
release_differs() {
	local at=$1/node_modules/gragas-rules top lists listed
	grep -q -F '"gragas-rules"' "$1/package.json" 2>/dev/null || return 0
	[ -d "$at" ] || { echo "release_differs: no $at"; return 0; }
	lists=$(mktemp -d "${TMPDIR:-/tmp}/differs.XXXXXX") || return 0
	git -C "$2" -c core.quotePath=false ls-tree -r --full-tree "$3" |
		awk -F'\t' '{ split($1, f, " "); print $2 "\t" f[3] }' >"$lists/tag"
	# The project is a git repository of its own, where git reads a relative name from its root: each file is named whole.
	top=$(cd "$at" && pwd) || return 0
	(cd "$at" && find . -path ./node_modules -prune -o \( -type f -o -type l \) -print) | sed 's|^\./||' >"$lists/paths"
	sed "s|^|$top/|" "$lists/paths" | git hash-object --no-filters --stdin-paths |
		paste "$lists/paths" - >"$lists/package"
	listed=$(awk -F'\t' 'NR == FNR { want[$1] = $2; next }
		!($1 in want) { print "added: " $1; next }
		{ if (want[$1] != $2) print "different: " $1; delete want[$1] }
		END { for (path in want) print "missing: " path }' "$lists/tag" "$lists/package" | LC_ALL=C sort)
	echo "release_differs: $at against $3:"
	echo "${listed:-no file is missing, added or different}"
}
