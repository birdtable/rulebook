create table depot (
    id bigint generated always as identity primary key,
    parcel_id bigint not null references parcel (id),
    label text not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
