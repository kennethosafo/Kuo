-- Regression test for the CONFIRMED-LIVE bug fixed in
-- 0071_fix_invite_regen_extension_schema.sql: regenerate_kuo_invite_code
-- called unqualified gen_random_bytes() under a SECURITY DEFINER
-- function with search_path narrowed to 'public' only, but pgcrypto
-- lives in the `extensions` schema on this project — every owner/admin
-- invite regeneration failed with "function gen_random_bytes(integer)
-- does not exist". Also covers the authorization check that was
-- already correct (only owner/admin can regenerate) — combined here
-- since both are the same function's contract.
begin;
select plan(3);

insert into auth.users (id) values
  ('88800000-0000-0000-0000-000000000001'),
  ('88800000-0000-0000-0000-000000000002');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('88800000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('88800000-0000-0000-0000-000000000002', 'Non Member', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', '88800000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.communities (id, name, description)
values ('99900000-0000-0000-0000-000000000001', 'Test Kuo', 'fixture');

do $$
declare
  original_code text;
  new_code text;
begin
  select invite_code into original_code from public.communities where id = '99900000-0000-0000-0000-000000000001';
  select public.regenerate_kuo_invite_code('99900000-0000-0000-0000-000000000001') into new_code;
  perform set_config('app.original_code', original_code, true);
  perform set_config('app.new_code', new_code, true);
end $$;

select isnt(
  current_setting('app.new_code'),
  current_setting('app.original_code'),
  'the owner can regenerate the invite code and it actually changes'
);

select is(
  (select invite_code from public.communities where id = '99900000-0000-0000-0000-000000000001'),
  current_setting('app.new_code'),
  'the new code returned by the function matches what was actually persisted'
);

reset role;

-- A non-member must not be able to regenerate someone else's invite code.
select set_config('request.jwt.claim.sub', '88800000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.regenerate_kuo_invite_code('99900000-0000-0000-0000-000000000001')$$,
  null,
  'Only the owner or an admin can regenerate the invite link',
  'a non-member cannot regenerate another Kuo''s invite code'
);

select * from finish();
rollback;
