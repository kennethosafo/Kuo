-- Kuo: anonymous Q&A on profiles (NGL-style "ask me anything").
--
-- The flow: your profile gets a share link (web/app/q/[userId], deep
-- link kuo://ask/<userId>) → any signed-in user opens the ask composer
-- and sends you a question → it lands in your in-app inbox with NO
-- asker identity attached → you either delete it or answer it, and
-- answering publishes a normal Kasa post (category 'general', NOT
-- anonymous — your answer is attributed to you) that carries the
-- question it answers, rendered client-side as a Q&A card.
--
-- The security posture is the same one posts/likes have had since
-- 0001: the raw questions table has NO select policy at all, so even
-- a hand-crafted API request cannot read it — not the recipient, not
-- the asker, not anyone. Asker identity is therefore unscrapable by
-- construction, not by redaction-at-read-time. The only read path is
-- the questions_inbox view, which filters to the caller's own
-- received questions and simply has no asker column to leak. Compare
-- feed_posts' case-when-anonymous redaction: that pattern redacts a
-- column that EXISTS in the view; here the column never reaches the
-- view at all, which is stronger and is exactly why the asker_id /
-- recipient_id asymmetry below matters.
--
-- Run after 0097_push_tokens.sql.

-- ============================================================
-- 1. public.questions — one row per asked question
-- ============================================================
-- asker_id is stored (needed for the no-self-question rule, ban
-- enforcement, and future per-question reporting) but is never
-- exposed through any view, policy, or function return value.
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  asker_id uuid not null references public.profiles (id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 500),
  created_at timestamptz not null default now(),
  -- Null until the recipient answers via answer_question(); deleting
  -- an unanswered question removes the row entirely, so a non-null
  -- answered_at is the only "closed" state a row ever has.
  answered_at timestamptz
);

create index questions_recipient_created_at_idx on public.questions (recipient_id, created_at desc);

alter table public.questions enable row level security;

-- config.toml no longer auto-exposes new public tables to the Data
-- API roles (see 0097), so the grants are explicit. SELECT is granted
-- (same as posts/likes) but is moot: with RLS enabled and zero SELECT
-- policies, every direct read returns 0 rows to every role.
grant select, insert, delete on public.questions to authenticated;

-- No SELECT policy, for any role — see the header comment. The
-- questions_inbox view below is the only sanctioned read path.

create policy "questions_insert_as_self" on public.questions
  for insert with check (
    asker_id = auth.uid()
    and not public.current_user_is_banned()
    and recipient_id <> auth.uid() -- no self-questions
  );

-- Recipient-only inbox cleanup. NOTE: this policy is intentionally
-- inert on its own — Postgres requires a DELETE target to also
-- satisfy SELECT visibility, and this table deliberately has no
-- SELECT policy, so a raw supabase.from('questions').delete() would
-- silently affect 0 rows (the exact gap documented in 0089 for posts
-- /likes/events). The real delete path is delete_question() below;
-- the policy stays as the declarative statement of who MAY delete,
-- matching the posture 0089 left on posts.
create policy "questions_delete_recipient" on public.questions
  for delete using (recipient_id = auth.uid());

-- No UPDATE policy at all: the only sanctioned mutation after insert
-- is answer_question() stamping answered_at, which runs as definer.

-- ============================================================
-- 2. public.questions_inbox — the ONLY read path
-- ============================================================
-- security_invoker = false (runs as owner, bypasses the table's RLS —
-- required, since the table has no SELECT policy) and filters to the
-- caller's own inbox itself, the same self-filtering-view pattern as
-- stories_feed. Deliberately NO asker column: there is nothing in
-- this view's output that can identify or even hint at the asker.
create or replace view public.questions_inbox
with (security_invoker = false)
as
select
  q.id,
  q.content,
  q.created_at,
  q.answered_at
from public.questions q
where q.recipient_id = auth.uid()
order by q.created_at desc;

grant select on public.questions_inbox to authenticated;

