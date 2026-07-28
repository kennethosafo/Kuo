-- Kuo: threaded replies on comments (reply to a specific comment, not
-- just the post). Self-referencing FK, arbitrary depth — the client
-- caps how deep it visually indents, the schema doesn't need to.
-- Run after 0006_profile_bio.sql.

alter table public.comments
  add column parent_comment_id uuid references public.comments (id) on delete cascade;

create index comments_parent_comment_id_idx on public.comments (parent_comment_id);

-- No RLS changes needed: comments_select_all / insert_own / delete_own
-- already cover replies, since a reply is just a comment row with
-- parent_comment_id set. The existing author-snapshot trigger already
-- fires on every insert regardless of parent_comment_id.
