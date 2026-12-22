const test = require('node:test');
const assert = require('node:assert/strict');

const env = {RESEND_FROM:'Saloon <staff@example.invalid>', SALOON_STAFF_EMAIL:'team@example.invalid'};
const sample = {id:'12345678-4321-4321-abc0-000000000000',guest_name:'Anna & Elena',
  service_date:'2027-07-10',slot:'00:00',email:'guest@example.invalid',phone:'+1 202 555 0100',
  notes:'Private request\n<note>',guests:'1',kind:'Sunbeds'};

test('Reservation mail keeps guest and staff information separate in both languages', async()=>{
  const {composeMail}=await import('../server/mail.mjs');
  for(const lang of ['en','el']) {
    const booking={...sample,lang};
    for (const event_name of ['received','confirmed','rejected','cancelled','thank_you','staff']) {
      const m=composeMail({event_name,booking},env);
      const staff=event_name==='staff';
      assert.equal(m.reply_to,staff?booking.email:env.SALOON_STAFF_EMAIL);
      assert.deepEqual(m.to,[staff?env.SALOON_STAFF_EMAIL:booking.email]);
      assert.ok(m.html.includes('lang="'+(staff?'en':lang)+'"'));
      assert.ok(m.html.includes('Anna &amp; Elena'));
      assert.ok(m.html.includes('alt="Saloon Beach Bar"'));
      assert.match(m.html,/bgcolor="#30261f" style="background-color:#30261f;/);
      assert.doesNotMatch(m.html,/hero\.jpg|background-image|\sbackground=|masthead/i);
      assert.equal((m.html.match(/<img\b/g)||[]).length,1);
      assert.doesNotMatch(m.html,/MASTICHARI · KOS|ΜΑΣΤΙΧΑΡΙ · ΚΩΣ|mastichari-sunset\.png/i);
      assert.equal(m.html.includes('&lt;note&gt;'),staff);
      assert.equal(m.text.includes('Private request'),staff);
      assert.equal(m.html.includes('writereview'),event_name==='thank_you');
      assert.equal(m.html.includes('maps/search'),event_name==='confirmed');
      assert.equal(m.html.includes('mailto:'),staff);
      if (event_name!=='thank_you') {
        assert.match(m.text,/11 (Jul|Ιουλ)/);
        assert.match(m.text,/(Sunbeds · 1 guest|Ξαπλώστρες · 1 άτομο)/);
      }
    }
    assert.throws(()=>composeMail({event_name:'no_show',booking},env));
  }
});
