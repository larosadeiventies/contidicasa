-- Conti di casa: tabelle e regole di accesso.
-- 1) Sostituisci le DUE email qui sotto con quelle vostre (le stesse che userete per il login).
-- 2) Supabase > SQL Editor > New query > incolla tutto > Run.

create table if not exists public.members (email text primary key);
insert into public.members (email) values (lower('EMAIL_MARCO@esempio.it')), (lower('EMAIL_ELISA@esempio.it'))
on conflict do nothing;
alter table public.members enable row level security;   -- nessuna policy: la lista non e' leggibile dall'esterno

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where email = lower(auth.jwt() ->> 'email'))
$$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

create table if not exists public.items (
  kind text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text,
  primary key (kind, id)
);
create index if not exists items_updated_idx on public.items (updated_at);

create or replace function public.items_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.jwt() ->> 'email';
  return new;
end $$;
drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items
for each row execute function public.items_touch();

alter table public.items enable row level security;
drop policy if exists family_only on public.items;
create policy family_only on public.items for all to authenticated
  using (public.is_member()) with check (public.is_member());

-- Funzione pubblica che non restituisce dati: serve solo al job che tiene sveglio il database.
create or replace function public.ping() returns integer language sql as $$ select 1 $$;
grant execute on function public.ping() to anon, authenticated;
