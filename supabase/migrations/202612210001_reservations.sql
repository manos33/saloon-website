-- Run once in the existing Saloon Supabase project. No changes to menu tables.
begin;
create table public.reservation_staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);
-- Revoking either permission immediately removes booking access.
create view public.reservation_operators as
  select s.user_id from saloon.staff s join public.reservation_staff r using (user_id)
  where s.role='owner';
revoke all on public.reservation_operators from public, anon, authenticated;
grant select on public.reservation_operators to service_role;

create table public.reservations (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  service_date date not null check (extract(month from service_date) between 4 and 10),
  slot text not null check (slot ~ '^(00|0[89]|1[0-9]|2[0-3]):00$'),
  kind text not null check (kind in ('Table','Sunbeds')),
  guests text not null check (guests in ('1','2','3','4','5','6+')),
  guest_name text not null,
  email text not null,
  phone text not null,
  notes text not null,
  lang text not null check (lang in ('en','el')),
  status text not null default 'pending'
    check (status in ('pending','confirmed','rejected','cancelled','completed','no_show')),
  follow_up text not null default 'none' check (follow_up in ('none','approved','skipped')),
  handled_by uuid,
  check (follow_up = 'none' or status = 'completed')
);
create index reservations_inbox on public.reservations(status,created_at desc);
create index reservations_day on public.reservations(service_date);
create index reservations_email on public.reservations(email,created_at desc);

-- The booking and its outbound mail are committed together.
create table public.reservation_emails (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  event text not null check (event in ('staff','received','confirmed','rejected','thank_you','cancelled')),
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  next_attempt timestamptz not null default now(),
  accepted_at timestamptz,
  provider_id text unique,
  delivery text check (delivery in ('delivered','delivery_delayed','bounced','failed','complained','suppressed')),
  delivery_at timestamptz,
  unique (reservation_id,event)
);
create index reservation_emails_ready on public.reservation_emails(next_attempt) where accepted_at is null;
create table public.reservation_limits (
  source text primary key,
  started_at timestamptz not null,
  requests integer not null
);

alter table public.reservation_staff enable row level security;
alter table public.reservations enable row level security;
alter table public.reservation_emails enable row level security;
alter table public.reservation_limits enable row level security;
revoke all on public.reservations, public.reservation_emails, public.reservation_staff, public.reservation_limits
  from public, anon, authenticated;
grant select,insert,update,delete on public.reservations, public.reservation_emails, public.reservation_staff, public.reservation_limits
  to service_role;

create function public.request_reservation(booking jsonb, source_hash text)
returns text language plpgsql set search_path = '' as $$
declare
  request_id uuid := (booking->>'id')::uuid;
  address text := booking->>'email';
  attempts integer;
begin
  -- Same browser retry after a timeout must not create another booking or email.
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  if exists(select from public.reservations where id=request_id) then return 'saved'; end if;
  delete from public.reservation_limits where started_at < now() - interval '1 hour';
  insert into public.reservation_limits as limits values (source_hash,now(),1)
    on conflict(source) do update set requests=limits.requests+1
    returning requests into attempts;
  if attempts > 15 then return 'limited'; end if;
  perform pg_advisory_xact_lock(hashtextextended(address, 1));
  -- A second press after a page reload can have a different request ID.
  if exists (select from public.reservations where email=address
      and service_date=(booking->>'date')::date and slot=booking->>'time'
      and kind=booking->>'reservationType' and guests=booking->>'guests'
      and guest_name=booking->>'name' and phone=booking->>'phone' and notes=booking->>'message'
      and status in ('pending','confirmed') and created_at > now()-interval '10 minutes')
    then return 'saved'; end if;
  if (select count(*) from public.reservations where email=address and created_at > now()-interval '1 hour') >= 3
    then return 'limited'; end if;

  insert into public.reservations
    (id,service_date,slot,kind,guests,guest_name,email,phone,notes,lang)
    values(request_id,(booking->>'date')::date,booking->>'time',booking->>'reservationType',
      booking->>'guests',booking->>'name',address,booking->>'phone',booking->>'message',booking->>'lang');
  insert into public.reservation_emails (reservation_id,event) values (request_id,'staff'),(request_id,'received');
  return 'saved';
end $$;

