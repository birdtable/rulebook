# sql-files

Reads a project's `.sql` files at the place each entry's `files` names.

- `migrations`: an expand migration says when the old column or table goes (`-- contract-by: YYYY-MM-DD column
  <table>.<column>`, or `table <name>`) and who is alive during the deploy (`-- readers:`), and past that date a later
  migration has dropped it.
- `schema`: every table of a SQLite schema is `STRICT`.
- `append-only`: each table named in the file at the place `appendOnly` (one a line) is made with a trigger before
  `UPDATE` and before `DELETE`. That the trigger raises, a later `DROP TRIGGER`, `TRUNCATE` and grants are not read.
- `kept-schemas`: no statement names `<schema>.` for a schema listed in the file at the place `keptSchemas`, such as a
  library's own or another service's. A table named with no schema passes.
- `extensions`: no `CREATE EXTENSION`, `CREATE FOREIGN DATA WRAPPER`, `CREATE SERVER` or `dblink` call.

Against the merge base:

- `landed`: a migration of the base is changed or gone. A Flyway `R__` file may change, a down file may go.
- `numbers`: a new migration has the number another of its folder has.
- `on-delete`: a new migration has `REFERENCES` with no `ON DELETE`.
- `down`: a new migration is a down migration.
- `planned`: a new migration drops a table, column, schema or database, truncates, or gives a column a new type (with MySQL's `MODIFY` or `CHANGE` too, whatever else they change), and
  no file at the place `plans` that this change writes or changes names the migration's file. That the plan says how to
  recover is not read. The plan is matched by the file's name anywhere in its text: `12_drop.sql` also covers
  `2_drop.sql`, and where every migration is named `migration.sql`, one plan naming it covers all of the change. A `DELETE` of rows passes, and a drop of a table the same migration made is reported.

Not read: SQL inside a string or a dollar-quoted body, the checksum a migration runner keeps, and whether the
replayed migrations equal the schema file.
