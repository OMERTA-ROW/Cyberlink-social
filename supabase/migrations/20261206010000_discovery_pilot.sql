-- Permitted metadata only; no external account tokens or rehosted media.
create table public.discovery_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  feed_url text not null unique check (feed_url like 'https://%' and length(feed_url) <= 2048),
  permission_reference text not null check (length(permission_reference) between 1 and 2048),
  approved boolean not null default false,
  paused boolean not null default true,
  removed_at timestamptz,
  last_run_at timestamptz,
  last_outcome text,
  created_at timestamptz not null default now()
);
create table public.discovery_items (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.discovery_sources(id),
  canonical_url text not null unique check (canonical_url like 'https://%' and length(canonical_url) <= 2048),
  title text not null check (length(title) between 1 and 300),
  summary text not null default '' check (length(summary) <= 600),
  publisher text not null,
  creator text,
  published_at timestamptz,
  imported_at timestamptz not null default now(),
  removed_at timestamptz
);
create index discovery_items_paging on public.discovery_items(imported_at desc, id desc);
create table public.discovery_hides (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.discovery_items(id) on delete cascade,
  primary key(user_id, item_id)
);
create table public.discovery_mutes (
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid not null references public.discovery_sources(id) on delete cascade,
  primary key(user_id, source_id)
);
alter table public.discovery_sources enable row level security;
alter table public.discovery_items enable row level security;
alter table public.discovery_hides enable row level security;
alter table public.discovery_mutes enable row level security;
create policy "Approved source metadata" on public.discovery_sources for select to anon, authenticated
using ((approved and removed_at is null) or public.has_role(auth.uid(), 'admin'::public.app_role));
create policy "Owner manages sources" on public.discovery_sources for all to authenticated
using (public.has_role(auth.uid(), 'admin'::public.app_role))
with check (public.has_role(auth.uid(), 'admin'::public.app_role));
create policy "Visible discoveries" on public.discovery_items for select to anon, authenticated using (
  removed_at is null
  and exists (select 1 from public.discovery_sources s where s.id = source_id and s.approved and s.removed_at is null)
  and not exists (select 1 from public.discovery_hides h where h.item_id = id and h.user_id = auth.uid())
  and not exists (select 1 from public.discovery_mutes m where m.source_id = discovery_items.source_id and m.user_id = auth.uid())
);
create policy "Owner inserts discoveries" on public.discovery_items for insert to authenticated
with check (public.has_role(auth.uid(), 'admin'::public.app_role));
create policy "Owner deletes discoveries" on public.discovery_items for delete to authenticated
using (public.has_role(auth.uid(), 'admin'::public.app_role));
create policy "Own discovery hides" on public.discovery_hides for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Own discovery mutes" on public.discovery_mutes for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select on public.discovery_sources, public.discovery_items to anon;
-- Item RLS consults these tables; anonymous RLS still exposes no preference rows.
grant select on public.discovery_hides, public.discovery_mutes to anon;
grant select, insert, update, delete on public.discovery_sources, public.discovery_items,
  public.discovery_hides, public.discovery_mutes to authenticated;
grant all on public.discovery_sources, public.discovery_items, public.discovery_hides, public.discovery_mutes to service_role;

-- Updating a row to hidden fails an invoker's visible-row SELECT check.
-- This narrowly scoped operation verifies the moderator before changing status.
create function public.remove_discovery_item(item_uuid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  update public.discovery_items set removed_at = now() where id = item_uuid;
  if not found then raise exception 'Discovery is unavailable'; end if;
end $$;
revoke all on function public.remove_discovery_item(uuid) from public;
grant execute on function public.remove_discovery_item(uuid) to authenticated;

create function public.share_discovery(item_uuid uuid, comment_text text, request_uuid uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  item public.discovery_items%rowtype;
  body text;
  saved public.posts%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to share'; end if;
  if request_uuid is null or comment_text is null or length(comment_text) > 500 then
    raise exception 'Invalid discovery share';
  end if;
  select * into item from public.discovery_items where id = item_uuid;
  if not found then raise exception 'Discovery is unavailable'; end if;
  body := trim(comment_text) || E'\n\nDiscovery - ' || item.publisher
    || case when item.creator is not null then ' / ' || item.creator else '' end
    || E'\n' || item.title || E'\n' || item.canonical_url;
  insert into public.posts(id, user_id, content, monetization_type, price)
    values(request_uuid, auth.uid(), body, 'free', 0) on conflict(id) do nothing;
  select * into saved from public.posts where id = request_uuid;
  if not found or saved.user_id <> auth.uid() or saved.content <> body then
    raise exception 'Retry key already used for another post';
  end if;
  return request_uuid;
end $$;
revoke all on function public.share_discovery(uuid, text, uuid) from public;
grant execute on function public.share_discovery(uuid, text, uuid) to authenticated;
