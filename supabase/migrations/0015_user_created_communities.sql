-- Kuo: let users create their own communities — previously admin-only
-- (no insert policy at all, seeded via the dashboard). The creator is
-- auto-joined as the first member, atomically with creation, so a
-- community never briefly exists with zero members or with its
-- creator shown as "not joined."
-- Run after 0014_profile_search.sql.

alter table public.communities
  add column created_by uuid references public.profiles (id) on delete set null;

-- Same "never trust client-supplied identity" pattern as posts/
-- comments/stories — overwrites whatever the client sent.
create function public.set_community_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.created_by := auth.uid();
  return new;
end;
$$;

create trigger trg_set_community_creator
  before insert on public.communities
  for each row execute function public.set_community_creator();

create policy "communities_insert_own" on public.communities
  for insert with check (created_by = auth.uid());

-- SECURITY DEFINER so it can insert into community_members despite
-- community_members_insert_own only allowing self-inserts — safe
-- here because new.created_by is guaranteed to already be auth.uid()
-- by the trigger above, so this is still only ever inserting the
-- caller's own membership row.
create function public.auto_join_community_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.community_members (community_id, user_id)
  values (new.id, new.created_by)
  on conflict (community_id, user_id) do nothing;
  return new;
end;
$$;

create trigger trg_auto_join_community_creator
  after insert on public.communities
  for each row execute function public.auto_join_community_creator();

-- Append created_by_me. Appended at the end, after joined_by_me —
-- CREATE OR REPLACE VIEW errors if an existing column is reordered.
create or replace view public.communities_with_membership
with (security_invoker = false)
as
select
  c.id,
  c.name,
  c.description,
  c.created_at,
  (select count(*) from public.community_members m where m.community_id = c.id) as member_count,
  exists (
    select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
  ) as joined_by_me,
  (c.created_by = auth.uid()) as created_by_me
from public.communities c
order by c.name asc;

grant select on public.communities_with_membership to authenticated;
