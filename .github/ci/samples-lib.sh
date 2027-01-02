# shellcheck shell=bash
# The sample projects of .github/ci/samples/, set up by the gragas tools.yaml pins on the rulebook this commit
# releases: samples.sh judges them, and pairs-tools.sh reads the linter files built for them. The caller sets
# work and root. Sourced after gragas-tries-lib.sh and gragas-project.sh.

# samples_setup: the pinned gragas, this commit's release, and the tools a sample runs.
samples_setup() {
	build_gragas "$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)"
	source=$work/build/source
	rulebook_source
	# A build with no version stamp calls itself older than the release asks for.
	engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
	stamped "$work/stamped/gragas" ""
	gragas=$work/stamped/gragas
	fetch_tools
}

# every_library <sample>: a library's rule is in a preset only where the pin has its library, so every one is chosen
# and the files are placed again.
every_library() {
	jq -cS --slurpfile tags rulebook/tags.jsonl '.tags += [$tags[] | select(.tag_id | startswith("library.")) | "library:" + (.tag_id | ltrimstr("library."))]' \
		"$work/$1/.gragas/pin.json" >"$work/$1.pin"
	cp "$work/$1.pin" "$work/$1/.gragas/pin.json"
	gg "$work/$1" preset --apply
}

# more_programs: changie and goreleaser at the releases tools.yaml pins, held to their sums, and in more_tools the
# line of each program a sample needs beside those machine names. The npm ones are installed by their plugins' own
# install lines, in add_plugins. The Go tools.yaml pins is copied into a folder only the job's account can write, and the
# copy goes first in PATH: gragas starts no program from a folder its group or others can write, as the runner's is.
more_programs() {
	local tool line version sha url npm=$work/bin/npm/bin goversion goroot
	for tool in changie goreleaser; do
		line=$(sed -n -E "s#^$tool: \{version: ([0-9]+\.[0-9]+\.[0-9]+), linux_amd64: \"sha256:([0-9a-f]{64})\"\}\$#\1 \2#p" tools.yaml)
		read -r version sha <<<"$line"
		case $tool in
		goreleaser) url="https://github.com/goreleaser/goreleaser/releases/download/v$version/goreleaser_Linux_x86_64.tar.gz" ;;
		changie) url="https://github.com/miniscruff/changie/releases/download/v$version/changie_${version}_linux_amd64.tar.gz" ;;
		esac
		curl --fail --silent --show-error --location --retry 3 --output "$work/bin/$tool.tar.gz" "$url" || return 1
		echo "$sha  $work/bin/$tool.tar.gz" | sha256sum --check --quiet || return 1
		tar -xzf "$work/bin/$tool.tar.gz" -C "$work/bin" "$tool" || return 1
		printf -v "${tool}_version" '%s' "$version"
	done
	goroot=$(GOTOOLCHAIN="go$(pin go)" go env GOROOT) || return 1
	goversion=go$(pin go)
	# cp -R, not cp -a: the runner's folder carries an access list that a copy must not keep.
	cp -R "$goroot" "$work/go" && chmod -R go-w "$work/go" || return 1
	goroot=$work/go
	unset GOROOT
	PATH=$goroot/bin:$PATH
	more_tools=$(jq -n --arg bin "$work/bin" --arg npm "$npm" --arg go "$goroot/bin/go" --arg gov "${goversion#go}" \
		--arg changie "$changie_version" --arg goreleaser "$goreleaser_version" '{
		"go@\($gov)": $go,
		"changie@\($changie)": "\($bin)/changie",
		"goreleaser@\($goreleaser)": "\($bin)/goreleaser",
		"dependency-cruiser@18.9.0": "\($npm)/depcruise",
		"spectral@6.17.1": "\($npm)/spectral",
		"html-validate@11.29.0": "\($npm)/html-validate",
		"stylelint@18.2.0": "\($npm)/stylelint"}')
}

