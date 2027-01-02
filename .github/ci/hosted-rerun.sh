#!/usr/bin/env bash
# Writes one rule with the pinned gragas, takes it to trial, validates the book and proves the rule's pair. No
# step stops the next: every fault is printed at the end, and the book's change is printed as a patch of a green
# run alone. By a push of one trial branch alone, never landed; it pushes nothing.
# usage: bash .github/ci/hosted-rerun.sh, from the repository's root, after .github/ci/prepare.sh
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-rerun.sh

failed=()
source='squawk-docs-robust-statements'
statement='Write each migration so that it can run again after a run that stopped part way.'
echo '=== the rule'
gragas rule new --concern postgres.migrations --statement "$statement" --strength should --source "$source" --apply ||
	failed+=("rule new")
id=$(node .github/ci/hosted-rerun.mjs "$statement") || failed+=("hosted-rerun.mjs")
echo "new rule: $id"
gragas validate --apply || failed+=("validate --apply")

echo '=== to trial'
slug="decide-trial-${id//./-}"
# The row of the decision the promotion names, in the form the book's other rows have.
jq -cnS --arg id "$id" --arg slug "$slug" --arg source "$source" '{cited_bindings: [], cited_rules: [$id],
	cited_sources: [$source], decided_on: "2027-01-02", decision_id: $slug, position: null, rejected: [],
	text: "\($id) is held on trial, so that projects meet it as a warning before it is in force.",
	title: "\($id) enters trial", who: "hand edit"}' >>rulebook/decisions.jsonl
gragas rule promote "$id" --decision "$slug" --apply || failed+=("promote")
echo '=== gragas validate'
gragas validate || failed+=("validate")

echo '=== the change to the book'
git add -A
git diff --cached --stat
git diff --cached --binary >"$RUNNER_TEMP/book.patch"
base=$(git rev-parse HEAD)
git commit -q -m 'the book after the rule is written, on this runner alone' || failed+=("commit")

. .github/ci/pins.sh
. .github/ci/prove.sh
provable() { bound "$1" '.status == "active" or .status == "trial"' | cut -d' ' -f1 | { grep -x -F "$id" || true; } | LC_ALL=C sort -u; }
deal() { provable "$1"; }

echo '=== prove conftest'
git checkout -q -- .
git clean -fdqx
set +e
(
	set -e
	work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
	release_tool "$work" conftest 'https://github.com/open-policy-agent/conftest/releases/download/v{v}/conftest_{v}_Linux_x86_64.tar.gz'
	prove_tool conftest
)
code=$?
set -e
[ "$code" = 0 ] || failed+=("prove conftest")

# Made-up projects, run by the line the plugin gives. Unmarked: green with a bad migration. Marked: red at each
# bad file and at no other. With no .sql file and no mark: green.
sample() (
	set -euo pipefail
	. .github/ci/gragas-project.sh
	work=$(mktemp -d "${RUNNER_TEMP:?}/rerun.XXXXXX")
	root=$PWD
	build_gragas "$(sed -n -E 's#^gragas: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)"
	source=$work/build/source
	rulebook_source
	engine=v$(jq -er .min_engine "$work/rulebook/rulebook.json")
	stamped "$work/stamped/gragas" ""
	gragas=$work/stamped/gragas
	fetch_tools

	# project <folder>: a project at its first commit, with the Conftest plugin.
	project() {
		git -C "$1" init -q -b main
		committed "$1" made-up
		words=(--kind project --rulebook gragas-rules --from "$from" --version "$version"
			${hash:+--content-hash} ${hash:+"$hash"} --tags part:code,part:gates,part:postgres,kind:service --publisher birdtable)
		approve_release "$1" "${words[@]}"
		gg "$1" init "${words[@]}" --apply || { release_differs "$1" "$from" "v$version"; exit 1; }
		gg "$1" fetch --apply
		add_plugins "$1" conftest
	}
	# judged <folder> <name>: the placed line, its words kept. A project the rule does not bind may have no line.
	judged() {
		committed "$1" "$2"
		git -C "$1" branch -f base
		code=0
		if [ -f "$1/.gragas/presets/conftest/run.sh" ]; then
			(cd "$1" && sh .gragas/presets/conftest/run.sh) >"$work/$2.out" 2>&1 || code=$?
		else
			echo 'no Conftest line is placed' >"$work/$2.out"
		fi
		echo "=== $2: ended $code"
		cat "$work/$2.out"
	}
	green() {
		if grep -qF "$id:" "$work/$1.out"; then echo "::error::$id judged $1" >&2; exit 1; fi
		[ "$code" = 0 ] || { echo "::error::$1 is red" >&2; exit 1; }
	}

	none=$work/no-sql
	mkdir -p "$none"
	echo '# made up' >"$none/README.md"
	project "$none"
	judged "$none" no-sql
	green no-sql

	folder=$work/project
	mkdir -p "$folder/migrations"
	write() { printf '%s\n' "$2" >"$folder/migrations/$1.sql"; }
	write constraint 'ALTER TABLE t ADD CONSTRAINT c CHECK (a = 1);'
	write column 'ALTER TABLE t ADD COLUMN x text;'
	write index 'CREATE UNIQUE INDEX i ON t (a);'
	write comment "$(printf '%s\n%s' "-- SELECT 1 FROM pg_constraint WHERE conname = 'c'" 'ALTER TABLE t ADD CONSTRAINT c CHECK (a = 1);')"
	write block 'DO $$ BEGIN ALTER TABLE t ADD COLUMN y int; END $$;'
	write dropped "$(printf '%s\n%s' 'ALTER TABLE t DROP CONSTRAINT IF EXISTS d;' 'ALTER TABLE t ADD CONSTRAINT d CHECK (a = 1);')"
	write asked "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'e') THEN ALTER TABLE t ADD CONSTRAINT e CHECK (a = 1); END IF; END \$\$;"
	write guarded 'ALTER TABLE t ADD COLUMN IF NOT EXISTS x text; CREATE INDEX IF NOT EXISTS i ON t (a);'
	project "$folder"
	judged "$folder" unmarked
	green unmarked

	jq -cS '.tags += ["mark:rerunnable-migrations"]' "$folder/.gragas/pin.json" >"$work/pin.json"
	cp "$work/pin.json" "$folder/.gragas/pin.json"
	gg "$folder" preset --apply
	judged "$folder" marked
	for name in constraint column index comment block; do
		grep -F "$id: " "$work/marked.out" | grep -qF "migrations/$name.sql:" || { echo "::error::$id did not find $name.sql" >&2; exit 1; }
	done
	for name in dropped asked guarded; do
		if grep -F "$id: " "$work/marked.out" | grep -qF "migrations/$name.sql:"; then echo "::error::$id refused $name.sql" >&2; exit 1; fi
	done
	[ "$code" != 0 ] || { echo '::error::the marked project is green' >&2; exit 1; }
)

echo '=== sample'
git checkout -q -- .
git clean -fdqx
set +e
(set -e; sample)
code=$?
set -e
[ "$code" = 0 ] || failed+=("sample")

[ "${#failed[@]}" = 0 ] || { printf '::error::failed: %s\n' "${failed[@]}"; exit 1; }
echo "== patch of $base, sha256 $(sha256sum "$RUNNER_TEMP/book.patch" | cut -d' ' -f1)"
echo '== patch, gzip and base64'
gzip -9 -n -c "$RUNNER_TEMP/book.patch" | base64 -w 100
echo '== end of patch'
