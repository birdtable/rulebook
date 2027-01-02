-- A reference written as a kind and an id: x_kind or x_type beside x_id.
select count(*) from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and a.attnum > 0 and not a.attisdropped and a.attname ~ '_(kind|type)$'
    and exists (select 1 from pg_attribute i where i.attrelid = c.oid and not i.attisdropped
      and i.attname = regexp_replace(a.attname, '_(kind|type)$', '_id'));
