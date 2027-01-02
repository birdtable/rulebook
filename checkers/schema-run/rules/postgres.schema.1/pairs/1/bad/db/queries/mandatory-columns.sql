-- A column that may be empty and has no comment saying what an empty value means.
select count(*) from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and a.attnum > 0 and not a.attisdropped and not a.attnotnull
    and col_description(c.oid, a.attnum) is null;
