-- Kuo: profile_view — append cover_url and created_at so /user/[id]
-- can look like an actual profile page (cover photo, "Joined ..."
-- line) instead of a bare identity card, matching the structure the
-- owner's own Profile tab already has. Column order matches
-- 0054_connections.sql exactly, new columns appended after bio.
-- Run after 0055_user_posts.sql.

create or replace view public.profile_view
with (security_invoker = false)
as
select
  p.id,
  p.full_name,
  case when p.show_year_level then p.year_level else null end as year_level,
  p.school,
  p.avatar_url,
  p.bio,
  p.cover_url,
  p.created_at
from public.profiles p;

grant select on public.profile_view to authenticated;
