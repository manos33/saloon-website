const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture,example}=require('./database.cjs');

test('Calendar, manual bookings, limits, stale edits, expiry and staff roles',async t=>{
  const f=await fixture();
  t.after(()=>f.sql.close());
  const {handle}=await import('../server/reservations.mjs');
  async function send(body,method=body?'PATCH':'GET') {
    const response=await handle(new Request('https://example.invalid/api/reservations?month=2098-06',{
      method,headers:{'Content-Type':'application/json',authorization:'Bearer demo'},body:JSON.stringify(body)
    }),{},f.env,f.transport);
    return response.json();
  }
  const limits={decision:'limits',basis:'hour',tables:5,sunbeds:null};
  const b={id:crypto.randomUUID(),date:'2098-06-03',time:'19:00',kind:'Table',source:'Phone',lang:'en',
    guests:'4',name:'Test guest',decision:'create'};
  const success=async(...args)=>assert.deepEqual(await send(...args),{success:true});
  await f.sql.exec('set role service_role');
  await success(limits);
  await success(b);
  const {calendar,rows}=await send();
  assert.equal(calendar.slots[0].guests,4);
  assert.equal(rows[0].source,'Phone');
  const other={...b,id:crypto.randomUUID(),source:'Walk-in'};
  assert.equal((await send(other)).error,'capacity');
  await success({...other,time:'20:00'});
  const edit={...b,decision:'edit',guests:'3',version:rows[0].updated_at};
  await success(edit);
  assert.equal((await send(edit)).error,'conflict');
  await success({...limits,basis:'day'});
  assert.equal((await send({...other,id:crypto.randomUUID(),time:'21:00'})).error,'capacity');
  await success({id:b.id,decision:'cancelled'});
  assert.equal(f.calls.length,0);
  const web=example();
  await success(web,'POST');
  const confirm={id:web.id,decision:'confirmed'};
  assert.equal((await send(confirm)).error,'capacity');
  await f.query("update reservations set service_date='2020-06-08' where id=$1",[web.id]);
  assert.equal((await send(confirm)).error,'expired');
  assert.equal(f.calls.length,2);
  await f.sql.exec("reset role; update saloon.staff set role='reservations'; delete from reservation_staff; set role service_role");
  assert.equal((await send(limits)).error,'forbidden');
  assert.equal((await send()).calendar.manager,false);
  await success({...b,id:crypto.randomUUID(),kind:'Sunbeds'});
  const large=example({reservationType:'Sunbeds',guests:'6+'});
  await success(large,'POST');
  const largeConfirm={decision:'confirmed',id:large.id};
  await f.sql.exec("reset role; update saloon.staff set role='owner'; insert into reservation_staff select user_id from saloon.staff; set role service_role");
  await success({...limits,sunbeds:15});
  assert.equal((await send(largeConfirm)).error,'exact');
  await success(limits);
  await success(largeConfirm);
  await success({...limits,sunbeds:15});
  assert.equal((await send({...other,id:crypto.randomUUID(),kind:'Sunbeds'})).error,'unknown');
  await success(limits);
  const request=example({reservationType:'Sunbeds'});
  await success(request,'POST');
  f.setOffline(true);
  await success({decision:'confirmed',id:request.id});
  await f.query("update reservations set service_date='2020-06-08' where id=$1",[request.id]);
  await f.query("update reservation_emails set next_attempt=now() where reservation_id=$1",[request.id]);
  assert.deepEqual(await f.query("select * from claim_reservation_mail($1)",[request.id]),[]);
  await f.sql.exec('reset role');
  assert.ok((await f.query('select * from saloon.activity')).length>=7);
});
