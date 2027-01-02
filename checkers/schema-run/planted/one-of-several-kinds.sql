-- An owner as a kind and an id.
create table thing (id bigint primary key, owner_kind text not null, owner_id bigint not null);
