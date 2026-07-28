-- Kuo: profile search, so you can message someone who isn't already
-- in a conversation with you (previously only reachable via post
-- likes or a story reply). full_name/year_level/school aren't new
-- exposure — anyone who sees your comments, your name in a likers
-- list, or your Stories already sees all three; this just makes you
-- findable by name too, same fields, same "not anonymous" posture.
-- Run after 0013_storage_owner_based_policies.sql.
create view public.profiles_search
with (security_invoker = false)
as
select id, full_name, year_level, school
from public.profiles
where id <> auth.uid();

grant select on public.profiles_search to authenticated;
