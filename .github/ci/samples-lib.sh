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

# sample <name> <ts|go> <parts> <kinds> [<sample>]: the sample of that name, or the fifth word's, copied out under the
# name, set up as a user would, its good state marked base.
sample() {
	local folder=$work/$1 part=$2
	cp -r ".github/ci/samples/${5:-$1}" "$folder"
	git -C "$folder" init -q -b main
	printf 'node_modules/\n' >"$folder/.gitignore"
	committed "$folder" sample
	local words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
		${hash:+--content-hash} ${hash:+"$hash"} --tags "part:${3//,/,part:},kind:${4//,/,kind:}" --publisher birdtable)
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
	case ,$3, in *,react,*) name_places "$folder" ;; esac
	configure "$folder" "$part"
	case ,$3, in *,react,*)
		echo '{"extends":"./.gragas/presets/tsc/tsconfig.json","compilerOptions":{"jsx":"react-jsx"},"include":["src"]}' >"$folder/tsconfig.json"
		;;
	esac
	[ "$part" != go ] || exempt_tiers "$folder"
	committed "$folder" good
	git -C "$folder" branch -f base
}
