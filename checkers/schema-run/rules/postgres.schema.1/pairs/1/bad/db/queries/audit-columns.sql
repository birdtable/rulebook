-- A table without created_at and updated_at, each a timestamptz that is never empty.
select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and (
    select count(*) from pg_attribute a where a.attrelid = c.oid and not a.attisdropped and a.attnotnull
      and a.attname in ('created_at', 'updated_at') and a.atttypid = 'timestamptz'::regtype
  ) < 2;
