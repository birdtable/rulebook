# shellcheck shell=bash
# What the two jobs of this trial branch share. Each command file writes with the pinned gragas. Sourced from the
# repository's root, on a hosted runner alone.
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }
[ -z "$(git status --porcelain)" ]
sha256sum -c .github/ci/hosted/SUMS
names="naming-and-cycles append-put bridge harness module-names dom-shim"
failed=()
# each <add|promote>: every command file, and not one of them stops the next. What a good one wrote is committed on this
# runner alone; what a red one half wrote is thrown away.
each() {
	local name
	for name in $names; do
		echo "=== $1 $name"
		if bash ".github/ci/hosted/$name.sh" "$1" && gragas validate; then
			git add -A
			git commit -q --allow-empty -m "$1 $name, on this runner alone"
		else
			echo "::error::red: $1 $name"
			failed+=("$1:$name")
			git checkout -q -- .
			git clean -fdqx
		fi
	done
}
