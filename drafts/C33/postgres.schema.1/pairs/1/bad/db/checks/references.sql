-- references: a column named as a reference that no foreign key holds. Every row is a fault.
select c.relname as table_name, a.attname as column_name
from pg_catalog.pg_attribute a
join pg_catalog.pg_class c on c.oid = a.attrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and a.attnum > 0 and not a.attisdropped
  and a.attname ~ '_id$'
  and not exists (
    select 1 from pg_catalog.pg_constraint k
    where k.conrelid = c.oid and k.contype = 'f' and a.attnum = any (k.conkey)
  );
