# test-records

The writers of recorded runs gragas judges. Each runs in a project's CI, writes what it read as
`.gragas/runs/<name>/record.jsonl` with its `run.json`, and judges nothing.

| Writer | Rule | Run as |
|---|---|---|
| `cmd/parity` | gates.shared.9 | `parity <table> <plants folder> <old check> <new check>` |
| `cmd/tier-times` | tests.measures.1 | `tier-times <config.json>` |

Each command's comment says what its arguments are. On GitHub Actions the job passes
`RECORD_JOB: ${{ job.check_run_id }}`: a writer that lacks it makes no record. A writer that cannot make a record
ends with 2.
