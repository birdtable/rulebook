# schema-run

Writes the recorded run that `postgres.schema.1` is judged by. It judges nothing: `gragas` does, from the record.

```
schema-run <migrations folder> <queries folder> <planted folder>
```

It creates an empty database, replays `<migrations folder>/*.sql` in the order of their names, asks each query of the
live schema, and asks it again on a database that holds only the planted fault. It writes `.gragas/runs/schema/`.
The server and the login are libpq's (`PGHOST`, `PGUSER` and the rest). Point it at a throwaway server.
On GitHub Actions the job passes `SCHEMA_RUN_JOB: ${{ job.check_run_id }}`; without it the writer stops.

`queries/` and `planted/` are samples. A project keeps its own copies, tracked, and names the query files and its
migrations in the line for the rule in `.gragas/checks.json`. A query answers one number: the faults it finds.
The samples take a `*_id` column to be a reference and a nullable column to need a comment. A project that does
otherwise changes its copy.

`rules/` holds the binding and the example pair.