# wire <folder>: the lines check says are missing, taken from its own words: each config's extends line, and each CI
# step, as the last step of a job of its own directly after check.
wire() {
	local config preset command n=0
	judged "$1"
	jq -r '.findings[] | select(.kind == "wiring-missing") | .msg' "$work/check.json" |
		sed -n -E 's#.*; add ([^ ]+) to ([^ ]+) at /extends.*#\1 \2#p' >"$work/extends"
	while read -r preset config; do
		# A config that is there already is left as it is, and check says again what it lacks.
		[ -e "$1/$config" ] || jq -n --arg preset "$preset" '{extends: $preset}' >"$1/$config"
	done <"$work/extends"
	committed "$1" configs
	git -C "$1" branch -f base
	judged "$1"
	steps_wanted >"$work/steps-wanted"
	while read -r command; do
		n=$((n + 1))
		printf '  wired-%s:\n    runs-on: ubuntu-latest\n    steps:\n      - run: %s\n      - run: %s\n' "$n" "$(check_line)" "$command"
	done <"$work/steps-wanted" >>"$1/.github/workflows/ci.yml"
	committed "$1" steps
	git -C "$1" branch -f base
}

# steps_wanted: the commands the last check says no step of CI runs.
steps_wanted() {
	jq -r '.findings[] | select(.kind == "not-judged") | .msg' "$work/check.json" |
		grep -o -E 'no CI step runs "[^"]+"' | sed -E 's/^no CI step runs "(.*)"$/\1/' | LC_ALL=C sort -u || true
}

# sample_places <parts>: the places the ast-grep rules of those parts wait for, named as a project of those parts
# would name them; nothing for parts that wait for none. Until each is named, check ends not ready.
sample_places() {
	# internal/core/ too: the pair of the rulebook's own ESLint checker sits there, and it is red only in a core.
	local layers='"layers":{"core":["src/core/**","internal/core/**"],"domain":["src/domain/**"]}'
	local manifests='"manifests":["package.json"],"installed-manifests":".gragas/made/manifests/"'
	case ,$1, in
	*,react,*) echo '{"views":["src/views/**"],"routes":["src/routes/**"],'"$layers,$manifests"'}' ;;
	*,astro,*) echo '{"views":["src/pages/**"],'"$layers,$manifests"'}' ;;
	*,service,*) echo '{"event-readers":["src/consumers/**"],"outbound-consumers":["src/outbound/**"],'"$layers,$manifests"'}' ;;
	*,cli,*) echo '{"rendering":["internal/ui/**"],"number-views":["internal/views/**"],"layers":{"core":["internal/core/**"],"domain":["internal/model/**"]},'"$manifests"'}' ;;
	esac
}

# script_folders <folder>: the project's checks file names scripts as the folder of its scripts, so that
# gates.shared.8 is judged. Whatever else the file holds is kept.
script_folders() {
	local file=$1/.gragas/checks.json had='{"checks":[],"format":1}'
	[ ! -f "$file" ] || had=$(cat "$file")
	# gragas reads its checks file as one canonical line of JSON.
	jq -cS '.check_folders = ["scripts"]' <<<"$had" >"$file"
}

# made_manifests <folder>: the step the project-config checker's README gives a project's CI, run as it stands there.
made_manifests() {
	sed -n '/^```sh$/,/^```$/{/^```/!p;}' checkers/project-config/README.md >"$work/made-manifests.sh"
	[ -s "$work/made-manifests.sh" ] || { echo "::error::checkers/project-config/README.md shows no step"; return 1; }
	(cd "$1" && sh -eu "$work/made-manifests.sh")
}

# tests_step <folder> <command>: a job of the project's CI that runs its tests, in the form wire gives its jobs.
tests_step() {
	printf '  tests:\n    runs-on: ubuntu-latest\n    steps:\n      - run: %s\n      - run: %s\n' "$(check_line)" "$2" >>"$1/.github/workflows/ci.yml"
	committed "$1" tests
	git -C "$1" branch -f base
}

# sample <name> <ts|go> <parts> <kinds> [<sample>]: the sample of that name, or the fifth word's, copied out under the
# name, set up as a user would, its good state marked base.
# let_down <folder> <part>: the levels a sample's pin lowers, each for a rule an npm project cannot be held to
# whole, with the reason. No rule a row of rulebook-checks stands on is among them. The level is report and not
# warn: a must rule in force that is weaker than the rulebook's is a finding of gragas check, and at report is not.
let_down() {
	local rule
	jq --arg part "$2" '
		def line($rule; $why): {for: ("rule:" + $rule), is: "report", reason: $why};
		.level += (if $part == "ts" then [line("ts.lint-config.9"; "An npm project: part of the rule reads pnpm-lock.yaml. This lowers the exact-version check too, which an npm project could be held to.")] else [] end)
			+ [("supply.licences.1", "supply.licences.2") as $rule | line($rule; "An npm project: the check reads the project\u0027s own pnpm-lock.yaml, which it has not.")]
	' "$1/.gragas/pin.json" >"$work/let-down.json"
	cp "$work/let-down.json" "$1/.gragas/pin.json"
	gg "$1" preset --apply
}

