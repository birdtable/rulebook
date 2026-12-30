#!/bin/sh
# Replays a project's migrations on an empty Postgres database, asks the seven queries of the live schema and writes
# the recorded run that postgres.schema.1 is judged by. It judges nothing: faults the queries find are numbers in the
# record. It creates databases of its own, named schema_run_*, and drops them; the server and the login are libpq's
# (PGHOST, PGPORT, PGUSER, PGPASSWORD). Point it at a throwaway server, never at one that holds data.
#
#   schema-run <migrations folder> <queries folder> <planted folder>
#
# On GitHub Actions, SCHEMA_RUN_JOB is the job's check run number, `${{ job.check_run_id }}`: the record names the
# job by it, never by its shown name.
#
# Migrations are <folder>/*.sql in the order of their names. Run from the repository's root.
set -eu
export LC_ALL=C
version=1.0.0
[ $# -eq 3 ] || { echo "usage: schema-run <migrations> <queries> <planted>" >&2; exit 2; }
queries="names checks mandatory-columns primary-keys references audit-columns one-of-several-kinds"
for word in "$@"; do
  case $word in *[!A-Za-z0-9._/-]* | '') echo "schema-run: a folder is letters, digits and . _ / -" >&2; exit 2 ;; esac
done
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  case ${SCHEMA_RUN_JOB:-} in '' | *[!0-9]*) echo "schema-run: SCHEMA_RUN_JOB is the job's check run number" >&2; exit 2 ;; esac
fi

commit=${SCHEMA_RUN_COMMIT:-$(git rev-parse HEAD)}
tree=$(git rev-parse 'HEAD^{tree}' 2>/dev/null) || tree=
began=$(date -u +%Y-%m-%dT%H:%M:%SZ)
out=.gragas/runs/schema
work=$(mktemp -d)
db=schema_run_$$
drop() {
  dropdb --if-exists "$db" >/dev/null 2>&1 || true
  dropdb --if-exists "${db}_plant" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap drop EXIT

# One number from one file, and nothing else: an answer that is no number ends the run.
ask() {
  n=$(psql -X -At -v ON_ERROR_STOP=1 -d "$1" -f "$2")
  case $n in '' | *[!0-9]*) echo "schema-run: $2 did not answer one number" >&2; exit 1 ;; esac
  printf %s "$n"
}
digest() { printf 'sha256:%s' "$(sha256sum "$1" | cut -d' ' -f1)"; }
cat >"$work/tables.sql" <<'SQL'
select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema';
SQL

createdb -T template0 "$db"
items="$work/items"
n=$(ask "$db" "$work/tables.sql")
printf '{"item":"empty","tables":%s}\n' "$n" >"$items"
for file in "$1"/*.sql; do
  case $file in *[!A-Za-z0-9._/-]*) echo "schema-run: a migration's name is letters, digits and . _ -" >&2; exit 2 ;; esac
  psql -X -q -v ON_ERROR_STOP=1 -1 -d "$db" -f "$file" >/dev/null
  sum=$(digest "$file")
  printf '{"item":"migration","path":"%s","file":"%s"}\n' "$file" "$sum" >>"$items"
done
n=$(ask "$db" "$work/tables.sql")
printf '{"item":"replayed","tables":%s}\n' "$n" >>"$items"
for name in $queries; do
  rows=$(ask "$db" "$2/$name.sql")
  # The planted schema holds the one fault and nothing of the project: what the query finds there is the fault.
  createdb -T template0 "${db}_plant"
  psql -X -q -v ON_ERROR_STOP=1 -d "${db}_plant" -f "$3/$name.sql" >/dev/null
  planted=$(ask "${db}_plant" "$2/$name.sql")
  dropdb "${db}_plant"
  sum=$(digest "$2/$name.sql")
  printf '{"item":"query","query":"%s","file":"%s","rows":%s,"planted":%s}\n' "$name" "$sum" "$rows" "$planted" >>"$items"
done

where='{"host":"local"}'
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  # GITHUB_WORKFLOW_REF is <owner>/<repository>/<file>@<ref>: the record takes the file alone.
  workflow=${GITHUB_WORKFLOW_REF#*/*/}
  where=$(printf '{"host":"hosted","workflow":"%s","run":%s,"attempt":%s,"job":"%s"}' \
    "${workflow%@*}" "$GITHUB_RUN_ID" "$GITHUB_RUN_ATTEMPT" "$SCHEMA_RUN_JOB")
fi
count=$(wc -l <"$items" | tr -d ' ')
ended=$(date -u +%Y-%m-%dT%H:%M:%SZ)
rm -rf "$out"
mkdir -p "$out"
{
  printf '{"form":1,"items":%s,"kind":"test","id":"schema","commit":"%s","began":"%s","ended":"%s","result":"pass","where":%s}\n' \
    "$count" "$commit" "$began" "$ended" "$where"
  cat "$items"
} >"$out/record.jsonl"
size=$(wc -c <"$out/record.jsonl" | tr -d ' ')
sum=$(sha256sum "$out/record.jsonl" | cut -d' ' -f1)
{
  printf '{"format":2,'
  [ -z "$tree" ] || printf '"tree":"%s",' "$tree"
  printf '"os":"linux","commands":[{"tool":"schema-run","version":"%s","args":["%s","%s","%s"],"exit":0,"env":{},' \
    "$version" "$1" "$2" "$3"
  printf '"outputs":[{"name":"record.jsonl","size":%s,"sha256":"%s"}]}]}\n' "$size" "$sum"
} >"$out/run.json"
