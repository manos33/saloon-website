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

  async function api(method, body) {
    const { data:{session} } = await sb.auth.getSession();
    if (!session) throw new Error('Please sign in again.');
    const params = new URLSearchParams({status:filters.status.value,date:filters.date.value,page});
    const result = await fetch('/api/reservations' + (body ? '' : '?' + params), {
      method, cache:'no-store', signal:AbortSignal.timeout(20000),
      headers:{ ...(method === 'GET' && search.value.trim() ? {'X-Booking-Search':encodeURIComponent(search.value.trim())} : {}), Authorization:'Bearer ' + session.access_token, 'Content-Type':'application/json' },
      body:body ? JSON.stringify(body) : undefined
    });
    if (result.status === 403) throw new Error('Your account needs reservation staff access.');
    if (result.status === 401) throw new Error('Session expired. Sign in again.');
    if (result.status === 409) {
      const data = await result.json();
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
      const stale = (['received','staff'].includes(mail.event) && b.status !== 'pending') ||
        (mail.event === 'confirmed' && b.status !== 'confirmed');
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
    if (b.status === 'pending') choices = ['confirmed','rejected'];
    if (b.status === 'confirmed') choices = ['completed','no_show','cancelled'];
    if (b.status === 'completed' && b.follow_up === 'none') choices = ['thank_you','skip'];
    const buttons = choices.map((key,i) => {
      const style = i === 0 ? 'btn-olive' : ['rejected','cancelled'].includes(key) ? 'btn-danger' : 'btn-ghost';
      return `<button class="btn ${style}" data-index="${index}" data-action="${key}">${actions[key][0]}</button>`;
    }).join('');
    return `<article class="booking-card">
      <div>
        <div class="booking-meta"><span>${esc(labels[b.status])}</span> #${esc(b.id.slice(0,8).toUpperCase())} · ${esc(b.lang.toUpperCase())}</div>
        <h2>${esc(b.guest_name)}</h2>
        <a href="mailto:${esc(b.email)}">${esc(b.email)}</a>
        <a href="tel:${esc(b.phone.replace(/[^+0-9]/g,''))}">${esc(b.phone)}</a>
      </div>
      <div>
        <strong>${esc(timing(b))}</strong>
        <p>${esc(b.kind)} · ${esc(b.guests)} ${b.guests==='1'?'guest':'guests'}</p>
        <p class="booking-note">${esc(b.notes)}</p>
      </div>
      <div class="booking-actions">${buttons}
        ${b.follow_up==='skipped'?'Closed without follow-up':''}
        ${b.status==='completed' && b.follow_up==='none'?'<small>Only send after the visit. Invite honest feedback regardless of rating.</small>':''}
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
      rows = data.rows;
      const snapshot = JSON.stringify(rows);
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
    const [label,detail] = actions[decision];
    byId('decision-title').textContent = label;
    byId('decision-guest').textContent = b.guest_name + ' · ' + timing(b) + ' · ' + b.kind;
    byId('decision-detail').textContent = detail;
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
        await api('PATCH',{id:b.id,decision});
        if (timer === sessionTimer) showToast(decision === 'completed' ? 'Saved · Find follow-up options under Completed' : 'Saved · ' + label);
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
  byId('booking-today').onclick = () => {
    filters.date.value = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Athens'}).format(new Date());
    resetPage();
  };
  byId('booking-clear').onclick = () => { filters.date.value = ''; resetPage(); };
  byId('booking-prev').onclick = () => { page--; refresh(); };
  byId('booking-next').onclick = () => { page++; refresh(); };
  byId('refresh-bookings').onclick = refresh;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  return {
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
