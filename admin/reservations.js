'use strict';

const reservationInbox = (() => {
  const byId = id => document.getElementById(id);
  const search = byId('booking-search');
  let typing;
  const filters = { status:byId('booking-status'), date:byId('booking-date') };
  const labels = {
    pending:'Pending',confirmed:'Confirmed',completed:'Completed',no_show:'No-show',
    cancelled:'Cancelled',rejected:'Declined'
  };
  const actions = {
    confirmed:['Confirm','Confirm this reservation and email the guest.'],
    rejected:['Decline','Decline this request and email the guest.'],
    cancelled:['Cancel booking','Cancel the confirmed reservation and email the guest.'],
    completed:['Mark completed','Record that the guest visited. No email will be sent. Open Completed to choose whether to send a thank-you.'],
    no_show:['No-show','Mark as a no-show. No follow-up email will be sent.'],
    thank_you:['Send thank-you','Email the guest a thank-you with a link to share an honest Google review. This can only be sent once.'],
    skip:['Close without email','Finish this visit without sending a thank-you. This is final.']
  };
  const mailLabels = { staff:'Staff alert',received:'Receipt',confirmed:'Confirmation',
    rejected:'Decline',cancelled:'Cancellation',thank_you:'Thank-you' };
  const dialog = byId('decision-dialog');
  const list = byId('booking-list');
  const info = byId('booking-info');
  const badge = byId('pending-count');
  let page = 0, timer, generation = 0, newest, busy = false, previous;
  let rows = [];

  const editor=byId('booking-editor');
  let calendar, month='', unavailable=false;
  const localDate = date=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Athens'}).format(date);
  function expired(b) {
    const now=new Date(calendar.now);
    const hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Athens',hour:'2-digit',hourCycle:'h23'}).format(now);
    return b.service_date<calendar.today || (b.service_date===calendar.today && b.slot!=='00:00' && b.slot.slice(0,2)<=hour);
  }
  function totals(slots) {
    const sum=key=>slots.reduce((n,row)=>n+row[key],0);
    return {bookings:sum('bookings'),pending:sum('pending'),guests:sum('guests'),plus:slots.some(s=>s.approximate)?'+':''};
  }
  function countText(n,label,plus='') {
    return n+plus+' '+label+(n===1?'':'s');
  }
  function dashboard() {
    const box=byId('todayBookings');
    if (!box) return;
    byId('openToday').onclick=()=>selectDay(calendar?.today||localDate(new Date()));
    const b=box.querySelector('b'), detail=box.querySelector('small');
    if (!calendar) {
      b.textContent='—';
      detail.textContent=unavailable?'Reservations unavailable':'Checking today’s arrivals';
      return;
    }
    const t=totals(calendar.slots.filter(s=>s.day===calendar.today));
    b.textContent=t.bookings;
    detail.textContent=countText(t.guests,'guest',t.plus)+' · '+t.pending+' pending';
  }
  function selectDay(day) {
    filters.date.value=day;
    filters.status.value=search.value='';
    month=day.slice(0,7);
    resetPage();
  }
  function drawCalendar() {
    byId('booking-limits').hidden=studio.role!=='owner'||!calendar?.manager;
    byId('booking-new').disabled=!calendar;
    byId('booking-schedule').hidden=!calendar;
    dashboard();
    if (!calendar) { delete byId('month-grid').dataset.grid; byId('month-grid').replaceChildren(); byId('booking-usage').replaceChildren(); return; }
    month=calendar.month;
    const start=new Date(month+'-01T12:00Z');
    byId('month-name').textContent=start.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
    byId('month-back').disabled=month==='2000-01';
    byId('month-forward').disabled=month==='2099-12';
    const end=new Date(start); end.setUTCMonth(end.getUTCMonth()+1,0);
    const selected=filters.date.value || (calendar.today.startsWith(month)?calendar.today:'');
    const slots=calendar.slots;
    let grid=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(s=>'<span>'+s+'</span>').join('');
    grid+='<i></i>'.repeat((start.getUTCDay()+6)%7);
    for(let i=1;i<=end.getUTCDate();i++) {
      const day=month+'-'+String(i).padStart(2,'0');
      const t=totals(slots.filter(s=>s.day===day));
      grid+=`<button data-day="${day}" aria-pressed="${day===filters.date.value}" ${day===calendar.today?'aria-current="date"':''}
        aria-label="${day}, ${countText(t.bookings,'booking')}, ${countText(t.guests,'guest',t.plus)}, ${t.pending} pending">
        ${i}<small>${t.bookings||t.pending?t.bookings+' · '+t.guests+t.plus:''}${t.pending?' <strong>'+t.pending+'</strong>':''}</small></button>`;
    }
    const target=byId('month-grid');
    if (target.dataset.grid!==grid) { target.innerHTML=grid; target.dataset.grid=grid; }
    const {basis,tables,sunbeds}=calendar.limits;
    const usage=byId('booking-usage');
    const daySlots=slots.filter(s=>s.day===selected);
    const t=totals(daySlots);
    const report=(kind,cap)=>{
      const group=daySlots.filter(s=>s.kind===kind);
      const lines=basis==='day'?[{...totals(group),slot:'Day'}]:group.sort((a,b)=>(a.slot==='00:00'?'24':a.slot).localeCompare(b.slot==='00:00'?'24':b.slot));
      return '<div><b>'+kind+' · '+(cap===null?'No limit':cap+' guests / '+basis)+'</b>'+
        lines.map(row=>`<span class="${cap!==null&&row.guests>=cap?'attention':''}">${row.slot==='00:00'?'Midnight':row.slot} · ${row.guests}${row.plus||row.approximate?'+':''}${cap===null?'':' / '+cap} guests${row.pending?' · '+row.pending+' pending':''}</span>`).join('')+'</div>';
    };
    usage.innerHTML=selected?`<p>${selected===calendar.today?'Today':selected} · ${countText(t.bookings,'booking')} · ${countText(t.guests,'guest',t.plus)} · ${t.pending} pending</p>`+report('Table',tables)+report('Sunbeds',sunbeds):'Select a date to see capacity.';
  }
  function moveMonth(delta) {
    const d=new Date(month+'-01T12:00Z');
    d.setUTCMonth(d.getUTCMonth()+delta);
    month=d.toISOString().slice(0,7);
    filters.date.value='';
    resetPage();
  }
  byId('month-back').onclick=()=>moveMonth(-1);
  byId('month-forward').onclick=()=>moveMonth(1);
  byId('month-grid').onclick=e=>{
    const button=e.target.closest('[data-day]');
    if (button) selectDay(button.dataset.day);
  };
  filters.date.addEventListener('change',()=>{month=filters.date.value.slice(0,7);});

  function editBooking(decision,b={}) {
    if (!calendar || busy) return;
    const limits=decision==='limits', creating=decision==='create', website=b.source==='Website';
    const id=b.id||crypto.randomUUID();
    const guestCount=b.guests==='6+'?'':b.guests||2;
    const title=limits?'Guest capacity':creating?'New booking':'Edit booking';
    const input=(key,label,value,attributes='')=>`<label>${label}<input class="input" name="${key}" value="${esc(String(value??''))}" ${attributes}></label>`;
    const select=(key,label,value,choices)=>`<label>${label}<select class="select" name="${key}">${choices.map(([k,text])=>`<option value="${k}" ${k===value?'selected':''}>${text}</option>`).join('')}</select></label>`;
    const hours=[...Array.from({length:16},(_,i)=>String(i+8).padStart(2,'0')+':00'),'00:00'];
    const cap=calendar.limits;
    const count='type="number" min="0" max="9999" placeholder="No limit"';
    const currentHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Athens',hour:'2-digit',hourCycle:'h23'}).format(new Date(calendar.now));
    const day=b.service_date||filters.date.value||calendar.today;
    const next=hours.find(h=>h.slice(0,2)>currentHour)||'00:00';
    editor.innerHTML=`<form autocomplete="off"><h2 id="editor-heading">${title}</h2>
      <p>${limits?'Count confirmed and completed guests. Leave a field empty for no limit. Zero closes bookings. Existing bookings stay in place.':creating?'Saved as confirmed. No email will be sent.':'Status stays the same. Contact the guest yourself about changes.'}</p>
      <div class="booking-fields">${limits?
        select('basis','Apply limits',cap.basis,[['hour','Per arrival hour'],['day','Per service day']])+
        input('tables','Table guests',cap.tables,count)+input('sunbeds','Sunbed guests',cap.sunbeds,count):
        (creating?select('source','Source','Phone',[['Phone','Phone'],['Walk-in','Walk-in']]):'')+
        input('name','Guest name',b.guest_name,'required maxlength="141"')+
        select('kind','Type',b.kind,[['Table','Table'],['Sunbeds','Sunbeds']])+
        input('guests',b.guests==='6+'?'Guests (request says 6+)':'Guests',guestCount,'type="number" min="1" max="999" required')+
        input('date','Service date',day,'type="date" min="2000-01-01" max="2099-12-31" required')+
        select('time','Arrival · Kos',b.slot||(day===calendar.today?next:'19:00'),hours.map(h=>[h,h==='00:00'?'00:00 next day':h]))+
        input('phone','Phone',b.phone,'type="tel" maxlength="30" '+(website?'required':''))+
        input('email','Email',b.email,'type="email" maxlength="254" '+(website?'required':''))+
        select('lang','Language',b.lang,[['en','English'],['el','Greek']])+
        '<label class="wide">Notes<textarea class="input" maxlength="1500" name="notes">'+esc(b.notes||'')+'</textarea></label>'}
      </div>
      <p class="attention" role="alert"></p>
      <div class="booking-actions"><button type="button" class="btn btn-ghost">Cancel</button>
        <button type="submit" class="btn btn-olive">${creating?'Save confirmed booking':'Save changes'}</button></div></form>`;
    const form=editor.querySelector('form');
    if(creating) form.elements.source.onchange=()=>{
      if(form.elements.date.value===calendar.today) form.elements.time.value=form.elements.source.value==='Walk-in' && +currentHour>=8?currentHour+':00':next;
    };
    form.querySelector('[type=button]').onclick=()=>editor.close();
    const sessionTimer=timer;
    editor.oncancel=e=>{if(busy)e.preventDefault();};
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy||sessionTimer!==timer) return;
      const fields=Object.fromEntries(new FormData(form));
      if(limits) for(const key of ['tables','sunbeds']) fields[key]=fields[key]===''?null:Number(fields[key]);
      generation++;
      busy=form.inert=true;
      try {
        await api('PATCH',{decision,id,version:b.updated_at,...fields});
        if(sessionTimer!==timer) return;
        editor.close();
        showToast(limits?'Capacity updated':creating?'Booking confirmed':'Booking updated');
        if(!limits) selectDay(fields.date);
      } catch(error) {
        form.querySelector('[role=alert]').textContent=error.message;
      } finally {
        if(sessionTimer===timer) {busy=form.inert=false; refresh();}
      }
    };
    editor.showModal();
  }
  byId('booking-new').onclick=()=>editBooking('create');
  byId('booking-limits').onclick=()=>editBooking('limits');

  async function api(method, body) {
    const { data:{session} } = await sb.auth.getSession();
    if (!session) throw new Error('Please sign in again.');
    const params = new URLSearchParams({month,status:filters.status.value,date:filters.date.value,page});
    const result = await fetch('/api/reservations' + (body ? '' : '?' + params), {
      method, cache:'no-store', signal:AbortSignal.timeout(20000),
      headers:{ ...(method === 'GET' && search.value.trim() ? {'X-Booking-Search':encodeURIComponent(search.value.trim())} : {}), Authorization:'Bearer ' + session.access_token, 'Content-Type':'application/json' },
      body:body ? JSON.stringify(body) : undefined
    });
    if (result.status === 403) throw new Error('Your account needs reservation staff access.');
    if (result.status === 401) throw new Error('Session expired. Sign in again.');
    if (result.status === 400) throw new Error('Check the name, date, phone, email and guest count.');
    if (result.status === 409) {
      const data = await result.json();
      const errors={expired:'This time has passed. Choose a future arrival.',unknown:'Enter exact guest counts for existing 6+ bookings in this period first.',capacity:'Guest limit reached. Choose another time or day.',exact:'Enter an exact guest count before confirming.',invalid:'Check the booking details. Website bookings need both contacts and an April–October date.'};
      if(errors[data.error]) throw new Error(errors[data.error]);
      throw new Error(data.error === 'early' ? 'Wait until the scheduled visit to record attendance.' :
        'Another action has already been saved. Refresh the list.');
    }
    if (!result.ok) throw new Error('Reservations unavailable. Please refresh.');
    return result.json();
  }

  function timing(b) {
    const day = new Date(b.service_date.slice(0,10) + 'T00:00:00Z');
    const date = day.toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short',year:'numeric'});
    return date + ' · ' + (b.slot === '00:00' ? '00:00 next day' : b.slot);
  }

  function mailSummary(b) {
    return b.reservation_emails.map(mail => {
      const stale = (['received','staff'].includes(mail.event) && (b.status !== 'pending'||expired(b))) ||
        (mail.event === 'confirmed' && (b.status !== 'confirmed'||expired(b)));
      let state = mail.attempts ? 'retry pending' : 'queued';
      if (mail.accepted_at) state = mail.delivery?.replace('_',' ') || 'accepted';
      else if (stale) state = 'superseded';
      else if (mail.attempts >= 9 || Date.now()-Date.parse(mail.created_at) > 23*3600000) state = 'needs attention';
      return '<span class="' + (['needs attention','failed','bounced','suppressed','complained'].includes(state) ? 'attention' : '') + '">' +
        esc(mailLabels[mail.event]) + ' · ' + esc(state) + '</span>';
    }).join('');
  }

  function card(b, index) {
    let choices = [];
    const manual=b.source!=='Website', past=expired(b);
    if (b.status === 'pending') choices=past?['rejected']:['confirmed','rejected'];
    if (b.status === 'confirmed') choices=past?['completed','no_show','cancelled']:['cancelled'];
    if (!manual && b.status === 'completed' && b.follow_up === 'none') choices = ['thank_you','skip'];
    const buttons = choices.map((key,i) => {
      const style = ['rejected','cancelled'].includes(key) ? 'btn-danger' : i === 0 ? 'btn-olive' : 'btn-ghost';
      return `<button class="btn ${style}" data-index="${index}" data-action="${key}">${actions[key][0]}</button>`;
    }).join('');
    return `<article class="booking-card">
      <div>
        <div class="booking-meta"><span>${esc(labels[b.status])}</span> #${esc(b.id.slice(0,8).toUpperCase())} · ${esc(b.lang.toUpperCase())} · ${esc(b.source)}</div>
        <h2>${esc(b.guest_name)}</h2>
        <a href="mailto:${esc(b.email)}">${esc(b.email)}</a>
        <a href="tel:${esc(b.phone.replace(/[^+0-9]/g,''))}">${esc(b.phone)}</a>
      </div>
      <div>
        <strong>${esc(timing(b))}</strong>
        <p>${esc(b.kind)} · ${esc(b.guests)} ${b.guests==='1'?'guest':'guests'}</p>
        <p class="booking-note">${esc(b.notes)}</p>
      </div>
      <div class="booking-actions">
        ${b.status==='pending'&&past?'<small class="attention">Arrival has passed. Edit the time to confirm.</small>':''}
        ${['pending','confirmed'].includes(b.status)?'<button class="btn btn-ghost" data-index="'+index+'" data-action="edit">Edit</button>':''}
        ${buttons}
        ${b.follow_up==='skipped'?'Closed without follow-up':''}
        ${!manual && b.status==='completed' && b.follow_up==='none'?'<small>Only send after the visit. Invite honest feedback regardless of rating.</small>':''}
      </div>
      <div class="mail-summary">${mailSummary(b)}</div>
    </article>`;
  }

  async function refresh() {
    if (!timer || busy) return;
    const run = ++generation;
    try {
      const data = await api('GET');
      if (run !== generation) return;
      unavailable=false;
      calendar=data.calendar;
      drawCalendar();
      rows = data.rows;
      const snapshot = JSON.stringify([rows,rows.map(expired)]);
      if (snapshot !== previous) list.innerHTML = rows.map(card).join('');
      previous = snapshot;
      if (newest !== undefined && data.latest && newest !== data.latest && (data.pending > Number(badge.dataset.count) || data.latestAt > (badge.dataset.last || ''))) {
        showToast('New reservation request');
      }
      newest = data.latest;
      badge.dataset.last = data.latestAt || '';
      badge.hidden = !data.pending;
      badge.dataset.count = data.pending;
      badge.textContent = data.pending === 100 ? '99+' : data.pending;
      document.title = (data.pending ? '(' + badge.textContent + ') ' : '') + 'Saloon | Staff dashboard';
      info.textContent = rows.length ? 'Updated ' + new Date().toLocaleTimeString('en-GB',{timeZone:'Europe/Athens'}) +
        ' · Refreshes every 30 seconds · Accepted means the mail provider accepted the message.' : 'No reservations match these filters.';
      byId('booking-pages').hidden = !page && !data.more;
      byId('booking-prev').disabled = page === 0;
      byId('booking-next').disabled = !data.more;
      byId('booking-page').textContent = 'Page ' + (page + 1);
    } catch (error) {
      if (run !== generation) return;
      rows=[];
      calendar=null;
      unavailable=true;
      drawCalendar();
      if(/account|expired/.test(error.message)) {
        if(editor.open) editor.close();
        editor.replaceChildren();
        if(dialog.open) dialog.close('cancel');
        byId('decision-guest').textContent='';
      }
      list.replaceChildren();
      previous = undefined;
      badge.hidden = true;
      byId('booking-pages').hidden = true;
      info.textContent = error.message;
    }
  }

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button || busy) return;
    const b = rows[button.dataset.index], decision = button.dataset.action;
    if (decision==='edit') return editBooking('edit',b);
    const [label,detail] = actions[decision];
    byId('decision-title').textContent = label;
    byId('decision-guest').textContent = b.guest_name + ' · ' + timing(b) + ' · ' + b.kind;
    byId('decision-detail').textContent = b.source==='Website'?detail:label+' for this '+b.source+' booking. No email will be sent.';
    byId('decision-submit').textContent = label;
    dialog.returnValue = '';
    dialog.showModal();
    const sessionTimer = timer;
    dialog.addEventListener('close', async () => {
      if (dialog.returnValue !== 'approve' || timer !== sessionTimer) return;
      busy = true;
      generation++;
      list.inert = true;
      info.textContent = 'Saving…';
      try {
        await api('PATCH',{id:b.id,decision,version:b.updated_at});
        if (timer === sessionTimer) showToast(decision === 'completed' && b.source==='Website' ? 'Saved · Find follow-up options under Completed' : 'Saved · ' + label);
      } catch (error) {
        if (timer === sessionTimer) showToast(error.message);
      } finally {
        if (timer === sessionTimer) {
          busy = false;
          list.inert = false;
          await refresh();
          setTimeout(refresh, 3000);
        }
      }
    }, {once:true});
  });

  function resetPage() { clearTimeout(typing); page = 0; refresh(); }
  search.addEventListener('input', () => {
    clearTimeout(typing);
    generation++;
    typing = setTimeout(resetPage, 300);
  });
  for (const filter of Object.values(filters)) filter.addEventListener('change',resetPage);
  byId('booking-today').onclick=()=>selectDay(calendar?.today||localDate(new Date()));
  byId('booking-clear').onclick = () => { filters.date.value = ''; resetPage(); };
  byId('booking-prev').onclick = () => { page--; refresh(); };
  byId('booking-next').onclick = () => { page++; refresh(); };
  byId('refresh-bookings').onclick = refresh;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  return {
    dashboard,
    start() {
      if (timer) return;
      info.textContent = 'Loading reservations…';
      timer = setInterval(() => { if (!document.hidden) refresh(); },30000);
      resetPage();
    },
    stop() {
      clearInterval(timer);
      clearTimeout(typing);
      search.value = '';
      timer = newest = previous = undefined;
      generation++;
      rows = [];
      month='';
      calendar=null;
      unavailable=false;
      if(editor.open) editor.close();
      editor.replaceChildren();
      drawCalendar();
      busy = list.inert = false;
      list.replaceChildren();
      if (dialog.open) dialog.close('cancel');
      byId('decision-guest').textContent = '';
      info.textContent = '';
      filters.status.value = 'pending';
      filters.date.value = '';
      badge.hidden = byId('booking-pages').hidden = true;
      document.title = 'Saloon | Staff dashboard';
    }
  };
})();
