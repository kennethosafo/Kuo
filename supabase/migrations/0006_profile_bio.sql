-- Kuo: add an optional bio field to profiles, for the redesigned
-- profile screen. Run after 0005_polls.sql.

alter table public.profiles add column bio text
  check (bio is null or char_length(bio) <= 160);
