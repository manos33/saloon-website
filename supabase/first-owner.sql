-- Use only for a trusted owner. Replace the placeholder with an Authentication user ID.
-- Grants full menu control and access to guest contact data.
do $owner$
declare
  owner_id uuid := 'REPLACE_WITH_OWNER_UUID';
begin
  if not exists (select from auth.users where id=owner_id) then
    raise exception 'User does not exist in this project';
  end if;
  insert into saloon.staff(user_id,role) values (owner_id,'owner')
    on conflict (user_id) do update set role=excluded.role;
  insert into public.reservation_staff(user_id) values (owner_id)
    on conflict do nothing;
end $owner$;

select user_id from public.reservation_operators;
