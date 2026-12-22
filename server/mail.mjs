const admin = 'https://saloonbeachbar.com/admin/#reservations';
const review = 'https://search.google.com/local/writereview?placeid=ChIJy5S_vIv7vRQRO72JRXL5PGk';
const directions = 'https://www.google.com/maps/search/?api=1&query=Saloon+Beach+Bar+Mastichari&query_place_id=ChIJy5S_vIv7vRQRO72JRXL5PGk';
const escape = text => String(text).replace(/[&<>"']/g, c =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

const logo = 'https://saloonbeachbar.com/images/logo.png';
const phone = '+30 22420 59450';
const paper = '#fffdf8';
const ink = '#342720';
const accent = '#904822';
const muted = '#6e6055';
const body = 'font:16px/25px Arial,sans-serif;color:#4a3e36';
const small = 'font:14px/22px Arial,sans-serif;color:'+muted;
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"';

function messageFor(event, tr, isTable) {
  switch (event) {
    case 'received':
      return {
        title:tr('Request received','Λάβαμε το αίτημά σας'),
        copy:tr('Your reservation is pending. We’ll check availability and email you shortly.',
          'Θα ελέγξουμε τη διαθεσιμότητα και θα σας απαντήσουμε σύντομα με email. Η κράτηση δεν έχει επιβεβαιωθεί ακόμη.')
      };
    case 'confirmed':
      return {
        title:tr('Reservation confirmed','Η κράτησή σας επιβεβαιώθηκε'),
        copy:isTable
          ? tr('We’ve saved a table for you. See you in Mastichari!',
            'Κρατήσαμε τραπέζι για εσάς. Σας περιμένουμε στο Μαστιχάρι!')
          : tr('Your sunbeds are reserved. See you on the beach!',
            'Κρατήσαμε τις ξαπλώστρες σας. Σας περιμένουμε στην παραλία!'),
        action:[tr('Get directions','Οδηγίες πρόσβασης'),directions],
        note:tr('Plans changed? Just reply to this email.','Άλλαξαν τα σχέδιά σας; Απαντήστε σε αυτό το email.')
      };
    case 'rejected':
      return {
        title:tr('That time is unavailable','Δεν υπάρχει διαθεσιμότητα'),
        copy:tr('We’re sorry we can’t fit you in at the time you requested. Reply with another time or date and we’ll gladly check for you.',
          'Δεν μπορούμε να σας εξυπηρετήσουμε την ώρα που ζητήσατε. Αν σας βολεύει άλλη ώρα ή ημέρα, απαντήστε μας για να το ελέγξουμε.')
      };
    case 'cancelled':
      return {
        title:tr('Reservation cancelled','Η κράτησή σας ακυρώθηκε'),
        copy:tr('We hope to see you another time. If you weren’t expecting this cancellation, please reply or call us.',
          'Ελπίζουμε να σας δούμε μια άλλη φορά. Αν δεν περιμένατε αυτή την ακύρωση, απαντήστε μας ή τηλεφωνήστε μας.')
      };
    case 'thank_you':
      return {
        title:tr('Thank you for visiting','Σας ευχαριστούμε που ήρθατε'),
        copy:tr('It was lovely to have you with us in Mastichari. If you’d like to tell us how your visit went, we’d love to hear your honest thoughts.',
          'Χαρήκαμε που σας υποδεχτήκαμε στο Μαστιχάρι. Αν θέλετε να μας πείτε πώς περάσατε, θα χαρούμε να διαβάσουμε την ειλικρινή γνώμη σας.'),
        action:[tr('Write a Google review','Γράψτε μια κριτική στο Google'),review]
      };
    case 'staff':
      return {
        title:'New reservation request',
        copy:'Please check availability and confirm or decline the request.',
        action:['Open reservations',admin],
        note:'Reply to this email to reach the guest.'
      };
    default:
      throw new Error('Unsupported reservation email');
  }
}

function guestContact(b) {
  const notes = b.notes?.trim();
  const link = 'color:'+accent+';text-decoration:underline;overflow-wrap:anywhere;word-break:break-all';
  return `<p style="${body};margin:20px 0 0">
    <a style="${link}" href="mailto:${escape(b.email)}">${escape(b.email)}</a><br>
    <a style="${link}" href="tel:${b.phone.replace(/[^+0-9]/g,'')}">${escape(b.phone)}</a>
  </p>${notes ? `<p style="${body};margin:16px 0 0"><strong>Special requests</strong><br>${escape(notes).replace(/\r?\n/g,'<br>')}</p>` : ''}`;
}

export function composeMail({event_name: event, booking: b}, env) {
  const staff = event === 'staff';
  const thanks = event === 'thank_you';
  const greek = !staff && b.lang === 'el';
  const tr = (en, el) => greek ? el : en;
  const info = messageFor(event,tr,b.kind==='Table');
  const locale = tr('en-GB','el-GR');
  // The midnight slot falls on the day after the service date.
  const day = new Date(b.service_date.slice(0,10)+'T00:00:00Z');
  if (b.slot === '00:00') day.setUTCDate(day.getUTCDate()+1);
  const format = opts => day.toLocaleDateString(locale,{timeZone:'UTC',...opts});
  const date = format({day:'numeric', month:'short', year:'numeric'});
  const weekday = format({weekday:'long'});
  const kind = b.kind==='Table' ? tr('Table','Τραπέζι') : tr('Sunbeds','Ξαπλώστρες');
  const party = b.guests+' '+(b.guests==='1' ? tr('guest','άτομο') : tr('guests','άτομα'));
  const reference = b.id.slice(0,8).toUpperCase();
  const localTime = b.slot+' '+tr('Kos time','ώρα Κω');
  const summary = [weekday+', '+date,localTime,kind,party].join(' · ');
  const subject = thanks ? tr('A thank-you from Saloon','Ένα ευχαριστώ από το Saloon')
    : [staff ? kind+' · '+party : info.title,date,b.slot,staff ? '#'+reference : 'Saloon'].join(' · ');
  const lead = staff ? b.guest_name+' · '+(b.lang==='el'?'Greek':'English')
    : tr('Hello '+b.guest_name+',','Γεια σας, '+b.guest_name+'!');
  const place = tr('Mastichari, Kos','Μαστιχάρι, Κως');
  const signature = tr('The Saloon Family','Η οικογένεια του Saloon');
  const preview = thanks ? info.copy : summary;

  // Keep the essentials as live text even when the mail client blocks the logo.
  const details = thanks ? '' : `<table ${table} style="margin-top:22px;border-top:1px solid #ded5c7;border-bottom:1px solid #ded5c7">
    <tr><td style="padding:16px 0">
      <div style="font:21px/29px Georgia,serif;color:${ink}">${escape(weekday+', '+date)} &nbsp;·&nbsp; <span style="white-space:nowrap">${escape(b.slot)}</span></div>
      <div style="${small};margin-top:4px">${escape(kind)} · ${escape(party)} · ${tr('Kos time','Ώρα Κω')}</div>
    </td></tr>
  </table>`;
  const link = info.action ? `<p style="margin:18px 0 0">
    <a style="color:${accent};font:600 16px/24px Arial,sans-serif;text-decoration:underline;display:inline-block;padding:8px 0" href="${escape(info.action[1])}">${escape(info.action[0])}&nbsp;→</a>
  </p>` : '';
  const html = `<div lang="${tr('en','el')}" style="background:${paper};color:${ink}">
    <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(preview)}</div>
    <table ${table} align="center" bgcolor="${paper}" style="max-width:560px;margin:0 auto;table-layout:fixed">
      <tr><td bgcolor="${ink}" style="padding:20px 7%">
        <table ${table}><tr>
          <td width="45%"><img src="${logo}" alt="Saloon Beach Bar" width="116" style="display:block;width:116px;max-width:100%;height:auto;color:#fffdf8;font:18px Georgia,serif"></td>
          <td align="right" style="font:italic 15px/21px Georgia,serif;color:#f6dfc3">${place}</td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:32px 7% 26px;overflow-wrap:anywhere;word-wrap:break-word">
        <h1 style="margin:0 0 22px;font:normal 30px/36px Georgia,serif;color:${ink}">${escape(info.title)}</h1>
        <p style="${body};margin:0 0 8px">${escape(lead)}</p>
        <p style="${body};margin:0">${escape(info.copy)}</p>
        ${details}${staff ? guestContact(b) : ''}${link}
        ${info.note ? `<p style="${small};margin:10px 0 0">${escape(info.note)}</p>` : ''}
        ${staff ? '' : `<p style="font:italic 19px/26px Georgia,serif;color:${ink};margin:24px 0 0">${signature}</p>`}
      </td></tr>
      <tr><td style="padding:16px 7%;background:#f4eee4;${small}">
        <table ${table}><tr>
          <td style="font:13px/20px Arial,sans-serif;color:${muted}">${thanks ? 'Saloon Beach Bar' : tr('Ref.','Κωδικός')+' #'+escape(reference)}</td>
          <td align="right"><a href="tel:+302242059450" style="font:13px/20px Arial,sans-serif;color:${ink};white-space:nowrap;text-decoration:none">${phone}</a></td>
        </tr></table>
      </td></tr>
    </table>
  </div>`;
  const text = [
    info.title,lead,info.copy,thanks ? '' : summary+'\n#'+reference,
    staff ? [b.email,b.phone,b.notes].filter(Boolean).join('\n') : '',
    info.action?.join('\n'),info.note,staff ? '' : signature,'Saloon Beach Bar · '+place+' · '+phone
  ].filter(Boolean).join('\n\n');
  return {
    from:env.RESEND_FROM,to:[staff ? env.SALOON_STAFF_EMAIL : b.email],
    tags:[{name:'source',value:'saloon_reservations'}],
    reply_to:staff ? b.email : env.SALOON_STAFF_EMAIL,subject,html,text
  };
}


export async function sendPending(db, env, bookingId = null, transport = fetch) {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM || !env.SALOON_STAFF_EMAIL) {
    console.error('Reservation mail configuration missing. Messages remain queued.');
    return;
  }
  const jobs = await db('rpc/claim_reservation_mail', { booking_id: bookingId });
  for (const job of jobs) {
    try {
      const result = await transport('https://api.resend.com/emails', {
        method:'POST', signal: AbortSignal.timeout(4500),
        headers:{ 'Content-Type':'application/json', Authorization:'Bearer ' + env.RESEND_API_KEY,
          'Idempotency-Key':'saloon/' + job.job_id },
        body: JSON.stringify(composeMail(job, env))
      });
      if (!result.ok) throw new Error('Mail provider returned ' + result.status);
      const { id } = await result.json();
      if (!id) throw new Error('Missing message id');
      await db('reservation_emails?id=eq.' + job.job_id, {
        accepted_at:new Date().toISOString(), provider_id:id
      }, 'PATCH');
    } catch {
      console.error('Reservation email attempt failed', job.job_id);
    }
  }
}
