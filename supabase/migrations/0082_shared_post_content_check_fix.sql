-- BUG FIX, caught by 20_shared_post_messages_test.sql before this
-- ever shipped to a real user: messages_content_or_media_check
-- (0034_voice_notes_chat.sql) didn't know about shared_post_id
-- (0081_shared_post_messages.sql, applied moments before this) — a
-- pure "shared a Kasa with no caption" message (content null, no
-- media/audio, just shared_post_id) was rejected outright by this
-- constraint. Fixed as its own follow-up migration rather than
-- editing 0081 in place, since 0081 was already applied to production
-- before this was caught.
alter table public.messages drop constraint messages_content_or_media_check;
alter table public.messages add constraint messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
    or shared_post_id is not null
  );
