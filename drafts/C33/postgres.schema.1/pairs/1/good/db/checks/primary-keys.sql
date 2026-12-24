-- primary-keys: a table with no primary key. Every row is a fault.
select c.relname as table_name
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and not exists (
    select 1 from pg_catalog.pg_constraint k where k.conrelid = c.oid and k.contype = 'p'
  );
