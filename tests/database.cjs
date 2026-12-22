// Local integration fixture. No network access or production project credentials.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const staffId = 'c2fb5cd2-1872-4c48-bdf0-e0be1549df5d';
async function fixture() {
  const sql = await PGlite.create();
  await sql.exec(`create schema auth; create schema saloon;
    create table saloon.activity(actor uuid,area text,summary text);
    create table saloon.staff(user_id uuid primary key, role text);
    insert into saloon.staff values ('${staffId}', 'owner');
    create table auth.users(id uuid primary key);
    create role anon; create role authenticated; create role service_role bypassrls;
    insert into auth.users values ('${staffId}');`);
  await sql.exec(readFileSync(join(__dirname,'../supabase/migrations/202612210001_reservations.sql'),'utf8'));
  await sql.exec(readFileSync(join(__dirname,'../supabase/migrations/202612220002_booking_tools.sql'),'utf8'));
  await sql.query('insert into public.reservation_staff values ($1)',[staffId]);
  const mail = new Map();
  const calls = [];
  let offline = false;
  const query = async (text,params=[]) => (await sql.query(text,params)).rows;
  async function transport(raw, options) {
    const url = new URL(raw);
    const body = options.body && JSON.parse(options.body);
    const params = url.searchParams;
    if (url.hostname === 'api.resend.com') {
      const key = options.headers['Idempotency-Key'];
      calls.push(key);
      if (offline) return new Response(null,{status:503});
      mail.set(key,body);
      return Response.json({id:key});
    }
    const route = url.pathname.split('/').pop();
    switch (route) {
      case 'user':
        if (options.headers.Authorization === 'Bearer demo') return Response.json({id:staffId});
        if (options.headers.Authorization === 'Bearer unlisted') return Response.json({id:crypto.randomUUID()});
        return new Response(null,{status:401});
      case 'record_reservation_delivery':
        return Response.json((await query('select record_reservation_delivery($1,$2,$3) as known',
          [body.message_id,body.outcome,body.event_time]))[0].known);
      case 'reservation_calendar':
        return Response.json((await query('select reservation_calendar($1,$2) as data',[body.staff_id,body.month_start]))[0].data);
      case 'manage_booking':
        return Response.json((await query('select manage_booking($1,$2,$3) as data',[body.staff_id,body.operation,body.fields]))[0].data);
      case 'reservation_page':
        return Response.json((await query('select reservation_page($1,$2,$3,$4,$5) as rows',
          [body.staff_id,body.state_filter,body.day_filter,body.term,body.page_number]))[0].rows);
      case 'reservation_operators':
        return Response.json(await query('select * from reservation_operators where user_id=$1',[params.get('user_id').slice(3)]));
      case 'request_reservation':
        return Response.json((await query('select request_reservation($1,$2) as result',[JSON.stringify(body.booking),body.source_hash]))[0].result);
      case 'change_reservation':
        return Response.json((await query('select change_reservation($1,$2,$3) as result',[body.booking_id,body.decision,body.staff_id]))[0].result);
      case 'claim_reservation_mail':
        return Response.json(await query('select * from claim_reservation_mail($1)',[body.booking_id]));
      case 'reservation_emails':
        await query('update reservation_emails set accepted_at=$1,provider_id=$2 where id=$3',
          [body.accepted_at,body.provider_id,params.get('id').slice(3)]);
        return new Response(null,{status:204});
      case 'reservations':
        return Response.json(await query(`select r.*, (select json_agg(e) from reservation_emails e where e.reservation_id=r.id) as reservation_emails
          from reservations r where ($1::text is null or status=$1) and ($2::date is null or service_date=$2)
          order by created_at desc, id desc limit $3 offset $4`,
          [params.get('status')?.slice(3)||null,params.get('service_date')?.slice(3)||null,params.get('limit'),params.get('offset')||0]));
      default: throw Error('Unexpected request in test');
    }
  }
  const env = {
    SUPABASE_SERVICE_ROLE_KEY:'stub', RESEND_API_KEY:'stub',
    RESEND_FROM:'Saloon <staff@example.invalid>', SALOON_STAFF_EMAIL:'staff@example.invalid'
  };
  return {sql,query,mail,calls,transport,env,setOffline:value=>{offline=value}};
}

function example(changes={}) {
  return {
    id:crypto.randomUUID(),date:'2098-06-03',time:'19:00',reservationType:'Table',guests:'3',
    firstName:'Alex',lastName:'Guest',phone:'+30 210 000 0000',lang:'en',email:crypto.randomUUID()+'@example.invalid',
    consent:'on',message:'A table near the beach', ...changes
  };
}
module.exports={fixture,example};
