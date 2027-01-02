-- A table with one of the two.
create table thing (id bigint primary key, created_at timestamptz not null default now());
