-- Notes (0100): one active note per user via upsert on user_id (with
-- created_at genuinely refreshed by the replace), a 24h view-filtered
-- feed whose visibility is the accepted-connections graph, own-row
-- writes with the standard ban check, and check-constraint length
-- rules.
begin;
select plan(12);

insert into auth.users (id) values
  ('aa380000-0000-0000-0000-000000000001'),
  ('aa380000-0000-0000-0000-000000000002'),
  ('aa380000-0000-0000-0000-000000000003'),
  ('aa380000-0000-0000-0000-000000000004');
insert into public.profiles (id, full_name, year_level, school, is_official, banned_at) values
  ('aa380000-0000-0000-0000-000000000001', 'Author One', 'Year 2', 'Test University', false, null),
  ('aa380000-0000-0000-0000-000000000002', 'Friend Two', 'Year 1', 'Test University', false, null),
  ('aa380000-0000-0000-0000-000000000003', 'Stranger Three', 'Year 3', 'Test University', false, null),
  ('aa380000-0000-0000-0000-000000000004', 'Banned Four', 'Year 4', 'Test University', false, now());

-- Author One and Friend Two share an accepted connection; Stranger
-- Three is nobody's connection. Inserted directly as postgres (the
-- request/accept flow itself is covered by 0054's own tests).
insert into public.connections (requester_id, addressee_id, status, responded_at)
values ('aa380000-0000-0000-0000-000000000001', 'aa380000-0000-0000-0000-000000000002', 'accepted', now());

-- ---------- upsert replaces, and refreshes created_at ----------

select set_config('request.jwt.claim.sub', 'aa380000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$insert into public.notes (user_id, content)
    values ('aa380000-0000-0000-0000-000000000001', 'first note')$$,
  'a user can post their own note'
);

-- Backdate the first note as postgres so the refresh below is
-- observable, then replace it exactly the way the client does (upsert
-- on user_id with an explicit created_at).
reset role;
update public.notes set created_at = now() - interval '2 hours'
where user_id = 'aa380000-0000-0000-0000-000000000001';
set local role authenticated;

select lives_ok(
  $$insert into public.notes (user_id, content, created_at)
    values ('aa380000-0000-0000-0000-000000000001', 'replacement note', now())
    on conflict (user_id) do update set content = excluded.content, created_at = excluded.created_at$$,
  'posting again replaces the existing note via upsert'
);

select is(
  (select count(*)::int from public.notes where user_id = 'aa380000-0000-0000-0000-000000000001'),
  1,
  'the replacement leaves exactly one note per user'
);

select is(
  (select content from public.notes where user_id = 'aa380000-0000-0000-0000-000000000001'),
  'replacement note',
  'the replacement carries the new content'
);

select ok(
  (select created_at > now() - interval '1 minute' from public.notes
   where user_id = 'aa380000-0000-0000-0000-000000000001'),
  'the replacement refreshes created_at, restarting the 24h window'
);

-- ---------- feed visibility: accepted connection vs stranger ----------

select set_config('request.jwt.claim.sub', 'aa380000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.notes_feed where user_id = 'aa380000-0000-0000-0000-000000000001'),
  1,
  'an accepted connection sees the note in notes_feed'
);

select set_config('request.jwt.claim.sub', 'aa380000-0000-0000-0000-000000000003', true);
select is(
  (select count(*)::int from public.notes_feed where user_id = 'aa380000-0000-0000-0000-000000000001'),
  0,
  'a non-connection does not see the note in notes_feed'
);

-- The raw table enforces the same rule under its own RLS, independent
-- of the view.
select is(
  (select count(*)::int from public.notes where user_id = 'aa380000-0000-0000-0000-000000000001'),
  0,
  'a non-connection cannot read the raw notes row either'
);

-- ---------- expiry: view filter hides it, the row persists ----------

reset role;
update public.notes set created_at = now() - interval '25 hours'
where user_id = 'aa380000-0000-0000-0000-000000000001';
set local role authenticated;

select set_config('request.jwt.claim.sub', 'aa380000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.notes_feed where user_id = 'aa380000-0000-0000-0000-000000000001'),
  0,
  'a note older than 24h vanishes from notes_feed'
);

reset role;
select is(
  (select count(*)::int from public.notes where user_id = 'aa380000-0000-0000-0000-000000000001'),
  1,
  'the expired note''s row is never deleted, just filtered out'
);

-- ---------- shape + ban rules ----------

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa380000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$insert into public.notes (user_id, content)
    values ('aa380000-0000-0000-0000-000000000003',
            'this note is deliberately padded out to be well over the sixty character cap')$$,
  null, null, 'a note longer than 60 characters is rejected'
);

select set_config('request.jwt.claim.sub', 'aa380000-0000-0000-0000-000000000004', true);
select throws_ok(
  $$insert into public.notes (user_id, content)
    values ('aa380000-0000-0000-0000-000000000004', 'ban evasion')$$,
  null, null, 'a banned user cannot post a note'
);

select * from finish();
rollback;
