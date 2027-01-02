create table note (
  id bigint generated always as identity primary key,
  customer_id bigint references customer,
  supplier_id bigint references supplier,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(customer_id, supplier_id) = 1)
);
comment on column note.customer_id is 'Set when the note is about a customer';
comment on column note.supplier_id is 'Set when the note is about a supplier';
