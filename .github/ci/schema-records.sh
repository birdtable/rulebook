#!/usr/bin/env bash
# Makes the recorded runs of the schema writer's example pair against a real Postgres, and holds what each side's
# queries counted to what the example is built to show. The server is a container that publishes no port and takes no
# secret. The records are written to $RUNNER_TEMP/records. A throwaway workflow on a
# trial branch runs it: the tree that is released holds none. On a hosted runner alone.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "schema-records: runs on a hosted runner alone" >&2; exit 2; }
image=postgres@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325 # 17-alpine
writer=checkers/schema-run
pair=$writer/rules/postgres.schema.1/pairs/1
out=$RUNNER_TEMP/records/postgres.schema.1/pairs/1
name=schema-records
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT

docker run -d --name "$name" -e POSTGRES_HOST_AUTH_METHOD=trust "$image" >/dev/null
tries=0
# Over TCP: the server that initialises the folder listens on the socket alone and is stopped again.
until docker exec "$name" pg_isready -q -h 127.0.0.1 -U postgres; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { echo "schema-records: postgres did not start" >&2; exit 1; }
  sleep 1
done
docker cp "$writer/." "$name:/writer"

failed=0
for side in good bad; do
  docker cp "$pair/$side/." "$name:/$side"
  docker exec -w "/$side" -e PGHOST=127.0.0.1 -e PGUSER=postgres -e SCHEMA_RUN_COMMIT="$GITHUB_SHA" \
    -e GITHUB_ACTIONS -e GITHUB_RUN_ID -e GITHUB_RUN_ATTEMPT -e SCHEMA_RUN_JOB -e GITHUB_WORKFLOW_REF "$name" sh -c '
      mkdir -p db/planted && cp /writer/planted/*.sql db/planted/
      printf "#!/bin/sh\nexec sh /writer/schema-run.sh \"\$@\"\n" >/usr/local/bin/schema-run
      chmod +x /usr/local/bin/schema-run
      schema-run db/migrations db/queries db/planted'
  mkdir -p "$out/$side/.gragas"
  docker cp "$name:/$side/.gragas/runs" "$out/$side/.gragas/runs"
  record=$out/$side/.gragas/runs/schema/record.jsonl
  cat "$record"
  got=$(sed -n 's/.*"query":"\([a-z-]*\)".*"rows":\([0-9]*\),.*/\1=\2/p' "$record" | tr '\n' ' ')
  case $side in
    good) want='names=0 checks=0 mandatory-columns=0 primary-keys=0 references=0 audit-columns=0 one-of-several-kinds=0 ' ;;
    bad) want='names=0 checks=0 mandatory-columns=0 primary-keys=0 references=1 audit-columns=0 one-of-several-kinds=1 ' ;;
  esac
  if [ "$got" != "$want" ]; then
    echo "::error::$side counted $got, and the example is built to count $want"
    failed=1
  fi
  if grep -q '"planted":0}' "$record"; then
    echo "::error::$side: a query did not find its planted fault"
    failed=1
  fi
done
exit "$failed"
