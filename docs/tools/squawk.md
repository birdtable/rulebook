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

Six more are bound to `postgres.migrations.2`. No preset holds them while that rule is proposed. Squawk has
no warning level, so they fail the run while it is on trial too. A step that has its written plan takes an exemption
whose reason names the plan.

| Squawk rule | What it reports |
|---|---|
| `ban-drop-table` | A dropped table. |
| `ban-drop-column` | A dropped column. |
| `changing-column-type` | A changed column type. |
| `ban-truncate-cascade` | A `TRUNCATE` with `CASCADE`. |
| `ban-drop-database` | A dropped database. |
| `ban-drop-schema` | A dropped schema. |

## What no rule here holds

`postgres.migrations.6` also asks that the lock timeout is read back before the step runs. Squawk reads the SQL and
not the database, so the migration's runner has to do that.

`postgres.migrations.2` asks for a written plan. Squawk reports the step and not whether a plan was written.
A `-- squawk-ignore` comment that names the rule lifts a step, and Squawk asks it for no reason.

A drop or a rename inside a `DO` block or a function body is not reported: Squawk does not read those bodies.
