create table note (
  id bigint generated always as identity primary key,
  owner_kind text not null,
  owner_id bigint not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
