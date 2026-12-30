# shellcheck shell=bash
# What a hosted try of a gragas build needs: the guard, the build, the rulebook's release and the
# table. A step is declared before anything runs, so one that never runs stays red. Sourced from the
# repository's root.

# guard <script>: a try approves plugins, which a runner made for the run alone may do.
guard() {
	if [ "${GITHUB_ACTIONS:-}" != true ] || [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
		echo "$1 approves plugins, so it runs on a GitHub-hosted runner of GitHub Actions alone" >&2
		exit 1
	fi
}

# step <id> <end code wanted, or any for a row that only records words> <key wanted or -> <what>: declares one row of the table.
step() {
	printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$4" >>"$work/steps"
}

# got <id> <end code> <key found or -> [note]: what the run saw.
got() {
	printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "${4:-}" >>"$work/got"
}

# table: prints every declared step and ends 1 unless each ran and ended as wanted, with its key. A step that ran
# and says "not tried" is printed so, and ends the table 1 as a red row does: a case nobody tried proves nothing.
table() {
	local code=0
	awk -F '\t' '
		FILENAME == ARGV[1] { code[$1] = $2; key[$1] = $3; note[$1] = $4; next }
		BEGIN { print "| step | what | want | got | key | verdict |"; print "|---|---|---|---|---|---|" }
		{
			ran = ($1 in code)
			c = ran ? code[$1] : "not run"
			k = ran ? key[$1] : "-"
			ok = ran && ($2 == "any" || c == $2) && ($3 == "-" || k == $3)
			untried = ran && c == "not tried"
			if (!ok) red = 1
			said = ran ? note[$1] : ""
			print "| " $1 " | " $4 (said == "" ? "" : ": " said) " | " $2 " | " c " | " k " | " (untried ? "not tried" : ok ? "green" : "RED") " |"
			rows++
		}
		END { exit (red || !rows) ? 1 : 0 }' "$work/got" "$work/steps" >"$work/table.md" || code=$?
	printf '\nEvery step and wanted code was written by reading, not from a run: a red row is first the script'"'"'s own\nfault until it is shown to be gragas'"'"'s.\n' >>"$work/table.md"
	cat "$work/table.md"
	cat "$work/table.md" >>"${GITHUB_STEP_SUMMARY:?}"
	return "$code"
}

# build_gragas <full sha>: the gragas of that commit at $work/build/gragas, by gragas-build.sh itself, which
# reads its pin from tools.yaml: it is run in a folder whose tools.yaml names the sha asked for.
build_gragas() {
	[[ $1 =~ ^[0-9a-f]{40}$ ]] || { echo "::error::give the full sha of gragas, not '$1'"; return 1; }
	mkdir -p "$work/pin/.github"
	cp -r .github/ci "$work/pin/.github/ci"
	sed -E "s#^gragas: \{commit: [0-9a-f]{40}\}\$#gragas: {commit: $1}#" tools.yaml >"$work/pin/tools.yaml"
	(cd "$work/pin" && bash .github/ci/gragas-build.sh "$work/build")
}

# stamped <out> <linker flags>: gragas of the source at $source, with those stamps, the commit's and the
# version's, which is $engine. The go it is built with is the one the checkout at $root pins.
stamped() {
	local commit
	commit=$(git -C "$source" rev-parse HEAD)
	(cd "$source" && GOTOOLCHAIN="go$(cd "$root" && . .github/ci/pins.sh && pin go)" GOWORK=off GOFLAGS=-mod=readonly CGO_ENABLED=1 \
		go build -trimpath -ldflags "-X main.version=${engine:?} -X main.commit=$commit $2" -o "$1" ./cmd/gragas)
}

# rulebook_source: builds the release this commit would publish, as release.sh really builds it, and sets
# from (the bare repository that holds its tag), version and hash (none: init reads the tag's own).
rulebook_source() {
	TAG_INTO=$work/rulebook.git bash .github/ci/release.sh folder "$work/rulebook"
	hash="" from=$work/rulebook.git version=$(jq -r .version "$work/rulebook/rulebook.json")
}

# in_project <folder> <home> <command>...: in that folder with an emptied environment.
in_project() {
	local folder=$1 home=$2
	shift 2
	mkdir -p "$home"
	(cd "$folder" && env -i HOME="$home" PATH="$PATH" GRAGAS_GIT="$(command -v git)" "$@")
}

# committed <folder>: check judges the files git tracks.
committed() {
	git -C "$1" add -A
	git -C "$1" commit -q --allow-empty -m "${2:-try}"
}
