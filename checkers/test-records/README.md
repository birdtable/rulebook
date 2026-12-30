# test-records

The writers of recorded runs gragas judges. Each runs in a project's CI, writes what it read as
`.gragas/runs/<name>/record.jsonl` with its `run.json`, and judges nothing.

| Writer | Rule | Run as |
|---|---|---|
| `cmd/parity` | gates.shared.9 | `parity <table> <plants folder> <old check> <new check>` |
| `cmd/module-suite` | go.style.6, tests.isolation.13 | `module-suite <config.json>` |
| `cmd/fixtures` | tests.doubles.6 | `fixtures <config.json>` |
| `cmd/tier-times` | tests.measures.1 | `tier-times <config.json>` |
| `cmd/edit-lint` | ts.lint-config.4 | `edit-lint <config.json>` |
| `cmd/ladder` | tests.admission.1 | `ladder <config.json>` |
| `cmd/test-report` | tests.measures.4 | `test-report <config.json>` |
| `cmd/tier-run` | gates.command.4 | `tier-run <config.json>` |
| `cmd/planner-cases` | gates.command.5 | `planner-cases <config.json>` |
| `cmd/selection` | tests.selection.2 | `selection <config.json>` |
| `cmd/run-once` | tests.selection.7 | `run-once <runs.jsonl>` |
| `cmd/skips` | tests.selection.9 | `skips <skips.jsonl>` |
| `cmd/oracle` | tests.selection.10 | `oracle <judged.json> <selector file> [<selector file>...]` |
| `cmd/release-full` | tests.selection.12 | `release-full <releases.jsonl>` |
| `cmd/release-verdict` | tests.selection.13 | `release-verdict <release.json> <verdict.json> [<plan file>]` |
| `cmd/journal-prefix` | daemon.logging.2 | `journal-prefix <program> [<argument>...]` |
| `cmd/revert` | daemon.lifecycle.1 | `revert <config.json>` |
| `cmd/orphans` | daemon.lifecycle.6 | `orphans <config.json>` |
| `cmd/believes-nobody` | daemon.access.9 | `believes-nobody <config.json>` |
| `cmd/provider-number` | daemon.lifecycle.7 | `provider-number <config.json>` |
| `cmd/notify-on-change` | daemon.notify.2 | `notify-on-change <setting.json> <passes.jsonl>` |
| `cmd/keyed-replay` | daemon.resilience.4 | `keyed-replay <config.json>` |
| `cmd/unserved-route` | daemon.access.10 | `unserved-route <config.json>` |
| `cmd/setting-observed` | gates.plants.11 | `setting-observed <config.json>` |
| `cmd/catalogue-regenerated` | service.authz.2 | `catalogue-regenerated <config.json>` |
| `cmd/hidden-refused` | service.authz.4 | `hidden-refused <config.json>` |
| `cmd/unvouched-refused` | service.authz.8 | `unvouched-refused <config.json>` |
| `cmd/identity-at-the-edge` | service.authz.15 | `identity-at-the-edge <config.json>` |
| `cmd/hidden-stays-hidden` | service.authz.14 | `hidden-stays-hidden <config.json>` |
| `cmd/declared-status` | service.contract.6 | `declared-status <config.json>` |
| `cmd/liveness-apart` | service.health.1 | `liveness-apart <config.json>` |
| `cmd/twice-delivered` | service.consumers.1 | `twice-delivered <config.json>` |

Each command's comment says what its arguments are. On GitHub Actions the job passes
`RECORD_JOB: ${{ job.check_run_id }}`: a writer that lacks it makes no record. A writer that cannot make a record
ends with 2.
