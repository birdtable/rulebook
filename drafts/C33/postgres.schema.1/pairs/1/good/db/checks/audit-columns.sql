-- audit-columns: a table where created_at or updated_at is missing or may be null. Every row is a fault.
select c.relname as table_name, w.column_name
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
cross join (values ('created_at'), ('updated_at')) as w (column_name)
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and not exists (
    select 1 from pg_catalog.pg_attribute a
    where a.attrelid = c.oid and a.attname = w.column_name and a.attnotnull and a.attnum > 0 and not a.attisdropped
  );
