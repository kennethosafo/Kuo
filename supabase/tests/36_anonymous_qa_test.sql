-- Anonymous Q&A (0098): the raw questions table is unreadable by
-- everyone (asker identity unscrapable — same posture as posts since
-- 0001), the questions_inbox view is the only read path and has no
-- asker column at all, and answering goes exclusively through the
-- answer_question RPC (recipient-only, once per question, publishes
-- an attributed Kasa carrying the question).
begin;
select plan(16);

insert into auth.users (id) values
  ('aa360000-0000-0000-0000-000000000001'),
  ('aa360000-0000-0000-0000-000000000002'),
  ('aa360000-0000-0000-0000-000000000003'),
  ('aa360000-0000-0000-0000-000000000004');
insert into public.profiles (id, full_name, year_level, school, is_official, banned_at) values
  ('aa360000-0000-0000-0000-000000000001', 'Recipient One', 'Year 2', 'Test University', false, null),
  ('aa360000-0000-0000-0000-000000000002', 'Asker Two', 'Year 1', 'Test University', false, null),
  ('aa360000-0000-0000-0000-000000000003', 'Third Three', 'Year 3', 'Test University', false, null),
  ('aa360000-0000-0000-0000-000000000004', 'Banned Four', 'Year 4', 'Test University', false, now());

-- Catalog-level guarantee, checked as superuser before any role
-- switch: the only read path structurally cannot leak the asker,
-- because the column isn't in the view at all (stronger than
-- feed_posts' redact-an-existing-column pattern).
select hasnt_column(
  'public', 'questions_inbox', 'asker_id',
  'questions_inbox has no asker_id column to leak'
);

select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$insert into public.questions (id, recipient_id, asker_id, content)
    values ('aa360000-0000-0000-0000-00000000000a',
            'aa360000-0000-0000-0000-000000000001',
            'aa360000-0000-0000-0000-000000000002',
            'what is your favourite hall?')$$,
  'an asker can send a question to someone else'
);

-- Self-ask: user 1 asking user 1.
select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$insert into public.questions (recipient_id, asker_id, content)
    values ('aa360000-0000-0000-0000-000000000001',
            'aa360000-0000-0000-0000-000000000001',
            'talking to myself')$$,
  null, null, 'a user cannot ask themselves a question'
);

select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000004', true);
select throws_ok(
  $$insert into public.questions (recipient_id, asker_id, content)
    values ('aa360000-0000-0000-0000-000000000001',
            'aa360000-0000-0000-0000-000000000004',
            'ban evasion attempt')$$,
  null, null, 'a banned user cannot ask questions'
);

-- Recipient reads their own inbox through the view.
select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000001', true);
select is(
  (select content from public.questions_inbox where id = 'aa360000-0000-0000-0000-00000000000a'),
  'what is your favourite hall?',
  'the recipient sees the question in their inbox'
);

select is(
  (select count(*)::int from public.questions),
  0,
  'the raw questions table returns zero rows even to the recipient'
);

select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000003', true);
select is(
  (select count(*)::int from public.questions_inbox),
  0,
  'a third user sees nothing in the inbox view for someone else''s questions'
);

select throws_ok(
  $$select public.answer_question('aa360000-0000-0000-0000-00000000000a', 'not my question')$$,
  'Question not found or you are not the recipient',
  'a non-recipient cannot answer'
);

-- Recipient answers: publishes an attributed Kasa linked to the
-- question and stamps answered_at.
select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$select public.answer_question('aa360000-0000-0000-0000-00000000000a', 'Legon Hall, obviously')$$,
  'the recipient can answer their own inbox question'
);

select is(
  (select answer_question_text from public.feed_posts where answer_question_id = 'aa360000-0000-0000-0000-00000000000a'),
  'what is your favourite hall?',
  'the answer post carries the question text into the feed'
);

select is(
  (select author_display_name from public.feed_posts where answer_question_id = 'aa360000-0000-0000-0000-00000000000a'),
  'Recipient One',
  'the answer post is attributed to the recipient (not anonymous)'
);

select isnt(
  (select answered_at from public.questions_inbox where id = 'aa360000-0000-0000-0000-00000000000a'),
  null,
  'answering stamps answered_at'
);

select throws_ok(
  $$select public.answer_question('aa360000-0000-0000-0000-00000000000a', 'second answer')$$,
  'Question already answered',
  'a question cannot be answered twice'
);

-- Inbox cleanup goes through delete_question (the raw DELETE policy
-- is inert without SELECT visibility — see 0098 section 1).
select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$insert into public.questions (id, recipient_id, asker_id, content)
    values ('aa360000-0000-0000-0000-00000000000b',
            'aa360000-0000-0000-0000-000000000001',
            'aa360000-0000-0000-0000-000000000002',
            'delete me')$$,
  'a second question can be asked for the delete path'
);

select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$select public.delete_question('aa360000-0000-0000-0000-00000000000b')$$,
  'Question not found or you are not the recipient',
  'a non-recipient cannot delete someone else''s inbox question'
);

select set_config('request.jwt.claim.sub', 'aa360000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$select public.delete_question('aa360000-0000-0000-0000-00000000000b')$$,
  'the recipient can delete a question from their inbox'
);

select * from finish();
rollback;
