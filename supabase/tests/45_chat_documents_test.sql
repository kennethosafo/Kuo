-- Coverage for 0107_chat_documents.sql: document messages ride the
-- existing participant/member boundaries on both tables, the storage
-- bucket gates reads through chat_document_can_view (persistent, no
-- consumption), and the consistency/content checks hold.
begin;
select plan(9);

insert into auth.users (id) values
  ('9e100000-0000-0000-0000-000000000001'), -- sender / Kuo owner
  ('9e100000-0000-0000-0000-000000000002'), -- DM partner
  ('9e100000-0000-0000-0000-000000000003'); -- outsider
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('9e100000-0000-0000-0000-000000000001', 'Sender', 'Year 1', 'Test University', false),
  ('9e100000-0000-0000-0000-000000000002', 'Partner', 'Year 1', 'Test University', false),
  ('9e100000-0000-0000-0000-000000000003', 'Outsider', 'Year 1', 'Test University', false);

insert into public.conversations (id) values ('9e100000-0000-0000-0000-0000000000c1');
insert into public.conversation_participants (conversation_id, user_id) values
  ('9e100000-0000-0000-0000-0000000000c1', '9e100000-0000-0000-0000-000000000001'),
  ('9e100000-0000-0000-0000-0000000000c1', '9e100000-0000-0000-0000-000000000002');

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '9e100000-0000-0000-0000-000000000001', true);
set local role authenticated;
insert into public.communities (id, name) values ('9e100000-0000-0000-0000-0000000000a1', 'Test Kuo 45');
insert into public.kuo_channels (id, community_id, name, type)
values ('9e100000-0000-0000-0000-0000000000b1', '9e100000-0000-0000-0000-0000000000a1', 'general', 'text');

-- DM side: participant sends + reads, outsider locked out of both the
-- row and the storage object.
select lives_ok(
  $$insert into public.messages (conversation_id, content, document_path, document_name, document_size)
    values ('9e100000-0000-0000-0000-0000000000c1', 'Past paper 2023.pdf', '9e100000-0000-0000-0000-0000000000c1/doc1.pdf', 'Past paper 2023.pdf', 102400)$$,
  'a DM participant can send a document'
);

select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('chat-documents', '9e100000-0000-0000-0000-0000000000c1/doc1.pdf')$$,
  'uploading into your own conversation folder works'
);

select set_config('request.jwt.claim.sub', '9e100000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.messages
   where conversation_id = '9e100000-0000-0000-0000-0000000000c1' and document_path is not null),
  1,
  'the other participant can read the document message'
);

select is(
  public.chat_document_can_view('9e100000-0000-0000-0000-0000000000c1/doc1.pdf', '9e100000-0000-0000-0000-000000000002'),
  true,
  '...and is allowed to fetch the file itself (persistent, no consumption)'
);

select set_config('request.jwt.claim.sub', '9e100000-0000-0000-0000-000000000003', true);
select is(
  public.chat_document_can_view('9e100000-0000-0000-0000-0000000000c1/doc1.pdf', '9e100000-0000-0000-0000-000000000003'),
  false,
  'an outsider is denied by the storage gate'
);

select throws_matching(
  $$insert into storage.objects (bucket_id, name)
    values ('chat-documents', '9e100000-0000-0000-0000-0000000000c1/evil.pdf')$$,
  'row-level security',
  'an outsider cannot upload into someone else''s conversation folder'
);

-- Kuo side: member sends, outsider locked out.
select set_config('request.jwt.claim.sub', '9e100000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$insert into public.kuo_messages (community_id, channel_id, content, document_path, document_name, document_size)
    values ('9e100000-0000-0000-0000-0000000000a1', '9e100000-0000-0000-0000-0000000000b1', 'Slides.docx', '9e100000-0000-0000-0000-0000000000a1/slides.docx', 'Slides.docx', 204800)$$,
  'a Kuo member can send a document'
);

select set_config('request.jwt.claim.sub', '9e100000-0000-0000-0000-000000000003', true);
select is(
  public.chat_document_can_view('9e100000-0000-0000-0000-0000000000a1/slides.docx', '9e100000-0000-0000-0000-000000000003'),
  false,
  'a non-member is denied the Kuo document'
);

-- A name without a path is nonsense and cannot be inserted — the
-- content check fires first (no content, no path), with the
-- consistency check as the second line of defense.
select set_config('request.jwt.claim.sub', '9e100000-0000-0000-0000-000000000001', true);
select throws_matching(
  $$insert into public.messages (conversation_id, document_name)
    values ('9e100000-0000-0000-0000-0000000000c1', 'orphan.pdf')$$,
  'check constraint',
  'a document name without a path is rejected'
);
reset role;

select * from finish();
rollback;
