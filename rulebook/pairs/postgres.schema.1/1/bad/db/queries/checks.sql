-- A check constraint never validated, and a text column named as a status or a state that no check holds.
select (
  select count(*) from pg_constraint k join pg_namespace n on n.oid = k.connamespace
    where k.contype = 'c' and not k.convalidated and n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
) + (
  select count(*) from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and a.attnum > 0 and not a.attisdropped
    and a.attname ~ '(^|_)(status|state)$' and a.atttypid in ('text'::regtype, 'varchar'::regtype)
    and not exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'c' and a.attnum = any (k.conkey))
);
