-- Kuo: closes a gap in 0042's kuo_channels_update_admin policy before
-- any client code actually exercises channel rename/delete. That
-- policy lets an owner/admin update ANY column, including is_default
-- — which means they could flip the default channel's is_default to
-- false, then delete it via kuo_channels_delete_admin_non_default
-- (which only checks is_default AT DELETE TIME), completely
-- bypassing "the default channel can never be deleted." A guard
-- trigger closes this the same way 0041 already guards kuo_messages'
-- pin-only update: reject any change to columns other than the ones
-- actually meant to be editable (name/description).
--
-- Run after 0042_kuo_channels.sql.

create or replace function public.guard_kuo_channel_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_default is distinct from old.is_default
    or new.community_id is distinct from old.community_id
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Only name/description may be changed on an existing Kuo channel';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_kuo_channel_update on public.kuo_channels;
create trigger trg_guard_kuo_channel_update
  before update on public.kuo_channels
  for each row execute function public.guard_kuo_channel_update();
