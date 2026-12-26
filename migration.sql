begin;
alter table users add column if not exists verified boolean not null default false, add column if not exists factor text, add column if not exists recovery text, add column if not exists last_step bigint;
alter table spaces add column if not exists revision bigint not null default 0;
alter table spaces add column if not exists draft_key uuid not null default gen_random_uuid(), add column if not exists zone text not null default 'UTC';
create table if not exists mail_codes(digest text primary key, uid uuid references users on delete cascade not null,purpose text not null,expires timestamptz not null default now()+interval '20 minutes',unique(uid,purpose));
create index if not exists items_recent on items(space,created desc);
create index if not exists sessions_owner on sessions(uid);
commit;