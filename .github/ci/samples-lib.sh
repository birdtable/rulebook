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

# sample_places <parts>: the places the ast-grep rules of those parts wait for, named as a project of those parts
# would name them; nothing for parts that wait for none. Until each is named, check ends not ready.
sample_places() {
	local layers='"layers":{"core":["src/core/**"],"domain":["src/domain/**"]}'
	case ,$1, in
	*,react,*) echo '{"views":["src/views/**"],"routes":["src/routes/**"],'"$layers"'}' ;;
	*,astro,*) echo '{"views":["src/pages/**"],'"$layers"'}' ;;
	*,service,*) echo '{"event-readers":["src/consumers/**"],"outbound-consumers":["src/outbound/**"],'"$layers"'}' ;;
	*,cli,*) echo '{"rendering":["internal/ui/**"],"number-views":["internal/views/**"],"layers":{"core":["internal/core/**"],"domain":["internal/model/**"]}}' ;;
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

# sample <name> <ts|go> <parts> <kinds> [<sample>]: the sample of that name, or the fifth word's, copied out under the
# name, set up as a user would, its good state marked base.
. .github/ci/trial-look.sh

sample() {
	local folder=$work/$1 part=$2 places
	cp -r ".github/ci/samples/${5:-$1}" "$folder"
	git -C "$folder" init -q -b main
	printf 'node_modules/\n' >"$folder/.gitignore"
	committed "$folder" sample
	local words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
		${hash:+--content-hash} ${hash:+"$hash"} --tags "part:${3//,/,part:},kind:${4//,/,kind:}" --publisher birdtable)
	if [ "$part" = ts ]; then
		release_package "$folder"
		words+=(--installed gragas-rules)
	fi
	approve_release "$folder" "${words[@]}"
	gg "$folder" init "${words[@]}" --apply || { release_differs "$folder" "$from" "v$version"; return 1; }
	if [ "$part" = ts ]; then trial_look "$1" "after init"; fi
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
		if [ "$part" = ts ]; then trial_look "$1" "after name_places"; fi
	else
		# The two places React's ast-grep rules wait for, the core's folder, which the ESLint rule of the rulebook's
		# own checker waits for (its pair sits under internal/core/), and the one of the cli's terminal questions.
		case ,$3, in *,react,*) name_places "$folder" '{"views":["src/views/**"],"routes":["src/routes/**"],"layers":{"core":["internal/core/**"]},"rendering":["internal/ui/**"]}' ;; esac
	fi
	configure "$folder" "$part"
	[ -z "${every_place:-}" ] || script_folders "$folder"
	case ,$3, in *,react,*)
		echo '{"extends":"./.gragas/presets/tsc/tsconfig.json","compilerOptions":{"jsx":"react-jsx"},"include":["src"]}' >"$folder/tsconfig.json"
		;;
	esac
	[ "$part" != go ] || exempt_tiers "$folder"
	committed "$folder" good
	git -C "$folder" branch -f base
}
