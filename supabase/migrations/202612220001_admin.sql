-- After the menu migrations. Combined installations use the two dashboard migrations in order.
begin;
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

commit;
