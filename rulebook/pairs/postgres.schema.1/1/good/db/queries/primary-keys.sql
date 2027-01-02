-- A table with no primary key.
select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and not exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'p');