create function public.change_reservation(booking_id uuid, decision text, staff_id uuid)
returns text language plpgsql set search_path = '' as $$
declare
  booking public.reservations;
  arrival timestamptz;
begin
  if not exists(select from public.reservation_operators where user_id=staff_id) then return 'forbidden'; end if;
  select * into booking from public.reservations where id=booking_id for update;
  if not found then return 'missing'; end if;
  arrival := ((booking.service_date + case when booking.slot='00:00' then 1 else 0 end)
              + booking.slot::time) at time zone 'Europe/Athens';

  if booking.status='pending' and decision in ('confirmed','rejected') then
    update public.reservations set status=decision where id=booking_id;
  elsif booking.status='confirmed' and decision in ('completed','no_show','cancelled') then
    if decision <> 'cancelled' and arrival > now() then return 'early'; end if;
    update public.reservations set status=decision where id=booking_id;
  elsif booking.status='completed' and booking.follow_up='none' and decision in ('thank_you','skip') then
    update public.reservations set follow_up=case when decision='thank_you' then 'approved' else 'skipped' end
      where id=booking_id;
  else
    return 'conflict';
  end if;
  update public.reservations set updated_at=now(),handled_by=staff_id where id=booking_id;
  if decision in ('confirmed','rejected','thank_you','cancelled') then
    insert into public.reservation_emails(reservation_id,event) values(booking_id,decision);
  end if;
  return 'saved';
end $$;

-- Return only one page. Pass customer details in the POST body, never the URL.
create function public.reservation_page(staff_id uuid, state_filter text, day_filter date, term text, page_number integer)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at desc,b.id desc),'[]'::jsonb)
  from (
    select r.*, coalesce((select jsonb_agg(jsonb_build_object(
      'event',e.event,'created_at',e.created_at,'accepted_at',e.accepted_at,
      'delivery',e.delivery,'attempts',e.attempts,'next_attempt',e.next_attempt) order by e.created_at,e.event)
      from public.reservation_emails e where e.reservation_id=r.id),'[]'::jsonb) reservation_emails
    from public.reservations r
    where exists(select from public.reservation_operators where user_id=staff_id)
      and (state_filter is null or r.status=state_filter)
      and (day_filter is null or r.service_date=day_filter)
      and (term='' or strpos(lower(r.guest_name),lower(term))>0 or strpos(lower(r.email),lower(term))>0
        or (term ~ '^[+0-9 ().-]+$' and term ~ '[0-9]' and
          strpos(regexp_replace(r.phone,'[^0-9]','','g'),regexp_replace(term,'[^0-9]','','g'))>0))
    order by r.created_at desc,r.id desc limit 31 offset greatest(0,least(page_number,10000))*30
  ) b;
$$;
revoke all on function public.reservation_page(uuid,text,date,text,integer) from public,anon,authenticated;
grant execute on function public.reservation_page(uuid,text,date,text,integer) to service_role;

-- A signed provider event can arrive before the send response is recorded.
create function public.record_reservation_delivery(message_id text, outcome text, event_time timestamptz)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.reservation_emails set delivery=outcome, delivery_at=event_time
    where provider_id=message_id and (delivery_at is null or delivery_at<event_time);
  return found or exists(select from public.reservation_emails where provider_id=message_id);
end $$;
revoke all on function public.record_reservation_delivery(text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.record_reservation_delivery(text,text,timestamptz) to service_role;

-- Lease the next jobs. Retried requests use the same provider idempotency key.
create function public.claim_reservation_mail(booking_id uuid default null)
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
    order by e.created_at, e.event
    limit 4 for update of e skip locked
  ), leased as (
    update public.reservation_emails e
    set attempts=attempts+1, next_attempt=now()+make_interval(mins=>least(180,2<<attempts))
    from ready where ready.id=e.id returning e.*
  )
  select l.id,l.event,to_jsonb(r) from leased l join public.reservations r on r.id=l.reservation_id;
$$;

revoke all on function public.request_reservation(jsonb,text), public.change_reservation(uuid,text,uuid),
  public.claim_reservation_mail(uuid) from public, anon, authenticated;
grant execute on function public.request_reservation(jsonb,text), public.change_reservation(uuid,text,uuid),
  public.claim_reservation_mail(uuid) to service_role;
commit;
