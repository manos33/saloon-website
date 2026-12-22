-- Run after 202612220001_admin.sql and the original reservations migration.
begin;
create or replace view public.reservation_operators as
  select s.user_id from saloon.staff s
  where s.role='reservations' or (s.role='owner' and exists(
    select from public.reservation_staff a where a.user_id=s.user_id));

alter table public.reservations add column if not exists source text not null default 'Website'
  check(source in ('Website','Phone','Walk-in'));
alter table public.reservations drop constraint if exists reservations_guests_check;
alter table public.reservations add constraint reservations_guests_check
  check(guests='6+' or guests ~ '^[1-9][0-9]{0,2}$');
-- Public requests retain the April–October season and whole-hour slots.
alter table public.reservations drop constraint if exists reservations_service_date_check;
alter table public.reservations drop constraint if exists reservations_slot_check;
alter table public.reservations add constraint reservations_slot_check
  check(slot ~ '^(00|0[89]|1[0-9]|2[0-3]):00$');
alter table public.reservations add constraint reservations_service_date_check
  check(source<>'Website' or extract(month from service_date) between 4 and 10);

create table if not exists saloon.booking_limits(
  singleton boolean primary key default true check(singleton),
  tables integer check(tables between 0 and 9999),
  sunbeds integer check(sunbeds between 0 and 9999),
  basis text not null default 'hour' check(basis in ('hour','day'))
);
insert into saloon.booking_limits default values on conflict do nothing;
revoke all on saloon.booking_limits from public,anon,authenticated;

create or replace function saloon.arrival(d date, t text) returns timestamptz language sql stable set search_path='' as $$
  select ((d + case when t='00:00' then 1 else 0 end) + t::time) at time zone 'Europe/Athens'
$$;
-- Serialize changes to commitments, including simultaneous confirmations and reschedules.
create or replace function saloon.room_for(b public.reservations) returns text
language plpgsql set search_path='' as $$
declare limits saloon.booking_limits; cap int; booked int; approximate boolean;
begin
  select * into strict limits from saloon.booking_limits for update;
  cap:=case b.kind when 'Table' then limits.tables else limits.sunbeds end;
  if cap is null then return 'saved'; end if;
  if b.guests='6+' then return 'exact'; end if;
  select coalesce(sum(replace(r.guests,'+','')::int),0),bool_or(r.guests='6+') into booked,approximate from public.reservations r
    where r.service_date=b.service_date and r.kind=b.kind and r.id<>b.id
      and (limits.basis='day' or r.slot=b.slot) and r.status in ('confirmed','completed');
  if approximate then return 'unknown'; end if;
  if booked+b.guests::int>cap then return 'capacity'; end if;
  return 'saved';
end $$;

