const test = require('node:test');
const assert = require('node:assert/strict');
const {fixture,example} = require('./database.cjs');

test('Reservation API, permissions, mail and staff decisions', async t=>{
  const { handle, parseBooking, database } = await import('../server/reservations.mjs');
  const {sendPending} = await import('../server/mail.mjs');
  const f = await fixture();
  t.after(()=>f.sql.close());
  const api = async (method, body, token,ip='test')=>{
    const req = new Request('https://example.invalid/api/reservations',{
      method,headers:{ 'Content-Type':'application/json', ...(token && {authorization:'Bearer '+token}) },
      body:JSON.stringify(body)
    });
    return handle(req,{ip},f.env,f.transport);
  };
  const submit = b=>api('POST',b);
  const act = (b,decision)=>api('PATCH',{id:b.id,decision},'demo');
  const yesterday = b=>f.query("update reservations set service_date='2020-07-26' where id=$1",[b.id]);
  const messages = b=>[...f.mail.values()].filter(m=>m.to.includes(b.email));

  await t.test('Guest data is not accessible to anonymous or non-staff accounts',async()=>{
    assert.equal((await api('GET')).status,401);
    assert.equal((await api('GET',undefined,'bad')).status,401);
    assert.equal((await api('GET',undefined,'unlisted')).status,403);
    assert.equal((await api('PATCH',{},'unlisted')).status,403);
    for(const role of ['anon','authenticated']) {
      await f.sql.exec('set role '+role);
      await assert.rejects(f.query('select * from reservations'), /permission denied/);
      await assert.rejects(f.query('select * from claim_reservation_mail(null)'), /permission denied/);
      await f.sql.exec('reset role');
    }
    await f.sql.exec('set role service_role');
  });

  await t.test('Validates the request and throttles mail abuse',async()=>{
    for(const invalid of [{consent:''},{date:'2098-11-15'},{date:'2098-06-31'},{date:'2000-07-04'},
      {time:'07:00'},{email:'guest@example.com,other@example.com'},{website:'spam'},{guests:'50'}]){
      assert.equal((await submit(example(invalid))).status,400);
    }
    const today = new Date('2027-06-10T12:05:00Z');
    assert.equal(parseBooking(example({date:'2027-06-10',time:'15:00'}),today),null);
    assert.ok(parseBooking(example({date:'2027-06-10',time:'00:00'}),today));
    const email = 'limit@example.invalid';
    for (let i=0;i<4;i++) assert.equal((await api('POST',example({email,firstName:'Guest '+i}),null,'limits')).status,i===3?429:200);
  });

  await t.test('Duplicate requests and competing decisions cannot double-send',async()=>{
    const b = example({message:'<script>test</script>'});
    for(let i=0;i<2;i++) assert.equal((await submit(b)).status,200);
    assert.equal(messages(b).length,1);
    assert.ok(messages(b)[0].text.includes('pending'));
    assert.match(messages(b)[0].text,/3 Jun 2098/);
    const alert = [...f.mail.values()].find(m=>m.reply_to===b.email);
    assert.ok(alert.html.includes('&lt;script&gt;'));
    assert.equal((await act(b,'thank_you')).status,409);
    assert.equal((await act(b,'confirmed')).status,200);
    assert.equal((await act(b,'rejected')).status,409);
    assert.equal((await act(b,'completed')).status,409);
    await yesterday(b);
    assert.equal((await act(b,'completed')).status,200);
    assert.equal(messages(b).length,2);
    assert.equal((await act(b,'thank_you')).status,200);
    assert.equal((await act(b,'thank_you')).status,409);
    assert.equal(messages(b).length,3);
    assert.match(messages(b)[2].text,/writereview/);
  });

  await t.test('Declines, cancellations, no-shows and skipped visits never receive review links',async()=>{
    for (const outcome of ['rejected','cancelled','no_show','skip']){
      const b = example({lang:'el',time:'00:00'});
      assert.equal((await submit(b)).status,200);
      assert.match(messages(b)[0].text,/Λάβαμε/);
      if (outcome!=='rejected') assert.equal((await act(b,'confirmed')).status,200);
      await yesterday(b);
      if (outcome==='skip') assert.equal((await act(b,'completed')).status,200);
      assert.equal((await act(b,outcome)).status,200);
      assert.equal((await act(b,'thank_you')).status,409);
      assert.ok(messages(b).every(m=>!m.text.includes('writereview')));
      if(outcome==='rejected') assert.match(messages(b)[1].text,/Δεν μπορούμε/);
    }
  });

  await t.test('Search, filters, duplicate with a new UUID and role revocation',async()=>{
    const b=example({firstName:'Daphne', reservationType:'Sunbeds',phone:'+30 699 501 0033'});
    assert.equal((await submit(b)).status,200);
    await submit({...b,id:crypto.randomUUID()});
    const find=term=>handle(new Request('https://example.invalid/api/reservations?status=pending&date='+b.date,
      {headers:{authorization:'Bearer demo','X-Booking-Search':encodeURIComponent(term)}}),{},f.env,f.transport);
    for(const term of ['daph',b.email,'699501']) {
      const result=await (await find(term)).json();
      assert.deepEqual(result.rows.map(row=>row.id),[b.id]);
      assert.equal(result.rows[0].reservation_emails.length,2);
    }
    await f.sql.exec("reset role; update saloon.staff set role='colleague'; set role service_role");
    assert.equal((await find('daph')).status,403);
    assert.equal((await act(b,'confirmed')).status,403);
    await f.sql.exec("reset role; update saloon.staff set role='owner'; set role service_role");
  });

  await t.test('Only signed delivery events update the job and late retries cannot roll it back',async()=>{
    const {receive}=await import('../netlify/functions/reservation-delivery.mjs');
    const {createHmac,randomBytes}=require('node:crypto');
    const secret=randomBytes(32);
    const env={...f.env,RESEND_WEBHOOK_SECRET:'whsec_'+secret.toString('base64')};
    const b=example();
    await submit(b);
    const [{provider_id}]=await f.query("select provider_id from reservation_emails where reservation_id=$1 and event='received'",[b.id]);
    const send=(state,delay,bad=false)=>{
      const time=String(Math.floor(Date.now()/1000));
      const body=JSON.stringify({type:'email.'+state,created_at:new Date(Date.now()-delay).toISOString(),
        data:{email_id:provider_id,tags:{source:'saloon_reservations'}}});
      const signature=createHmac('sha256',secret).update('test.'+time+'.'+body).digest('base64');
      return receive(new Request('https://example.invalid/',{method:'POST',body:bad?body+' ':body,
        headers:{'svix-id':'test','svix-timestamp':time,'svix-signature':'v1,'+signature}}),env,f.transport);
    };
    assert.equal((await send('delivered',0,true)).status,401);
    assert.equal((await send('delivered',0)).status,204);
    assert.equal((await send('delivery_delayed',30000)).status,204);
    assert.equal((await f.query('select delivery from reservation_emails where provider_id=$1',[provider_id]))[0].delivery,'delivered');
  });

  await t.test('Provider outages leave bookings intact and retries reuse keys',async()=>{
    const b=example();
    f.setOffline(true);
    assert.equal((await submit(b)).status,200);
    const failedKeys = f.calls.slice(-2);
    f.setOffline(false);
    assert.equal(messages(b).length,0);
    const data=await (await api('GET',undefined,'demo')).json();
    assert.ok(data.rows.some(row=>row.id===b.id));
    await f.query("update reservation_emails set next_attempt=now() where reservation_id=$1",[b.id]);
    await sendPending(database(f.env,f.transport),f.env,null,f.transport);
    assert.deepEqual(f.calls.slice(-2),failedKeys);
    assert.equal(messages(b).length,1);
    assert.equal((await f.query('select * from reservation_emails where accepted_at is null')).length,0);
  });
});
