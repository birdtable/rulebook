-- A table, view, index, sequence, column or constraint whose name is not lower snake case.
select count(*) from (
  select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
  union all
  select a.attname from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and a.attnum > 0 and not a.attisdropped
  union all
  select k.conname from pg_constraint k join pg_namespace n on n.oid = k.connamespace
    where n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
) named where name !~ '^[a-z][a-z0-9_]*$';
