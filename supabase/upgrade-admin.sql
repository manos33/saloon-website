-- Existing combined site only. Run once before publishing the dashboard.
begin;
-- After the menu migrations. Combined installations use the two dashboard migrations in order.

alter table saloon.staff drop constraint if exists staff_role_check;
alter table saloon.staff add constraint staff_role_check check(role in ('owner','colleague','reservations'));
create table if not exists saloon.activity (
  id bigint generated always as identity primary key,
  created timestamptz not null default clock_timestamp(),
  actor uuid, area text not null, summary text not null
);
revoke all on saloon.activity from public,anon,authenticated;

-- Describe changes without copying guest details, settings values or entire drafts to the log.
create or replace function saloon.draft_summary(previous jsonb, next_doc jsonb)
returns text language plpgsql set search_path='' as $$
declare part text; changes text[]:='{}'; descriptions text;
begin
  foreach part in array array['items','categories','subcategories','combos','events','offers','languages','texts','pairings','settings'] loop
    if previous->part is not distinct from next_doc->part then continue; end if;
    descriptions:=null;
    if part in ('items','categories','subcategories','combos','events','texts','languages') then
      with old_rows as (select v,coalesce(v->>'id',v->>'key',v->>'code') k from jsonb_array_elements(previous->part) v),
           new_rows as (select v,coalesce(v->>'id',v->>'key',v->>'code') k from jsonb_array_elements(next_doc->part) v)
      select string_agg(label,', ') into descriptions from (
        select (case when a.v is null then '+ ' when b.v is null then '− ' else '' end) ||
          coalesce(coalesce(b.v,a.v)#>>'{name,en}',coalesce(b.v,a.v)#>>'{title,en}',coalesce(b.k,a.k)) ||
          (case when a.v->>'price' is distinct from b.v->>'price' and a.v is not null and b.v is not null
            then ' '||coalesce(a.v->>'price','—')||' → '||coalesce(b.v->>'price','—') else '' end) label
        from old_rows a full join new_rows b using(k) where a.v is distinct from b.v limit 8
      ) changed;
    elsif part='settings' then
      select string_agg(k,', ') into descriptions from jsonb_object_keys(next_doc->part) k
        where k<>'updated_at' and previous->part->k is distinct from next_doc->part->k;
    end if;
    changes:=array_append(changes,part||coalesce(' · '||descriptions,''));
  end loop;
  return left('Draft · '||array_to_string(changes,' / '),1200);
end $$;

-- Staff can only change a boolean on an existing live product.
create or replace function public.saloon_stock(menu_id uuid, product_id text, sold boolean) returns void
language plpgsql security definer set search_path='' as $$
declare m saloon.collections; pos int; dpos int;
begin
  if coalesce(public.saloon_role(),'') not in ('owner','colleague') or sold is null then raise exception 'Staff access required'; end if;
  select * into m from saloon.collections where id=menu_id and id=saloon.active_id() for update;
  select ord-1 into pos from jsonb_array_elements(m.published->'items') with ordinality it(v,ord) where v->>'id'=product_id;
  if pos is null then raise exception 'Live product changed. Refresh first.'; end if;
  select ord-1 into dpos from jsonb_array_elements(m.draft->'items') with ordinality it(v,ord) where v->>'id'=product_id;
  if dpos is not null then m.draft=jsonb_set(m.draft,array['items',dpos::text,'is_sold_out'],to_jsonb(sold)); end if;
  update saloon.collections set draft=m.draft, revision=revision+1, updated=now(),
    published=jsonb_set(m.published,array['items',pos::text,'is_sold_out'],to_jsonb(sold)) where id=m.id;
  insert into saloon.activity(actor,area,summary) values(auth.uid(),m.name,
    (case when sold then 'Sold out · ' else 'Available · ' end)||coalesce(m.published->'items'->pos->'name'->>'en',product_id));
end $$;

create or replace function public.saloon_studio(action text, menu_id uuid default null,
  expected int default null, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare m saloon.collections; selected uuid; doc jsonb; activation timestamptz; member uuid;
begin
  if public.saloon_role() is distinct from 'owner' then raise exception 'Owner access required'; end if;
  selected=coalesce(menu_id,saloon.active_id());
  select * into strict m from saloon.collections where id=selected for update;
  if action='activity' then
    return coalesce((select jsonb_agg(entry) from (select created,area,summary,coalesce(u.email,a.actor::text,'System') actor
      from saloon.activity a left join auth.users u on u.id=a.actor order by a.id desc limit 100) entry),'[]');
  elsif action='staff' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'email',u.email,'role',s.role,'self',s.user_id=auth.uid()))
      from saloon.staff s join auth.users u on u.id=s.user_id),'[]');
  elsif action='access' then
    member=(payload->>'id')::uuid;
    if member=auth.uid() then raise exception 'You cannot change your own role'; end if;
    if payload->>'role'='remove' then delete from saloon.staff where user_id=member;
    else insert into saloon.staff values(member,payload->>'role') on conflict(user_id) do update set role=excluded.role; end if;
    insert into saloon.activity(actor,area,summary) values(auth.uid(),'Staff access',(payload->>'role')||' · '||
      coalesce((select email from auth.users where id=member),member::text));
    return '{}';
  elsif action='metrics' then
    return coalesce((select jsonb_agg(r) from (select kind,label,sum(hits) as hits
      from saloon.metrics where collection=selected and hour >=
        (date_trunc('day',now() at time zone 'Europe/Athens') - (least(366,greatest(1,(payload->>'days')::int))-1)*interval '1 day') at time zone 'Europe/Athens'
        group by kind,label order by sum(hits) desc) r),'[]');
  elsif action<>'read' then
    if expected is distinct from m.revision then raise exception 'This menu changed elsewhere. Reload before editing again.'; end if;
    case action
    when 'copy' then
      doc=m.draft;
      if payload->>'empty'='true' then doc=doc||'{"categories":[],"subcategories":[],"items":[],"combos":[],"pairings":[],"events":[],"offers":[]}'::jsonb; end if;
      insert into saloon.collections(name,draft) values(trim(payload->>'name'),doc) returning id into selected;
    when 'rename' then update saloon.collections set name=trim(payload->>'name') where id=selected;
    when 'save' then
      doc=payload->'draft';
      if not coalesce(doc ?& array['items','categories','subcategories','languages','combos','texts','settings'],false)
        or not exists(select from jsonb_array_elements(doc->'languages') l where l->>'is_visible'='true')
        or (doc#>>'{settings,show_drinks_section}'='false' and doc#>>'{settings,show_food_section}'='false')
        then raise exception 'Incomplete menu'; end if;
      update saloon.collections set draft=doc where id=selected;
    when 'restore' then
      select snapshot into strict doc from saloon.history where collection=selected and id=(payload->>'id')::bigint;
      -- A snapshot contains historical stock. Preserve today's availability by product ID.
      if m.published is not null then
        doc=jsonb_set(doc,'{items}',coalesce((
          select jsonb_agg(case when p.item is null then r.item else
            jsonb_set(r.item,'{is_sold_out}',coalesce(p.item->'is_sold_out','false')) end order by r.ord)
          from jsonb_array_elements(doc->'items') with ordinality r(item,ord)
          left join jsonb_array_elements(m.published->'items') p(item) on p.item->>'id'=r.item->>'id'
        ),'[]'));
      end if;
      update saloon.collections set draft=doc where id=selected;
    when 'discard' then
      if m.published is null then raise exception 'No publication to restore'; end if;
      update saloon.collections set draft=m.published where id=selected;
    when 'publish' then
      insert into saloon.history(collection,snapshot,note) values(selected,m.draft,left(coalesce(payload->>'note','Published'),140));
      update saloon.collections set published=draft where id=selected;
    when 'activate','schedule' then
      if m.published is null then raise exception 'Publish a version first'; end if;
      activation=now();
      if action='schedule' then
        activation=(payload->>'at')::timestamp at time zone 'Europe/Athens';
        if selected=saloon.active_id() or activation is null or activation<=now() then raise exception 'Choose an inactive collection and a future time'; end if;
      end if;
      update saloon.collections set active_from=activation where id=selected;
    when 'cancel' then update saloon.collections set active_from=null where id=selected and active_from>now();
    else raise exception 'Unknown menu operation';
    end case;
    insert into saloon.activity(actor,area,summary) values(auth.uid(),m.name,
      case action when 'save' then saloon.draft_summary(m.draft,doc)
        when 'publish' then 'Published · '||left(coalesce(payload->>'note','Menu update'),140)
        when 'restore' then 'Restored version #'||(payload->>'id')||' to draft'
        when 'schedule' then 'Scheduled for '||(payload->>'at')
        when 'copy' then 'Created '||(payload->>'name')
        when 'rename' then 'Renamed to '||(payload->>'name')
        else initcap(action) end);
    update saloon.collections set updated=now(),revision=revision+1 where id=selected;
  end if;
  return jsonb_build_object(
    'collections',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'revision',revision,
       'live',id=saloon.active_id(),'scheduled',case when active_from>now() then active_from end,
       'published',published is not null,'dirty',published is distinct from draft,'count',jsonb_array_length(draft->'items'),
       'updated',updated) order by name) from saloon.collections),
    'selected',selected,'published',(select published from saloon.collections where id=selected),
    'draft',(select draft from saloon.collections where id=selected),
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',id,'note',note,'created',created) order by id desc)
      from saloon.history where collection=selected),'[]'));
end $$;



-- Run after 202612220001_admin.sql and the original reservations migration.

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