create or replace function public.reservation_calendar(staff_id uuid, month_start date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Europe/Athens')::date;
begin
  if not exists(select from public.reservation_operators where user_id=staff_id) then raise exception 'Booking access required'; end if;
  return jsonb_build_object('today',today,'now',now(),
    'manager',exists(select from saloon.staff where user_id=staff_id and role='owner'),
    'limits',(select to_jsonb(l)-'singleton' from saloon.booking_limits l),
    'slots',coalesce((select jsonb_agg(s order by s.day,s.kind,s.slot) from (
      select service_date as day,slot,kind,count(*) filter(where status='pending') as pending,
        count(*) filter(where status<>'pending') as bookings,
        coalesce(sum(replace(guests,'+','')::int) filter(where status<>'pending'),0) as guests,
        bool_or(guests='6+' and status<>'pending') as approximate
      from public.reservations where status in ('pending','confirmed','completed')
       and (service_date=today or (service_date>=month_start and service_date<month_start+interval '1 month'))
      group by service_date,slot,kind
    ) s),'[]'));
end $$;

create or replace function public.change_reservation(booking_id uuid, decision text, staff_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare b public.reservations; due timestamptz; result text;
begin
  if not exists(select from public.reservation_operators where user_id=staff_id) then return 'forbidden'; end if;
  select * into b from public.reservations where id=booking_id for update;
  if not found then return 'missing'; end if;
  due:=saloon.arrival(b.service_date,b.slot);
  if b.status='pending' and decision in ('confirmed','rejected') then
    if decision='confirmed' then
      if due<=clock_timestamp() then return 'expired'; end if;
      result:=saloon.room_for(b);
      if result<>'saved' then return result; end if;
    end if;
    update public.reservations set status=decision where id=booking_id;
  elsif b.status='confirmed' and decision in ('completed','no_show','cancelled') then
    if decision<>'cancelled' and due>now() then return 'early'; end if;
    update public.reservations set status=decision where id=booking_id;
  elsif b.status='completed' and b.follow_up='none' and decision in ('thank_you','skip') then
    if decision='thank_you' and b.source<>'Website' then return 'conflict'; end if;
    update public.reservations set follow_up=case when decision='thank_you' then 'approved' else 'skipped' end where id=booking_id;
  else return 'conflict';
  end if;
  update public.reservations set updated_at=clock_timestamp(),handled_by=staff_id where id=booking_id;
  if b.source='Website' and decision in ('confirmed','rejected','thank_you','cancelled') then
    insert into public.reservation_emails(reservation_id,event) values(booking_id,decision);
  end if;
  insert into saloon.activity(actor,area,summary) values(staff_id,'Reservations',initcap(replace(decision,'_',' '))||' · #'||upper(left(booking_id::text,8)));
  return 'saved';
end $$;

create or replace function public.manage_booking(staff_id uuid, operation text, fields jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare b public.reservations; prior public.reservations; result text; moment timestamptz;
begin
  if not exists(select from public.reservation_operators where user_id=staff_id) then return 'forbidden'; end if;
  if operation='limits' then
    if not exists(select from saloon.staff where user_id=staff_id and role='owner') then return 'forbidden'; end if;
    update saloon.booking_limits set tables=(fields->>'tables')::int,sunbeds=(fields->>'sunbeds')::int,basis=fields->>'basis';
    insert into saloon.activity(actor,area,summary) values(staff_id,'Reservations',
      'Capacity per '||(fields->>'basis')||' · Tables '||coalesce(fields->>'tables','unset')||' · Sunbeds '||coalesce(fields->>'sunbeds','unset'));
    return 'saved';
  end if;
  b.id:=(fields->>'id')::uuid;
  if operation<>'create' then
    select * into prior from public.reservations where id=b.id for update;
    if not found then return 'missing'; end if;
    if fields ? 'version' and prior.updated_at is distinct from (fields->>'version')::timestamptz then return 'conflict'; end if;
    if operation<>'edit' then return public.change_reservation(b.id,operation,staff_id); end if;
    if prior.status not in ('confirmed','pending') then return 'conflict'; end if;
    b:=prior;
  else
    b.source:=fields->>'source';
    if b.source not in ('Phone','Walk-in') then return 'invalid'; end if;
    b.status:='confirmed';
  end if;
  b.service_date:=(fields->>'date')::date;
  b.slot:=fields->>'time';
  b.kind:=fields->>'kind';
  b.guests:=fields->>'guests';
  b.guest_name:=fields->>'name';
  b.notes:=fields->>'notes';
  b.phone:=fields->>'phone';
  b.email:=fields->>'email';
  b.lang:=fields->>'lang';
  if b.source='Website' and (b.email='' or b.phone='' or extract(month from b.service_date) not between 4 and 10) then return 'invalid'; end if;
  moment:=saloon.arrival(b.service_date,b.slot);
  if (operation='create' or prior.service_date<>b.service_date or prior.slot<>b.slot)
    and moment<=now() and not (b.source='Walk-in' and moment>now()-interval '1 hour') then return 'expired'; end if;
  if b.status='confirmed' and (operation='create' or (prior.service_date,prior.slot,prior.kind,prior.guests)
    is distinct from (b.service_date,b.slot,b.kind,b.guests)) then
    result:=saloon.room_for(b);
    if result<>'saved' then return result; end if;
  end if;
  if operation='create' then
    insert into public.reservations(id,source,service_date,slot,kind,guests,guest_name,notes,phone,email,lang,status,handled_by)
      values(b.id,b.source,b.service_date,b.slot,b.kind,b.guests,b.guest_name,b.notes,b.phone,b.email,b.lang,b.status,staff_id)
      on conflict (id) do nothing;
    if not found then return 'conflict'; end if;
  else
    update public.reservations set service_date=b.service_date,slot=b.slot,kind=b.kind,guests=b.guests,
      guest_name=b.guest_name,notes=b.notes,phone=b.phone,email=b.email,lang=b.lang,handled_by=staff_id,updated_at=clock_timestamp()
      where id=b.id;
  end if;
  insert into saloon.activity(actor,area,summary) values(staff_id,'Reservations',
    initcap(operation)||' · #'||upper(left(b.id::text,8))||' · '||b.kind||' · '||b.service_date||' '||b.slot||' · '||b.guests||' guests');
  return 'saved';
end $$;

revoke all on function public.manage_booking(uuid,text,jsonb),public.reservation_calendar(uuid,date) from public,anon,authenticated;
grant execute on function public.manage_booking(uuid,text,jsonb),public.reservation_calendar(uuid,date) to service_role;
create or replace function public.claim_reservation_mail(booking_id uuid default null)
returns table (job_id uuid, event_name text, booking jsonb)
language sql set search_path = '' as $$
  with ready as (
    select e.id from public.reservation_emails e
    join public.reservations r on r.id=e.reservation_id
    where (booking_id is null or e.reservation_id=booking_id)
      and e.accepted_at is null and e.attempts < 9 and e.next_attempt <= now()
      and e.created_at > now() - interval '23 hours'
      and (e.event not in ('received','staff') or r.status='pending')
      and (e.event <> 'confirmed' or r.status='confirmed')
      and (e.event not in ('received','staff','confirmed') or ((r.service_date + case when r.slot='00:00' then 1 else 0 end) + r.slot::time) at time zone 'Europe/Athens' > now())
    order by e.created_at, e.event
    limit 4 for update of e skip locked
  ), leased as (
    update public.reservation_emails e
    set attempts=attempts+1, next_attempt=now()+make_interval(mins=>least(180,2<<attempts))
    from ready where ready.id=e.id returning e.*
  )
  select l.id,l.event,to_jsonb(r) from leased l join public.reservations r on r.id=l.reservation_id;
$$;
commit;
