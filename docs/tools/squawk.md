# Squawk

The rulebook's bindings name Squawk rules, and the preset is the Squawk config written from them. It takes Squawk
2.75.0. No preset file is here yet.

## Rules

These four are bound to `postgres.migrations.6`, and Squawk runs each by default.

| Squawk rule | What it reports |
|---|---|
| `require-concurrent-index-creation` | An index built without `CONCURRENTLY`. |
| `constraint-missing-not-valid` | A constraint added without `NOT VALID`, so it is checked under the lock. |
| `adding-foreign-key-constraint` | A foreign key added without `NOT VALID`. |
| `require-lock-timeout` | A statement that takes a lock with no lock timeout set before it. |

Four more are bound to `postgres.migrations.2`, as warnings. That rule is proposed, so no preset holds an entry
for it.

| Squawk rule | What it reports |
|---|---|
| `ban-drop-table` | A dropped table. |
| `ban-drop-column` | A dropped column. |
| `changing-column-type` | A changed column type. |
| `ban-truncate-cascade` | A `TRUNCATE` with `CASCADE`. |

## What no rule here holds

`postgres.migrations.6` also asks that the lock timeout is read back before the step runs. Squawk reads the SQL and
not the database, so the migration's runner has to do that.
