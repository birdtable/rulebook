create table parcel (
    id bigint generated always as identity primary key,
    label text not null,
    status text not null check (status in ('held', 'sent')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
