# shellcheck shell=bash
# What the two jobs of this trial branch share. Each command file writes with the pinned gragas. Sourced from the
# repository's root, on a hosted runner alone.
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes the book and runs on a hosted runner alone.' >&2; exit 1; }
[ -z "$(git status --porcelain)" ]
sha256sum -c .github/ci/hosted/SUMS
names="naming-and-cycles append-put bridge harness module-names dom-shim"
add_all() {
	local name
	for name in $names; do echo "=== add $name" && bash ".github/ci/hosted/$name.sh" add; done
}
promote_all() {
	local name
	for name in $names; do echo "=== promote $name" && bash ".github/ci/hosted/$name.sh" promote; done
}
