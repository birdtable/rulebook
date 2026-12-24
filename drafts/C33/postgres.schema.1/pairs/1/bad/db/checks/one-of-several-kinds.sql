-- one-of-several-kinds: a kind column beside an id column of the same stem, which no foreign key can hold. Every row is a fault.
select c.relname as table_name, a.attname as kind_column, i.attname as id_column
from pg_catalog.pg_attribute a
join pg_catalog.pg_class c on c.oid = a.attrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
join pg_catalog.pg_attribute i on i.attrelid = c.oid and i.attnum > 0 and not i.attisdropped
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and a.attnum > 0 and not a.attisdropped
  and a.attname ~ '_(kind|type)$'
  and i.attname = regexp_replace(a.attname, '_(kind|type)$', '') || '_id';
