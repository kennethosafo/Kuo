-- Coverage for 0086_kuo_invite_code_exposure_fix.sql: the raw
-- communities table leaked every private Kuo's invite_code to any
-- authenticated user (communities_select_all, `using (true)`, was
-- never tightened after 0033 added visibility/invite_code). One raw
-- API call — select invite_code from communities where visibility =
-- 'private' — plus join_kuo_by_invite_code() turned into instant
-- membership in every private Kuo. This test pins the replacement
-- policy: public rows visible to all, private rows members-only.
begin;
select plan(5);

insert into auth.users (id) values
  ('99240000-0000-0000-0000-000000000001'), -- private Kuo owner
  ('99240000-0000-0000-0000-000000000002'), -- public Kuo owner
  ('99240000-0000-0000-0000-000000000003'); -- outsider, member of nothing
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99240000-0000-0000-0000-000000000001', 'Private Owner', 'Year 1', 'Test University', false),
  ('99240000-0000-0000-0000-000000000002', 'Public Owner', 'Year 1', 'Test University', false),
  ('99240000-0000-0000-0000-000000000003', 'Outsider', 'Year 1', 'Test University', false);

select set_config('request.jwt.claim.role', 'authenticated', true);

-- Two different creators so the 1-per-day creation rate limit (0022)
-- doesn't block the second fixture Kuo.
select set_config('request.jwt.claim.sub', '99240000-0000-0000-0000-000000000001', true);
set local role authenticated;
insert into public.communities (id, name, visibility, invite_code)
values ('99240000-0000-0000-0000-0000000000c1', 'Secret Kuo', 'private', 'secretcode24');
reset role;

select set_config('request.jwt.claim.sub', '99240000-0000-0000-0000-000000000002', true);
set local role authenticated;
insert into public.communities (id, name, visibility, invite_code)
values ('99240000-0000-0000-0000-0000000000c2', 'Open Kuo', 'public', 'publiccode24');
reset role;

-- The outsider: private row is completely invisible on the raw table.
select set_config('request.jwt.claim.sub', '99240000-0000-0000-0000-000000000003', true);
set local role authenticated;

select is(
  (select count(*)::int from public.communities where id = '99240000-0000-0000-0000-0000000000c1'),
  0,
  'a non-member cannot see a private Kuo row on the raw communities table'
);

select is(
  (select count(*)::int from public.communities where invite_code = 'secretcode24'),
  0,
  'a non-member cannot read a private Kuo''s invite_code (the 0086 exploit query)'
);

select is(
  (select count(*)::int from public.communities where id = '99240000-0000-0000-0000-0000000000c2'),
  1,
  'public Kuos stay readable by everyone (Discover/community detail depend on this)'
);
reset role;

-- The owner (a member) still sees their own private Kuo, invite_code
-- included — the share-invite flow reads it through the view.
select set_config('request.jwt.claim.sub', '99240000-0000-0000-0000-000000000001', true);
set local role authenticated;

select is(
  (select invite_code from public.communities where id = '99240000-0000-0000-0000-0000000000c1'),
  'secretcode24',
  'a member can still read their own private Kuo''s invite_code'
);
reset role;

-- And the invite RPCs (SECURITY DEFINER) are unaffected: a code you
-- were genuinely shared still previews and joins.
select set_config('request.jwt.claim.sub', '99240000-0000-0000-0000-000000000003', true);
set local role authenticated;

select is(
  (select name from public.get_kuo_invite_preview('secretcode24')),
  'Secret Kuo',
  'a shared invite code still resolves via get_kuo_invite_preview'
);
reset role;

select * from finish();
rollback;