-- ============================================================
-- 3. posts.answer_question_id — an answer is a normal Kasa post
--    carrying the question it answers
-- ============================================================
-- on delete set null: if the recipient later deletes the question
-- row, the published answer post survives and simply stops rendering
-- the "Q:" quote block (feed_posts' answer_question_text goes null).
alter table public.posts
  add column answer_question_id uuid references public.questions (id) on delete set null;

-- feed_posts re-created with answer_question_id + answer_question_text
-- APPENDED AT THE END. Column order rule (see 0058/0080): a view
-- replace may only add trailing columns — anything else changes the
-- column positions existing clients select * against. The definition
-- below is 0080's verbatim, plus the two new trailing columns.
create or replace view public.feed_posts as
select
  id,
  content,
  image_url,
  is_anonymous,
  is_spotlight,
  category,
  lost_or_found,
  poll_options,
  created_at,
  case when is_anonymous then null else author_display_name end as author_display_name,
  case
    when is_anonymous then null
    when not coalesce((select pr.show_year_level from public.profiles pr where pr.id = p.author_id), true) then null
    else author_year_level
  end as author_year_level,
  case when is_anonymous then null else author_school end as school,
  author_id = auth.uid() as is_mine,
  (select count(*) from public.likes l where l.post_id = p.id) as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked_by_me,
  exists (select 1 from public.bookmarks b where b.post_id = p.id and b.user_id = auth.uid()) as bookmarked_by_me,
  (
    select jsonb_agg(coalesce(counts.cnt, 0) order by opt_idx.opt_idx)
    from generate_series(0, jsonb_array_length(coalesce(p.poll_options, '[]'::jsonb)) - 1) opt_idx(opt_idx)
    left join lateral (
      select count(*) as cnt from public.poll_votes v where v.post_id = p.id and v.selected_option = opt_idx.opt_idx
    ) counts on true
  ) as poll_vote_counts,
  (select v.selected_option from public.poll_votes v where v.post_id = p.id and v.user_id = auth.uid()) as my_poll_vote,
  (select count(*) from public.shares s where s.post_id = p.id) as share_count,
  case
    when post_likers_visible(p.*) then (
      select coalesce(jsonb_agg(x.*), '[]'::jsonb)
      from (
        select pr.full_name
        from public.likes l
        join public.profiles pr on pr.id = l.user_id
        where l.post_id = p.id
        order by l.created_at desc
        limit 3
      ) x
    )
    else '[]'::jsonb
  end as recent_likers,
  community_id,
  case when is_anonymous then null else author_avatar_url end as author_avatar_url,
  audio_url,
  audio_duration_seconds,
  exists (select 1 from public.notification_mutes nm where nm.post_id = p.id and nm.user_id = auth.uid()) as is_thread_muted,
  search_vector,
  (select count(*) from public.bookmarks b where b.post_id = p.id) as bookmark_count,
  case
    when is_anonymous then false
    else coalesce((select pr.is_official from public.profiles pr where pr.id = p.author_id), false)
  end as author_is_official,
  case when is_anonymous then null else author_id end as author_id,
  answer_question_id,
  -- The question's text, resolved through a subquery rather than a
  -- join so a deleted question (set null by the FK) cleanly yields
  -- null and the card degrades to a plain post. Exposing the question
  -- TEXT here is safe: it contains no asker identity (and the client
  -- renders it as an anonymous "Q:" quote). The answer post itself is
  -- never anonymous, so the existing redaction cases above never
  -- interact with these columns.
  (select q.content from public.questions q where q.id = p.answer_question_id) as answer_question_text
from public.posts p
where not public.is_blocked_either_way(p.author_id)
  and (
    p.author_id = auth.uid()
    or p.category <> all (
      coalesce((select pr.hidden_categories from public.profiles pr where pr.id = auth.uid()), array[]::text[])
    )
  );

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 4. public.answer_question — the only way to answer
-- ============================================================
-- SECURITY DEFINER because both writes are otherwise impossible for
-- the caller: posts has no SELECT policy (an UPDATE/INSERT's row
-- visibility rules bite the same way as DELETE — see 0080/0089), and
-- questions has no UPDATE policy at all.
--
-- auth.uid() inside a definer function still returns the CALLER (it
-- reads request.jwt.claim.sub, not the current role), so the posts
-- insert trigger (set_post_author_snapshot, 0001/0004) stamps the
-- recipient as the post's author with their real name snapshot —
-- the answer is attributed, only the question stays anonymous. The
-- insert therefore deliberately passes no author_id; the trigger
-- would overwrite anything passed anyway.
create or replace function public.answer_question(target_question_id uuid, answer_content text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.questions%rowtype;
  new_post_id uuid;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot answer questions';
  end if;

  -- "not the recipient" and "no such question" deliberately share one
  -- error: the inbox view is the only read path, so the error must not
  -- become an oracle for whether a question id exists or who its
  -- recipient is.
  select * into target
  from public.questions
  where id = target_question_id;

  if not found or target.recipient_id <> auth.uid() then
    raise exception 'Question not found or you are not the recipient';
  end if;

  if target.answered_at is not null then
    raise exception 'Question already answered';
  end if;

  -- category 'general' with is_anonymous left false: the answer is an
  -- ordinary attributed Kasa. The posts content CHECK (1..2000 chars)
  -- rejects empty answers on its own, no separate validation here.
  insert into public.posts (content, category, answer_question_id)
  values (answer_content, 'general', target_question_id)
  returning id into new_post_id;

  update public.questions
  set answered_at = now()
  where id = target_question_id;

  return new_post_id;
end;
$$;

revoke execute on function public.answer_question(uuid, text) from public;
grant execute on function public.answer_question(uuid, text) to authenticated;

-- ============================================================
-- 5. public.delete_question — recipient inbox cleanup
-- ============================================================
-- The DELETE policy in section 1 is inert without SELECT visibility
-- (see its comment), so — exactly like delete_post/delete_story —
-- the real path is a definer RPC doing the ownership check itself.
create or replace function public.delete_question(target_question_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.questions
  where id = target_question_id and recipient_id = auth.uid();

  if not found then
    raise exception 'Question not found or you are not the recipient';
  end if;
end;
$$;

revoke execute on function public.delete_question(uuid) from public;
grant execute on function public.delete_question(uuid) to authenticated;

-- ============================================================
-- 6. public.public_qa_profiles — what the public share page needs
-- ============================================================
-- Same data-minimization posture as public_event_shares (0048): this
-- is readable by the Postgres `anon` role (the share page renders for
-- people who have never opened Kuo), so it exposes ONLY the two
-- fields the confirmed page layout shows — id and full_name (the page
-- renders just the first name). No avatar (the layout doesn't call
-- for it), no school, no year level, no bio. A deleted/absent profile
-- id simply returns no row, which the page treats as "not found".
create or replace view public.public_qa_profiles
with (security_invoker = false)
as
select
  p.id,
  p.full_name
from public.profiles p;

grant select on public.public_qa_profiles to anon;
