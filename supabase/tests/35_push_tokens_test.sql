begin;
select plan(10);

insert into auth.users (id) values
  ('aa350000-0000-0000-0000-000000000001'),
  ('aa350000-0000-0000-0000-000000000002'),
  ('aa350000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official, banned_at) values
  ('aa350000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false, null),
  ('aa350000-0000-0000-0000-000000000002', 'Other', 'Year 2', 'Test University', false, null),
  ('aa350000-0000-0000-0000-000000000003', 'Banned', 'Year 2', 'Test University', false, now());

select set_config('request.jwt.claim.sub', 'aa350000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$insert into public.push_tokens (user_id, token, platform)
    values ('aa350000-0000-0000-0000-000000000001', 'ExponentPushToken[owner-device]', 'ios')$$,
  'a user can register their own push token'
);
select is(
  (select count(*)::int from public.push_tokens where user_id = 'aa350000-0000-0000-0000-000000000001'),
  1,
  'a user can read their own push token'
);

-- The client registers via upsert (ON CONFLICT token DO UPDATE) — this
-- exercises the update-own policy the upsert depends on.
select lives_ok(
  $$insert into public.push_tokens (user_id, token, platform)
    values ('aa350000-0000-0000-0000-000000000001', 'ExponentPushToken[owner-device]', 'android')
    on conflict (token) do update set platform = excluded.platform, updated_at = now()$$,
  're-registering the same token upserts instead of failing'
);
select is(
  (select platform from public.push_tokens where token = 'ExponentPushToken[owner-device]'),
  'android',
  'the upsert updated the existing row rather than duplicating it'
);

select set_config('request.jwt.claim.sub', 'aa350000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.push_tokens),
  0,
  'a user cannot read another user''s push tokens'
);

select set_config('request.jwt.claim.sub', 'aa350000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$insert into public.push_tokens (user_id, token, platform)
    values ('aa350000-0000-0000-0000-000000000002', 'ExponentPushToken[spoofed]', 'android')$$,
  null, null, 'a user cannot register a token under someone else''s user_id'
);

select set_config('request.jwt.claim.sub', 'aa350000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$insert into public.push_tokens (user_id, token, platform)
    values ('aa350000-0000-0000-0000-000000000003', 'ExponentPushToken[banned-device]', 'ios')$$,
  null, null, 'a banned user cannot register a push token'
);

select set_config('request.jwt.claim.sub', 'aa350000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$delete from public.push_tokens
    where user_id = 'aa350000-0000-0000-0000-000000000001' and token = 'ExponentPushToken[owner-device]'$$,
  'a user can delete their own push token (sign-out cleanup)'
);
select lives_ok(
  $$update public.profiles set push_muted_types = array['dm', 'mention', 'story_reaction']
    where id = 'aa350000-0000-0000-0000-000000000001'$$,
  'push_muted_types accepts valid notification types and dm'
);
select throws_ok(
  $$update public.profiles set push_muted_types = array['bogus']
    where id = 'aa350000-0000-0000-0000-000000000001'$$,
  null, null, 'push_muted_types rejects a bogus type'
);

select * from finish();
rollback;
