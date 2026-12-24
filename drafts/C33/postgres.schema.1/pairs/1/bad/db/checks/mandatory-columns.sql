-- mandatory-columns: a table with no column id. Every row is a fault.
select c.relname as table_name
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and not exists (
    select 1 from pg_catalog.pg_attribute a
    where a.attrelid = c.oid and a.attname = 'id' and a.attnum > 0 and not a.attisdropped
  );
