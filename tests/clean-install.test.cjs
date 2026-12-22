const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const read=name=>require('node:fs').readFileSync(require('node:path').join(__dirname,'../supabase',name),'utf8');

test('New Saloon database, private owner access and accidental re-install protection',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;
    insert into auth.users values (auth.uid(),'owner@example.invalid');
    create schema storage; create table storage.objects(bucket_id text);
    create table storage.buckets(id text primary key,name text, public boolean);`);
  const sql=read('clean-install.sql');
  assert.ok(sql.includes(read('migrations/202612210001_reservations.sql').replace(/^(begin|commit);[ \t]*$/gmi,'')));
  try {await db.exec(sql);} catch(e){throw Error(e.message+' at '+e.position);}
  await assert.rejects(db.exec(sql), /Existing Saloon data/);
  await db.exec('rollback');
  // The SQL editor copy may already contain the owner's UUID. Use only a fixture ID here.
  const ownerSql=read('first-owner.sql').replace(/owner_id uuid := '(?:REPLACE_WITH_OWNER_UUID|[0-9a-f-]{36})'/i,
    "owner_id uuid := '00000000-0000-4000-8000-000000000001'");
  await db.exec(ownerSql);
  const check=(await db.query(read('check-project.sql'))).rows[0];
  assert.ok(Object.values(check).every(Boolean));
  await db.exec('set role service_role');
  assert.equal((await db.query('select * from public.reservation_operators')).rows.length,1);
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select * from public.reservations'),/permission denied/);
  const {rows:[{data}]}=await db.query("select public.saloon_studio('read') as data");
  assert.ok(data.draft.items.length>200);
  t.diagnostic(data.draft.items.length+' draft products');
  // The combined upgrade is safe for an installation that already contains menu and booking records.
  await db.exec("reset role; insert into public.reservations(id,service_date,slot,kind,guests,guest_name,email,phone,notes,lang) values(gen_random_uuid(),'2099-05-01','10:00','Table','2','Example','','','','en')");
  await db.exec(read('upgrade-admin.sql'));
  assert.equal((await db.query('select source from public.reservations')).rows[0].source,'Website');
  await db.exec('set role service_role');
  const owner='00000000-0000-4000-8000-000000000001';
  const [{calendar}]=(await db.query("select public.reservation_calendar($1,'2099-05-01') calendar",[owner])).rows;
  assert.equal(calendar.slots[0].pending,1);
  assert.equal(calendar.manager,true);
  await db.query("select public.manage_booking($1,'limits',$2)",[owner,{tables:40,sunbeds:null,basis:'hour'}]);
  await db.exec('set role authenticated');
  const [{log}]=(await db.query("select public.saloon_studio('activity') as log")).rows;
  assert.equal(log[0].actor,'owner@example.invalid');
  assert.match(log[0].summary,/Tables 40/);
  const updated=(await db.query("select public.saloon_studio('read') as data")).rows[0].data;
  assert.deepEqual(updated.draft,data.draft);
});