# licence_lists <folder>: the licence lists, by the made_by lines of the licence rules, from a throwaway copy
# beside the sample whose lock the pinned pnpm writes from npm's. The JSON alone goes into the sample.
licence_lists() {
	local copy=$1-licences pnpm=$PWD/held/pnpm/node_modules/@pnpm/exe.linux-x64/pnpm
	[ -x "$pnpm" ] || npm --prefix held/pnpm ci --ignore-scripts --no-audit --no-fund
	cp -r "$1" "$copy"
	(cd "$copy" && "$pnpm" import && "$pnpm" install --ignore-scripts &&
		"$pnpm" licenses list --json >all.json && "$pnpm" licenses list --json --prod >prod.json)
	mkdir -p "$1/.gragas/made"
	cp "$copy/all.json" "$copy/prod.json" "$1/"
	cp "$copy/all.json" "$1/.gragas/made/licences-all.json"
	cp "$copy/prod.json" "$1/.gragas/made/licences-prod.json"
}

sample() {
	local folder=$work/$1 part=$2 places
	cp -r ".github/ci/samples/${5:-$1}" "$folder"
	git -C "$folder" init -q -b main
	printf 'node_modules/\n.gragas/made/\nall.json\nprod.json\n' >"$folder/.gitignore"
	committed "$folder" sample
	local words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
		${hash:+--content-hash} ${hash:+"$hash"} --tags "part:${3//,/,part:},kind:${4//,/,kind:}" --publisher birdtable)
	if [ "$part" = ts ]; then
		release_package "$folder"
		words+=(--installed gragas-rules)
	elif [ -n "${more_tools:-}" ]; then
		# A Go project too installs the package: the rulebook's own checker is read from it, by its CI step.
		release_package "$folder"
	fi
	approve_release "$folder" "${words[@]}"
	gg "$folder" init "${words[@]}" --apply || { release_differs "$folder" "$from" "v$version"; return 1; }
	gg "$folder" fetch --apply
	if [ "$part" = ts ]; then eslint_package "$folder"; fi
	case ,$3, in
	*,react,*) react_package "$folder" ;;
	*,astro,*) (cd "$folder" && npm install --save-exact --legacy-peer-deps --ignore-scripts --no-audit --no-fund astro@7.5.1) ;;
	esac
	# shellcheck disable=SC2086
	add_plugins "$folder" $locked
	# samples.sh judges a whole check, so it names every place; pairs-tools.sh takes the linter files as before.
	if [ -n "${every_place:-}" ]; then
		places=$(sample_places "$3")
		[ -z "$places" ] || name_places "$folder" "$places"
		let_down "$folder" "$part"
	else
		# The two places React's ast-grep rules wait for, the core's folder, which the ESLint rule of the rulebook's
		# own checker waits for (its pair sits under internal/core/), and the one of the cli's terminal questions.
		case ,$3, in *,react,*) name_places "$folder" '{"views":["src/views/**"],"routes":["src/routes/**"],"layers":{"core":["internal/core/**"]},"rendering":["internal/ui/**"]}' ;; esac
	fi
	configure "$folder" "$part"
	[ -z "${every_place:-}" ] || script_folders "$folder"
	[ ! -d "$folder/node_modules" ] || made_manifests "$folder"
	[ -z "${every_place:-}" ] || [ ! -d "$folder/node_modules" ] || licence_lists "$folder"
	case ,$3, in *,react,*)
		echo '{"extends":"./.gragas/presets/tsc/tsconfig.json","compilerOptions":{"jsx":"react-jsx"},"include":["src"]}' >"$folder/tsconfig.json"
		;;
	esac
	[ "$part" != go ] || exempt_tiers "$folder"
	committed "$folder" good
	git -C "$folder" branch -f base
	# Where more_programs ran, as in samples.sh: the config lines and CI steps those programs' rules ask for.
	[ -z "${more_tools:-}" ] || wire "$folder"
	if [ -n "${every_place:-}" ]; then
		if [ "$part" = go ]; then tests_step "$folder" "go test -count=1 ./..."; else tests_step "$folder" "npx --no-install vitest run"; fi
	fi
}
