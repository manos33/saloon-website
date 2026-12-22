const admin = 'https://saloonbeachbar.com/admin/#reservations';
const review = 'https://search.google.com/local/writereview?placeid=ChIJy5S_vIv7vRQRO72JRXL5PGk';
const directions = 'https://www.google.com/maps/search/?api=1&query=Saloon+Beach+Bar+Mastichari&query_place_id=ChIJy5S_vIv7vRQRO72JRXL5PGk';
const escape = text => String(text).replace(/[&<>"']/g, c =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

const logo = 'https://saloonbeachbar.com/images/logo.png';
const phone = '+30 22420 59450';
const backdrop = 'https://saloonbeachbar.com/images/hero.JPG';
const ink = '#30261f';
const paper = '#fcf8f0';
const sand = '#f2eade';
const clay = '#99552e';
const muted = '#62554b';
const body = 'font:16px/25px Arial,sans-serif;color:#44372e';
const small = 'font:14px/21px Arial,sans-serif;color:'+muted;
const label = 'font:bold 11px/17px Arial,sans-serif;letter-spacing:1.4px;color:'+clay;
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"';

function visitDetails({weekday, date, slot, kind, party, tr}) {
  const values = [
    [tr('TIME','ΩΡΑ'), slot],
    [tr('BOOKING','ΚΡΑΤΗΣΗ'), kind],
    [tr('PARTY','ΠΑΡΕΑ'), party]
  ];
  return `<table ${table} bgcolor="${sand}" style="background-color:${sand};border-radius:14px;table-layout:fixed">
    <tr><td align="center" style="padding:18px 4% 16px">
      <div style="font:normal 22px/28px Georgia,serif;color:${ink}">${escape(weekday+', '+date)}</div>
      <table ${table} style="margin-top:14px;border-top:1px solid #d9c9b5">
        <tr>${values.map(([name,value],i)=>`<td width="${i===1 ? '40%' : '30%'}" align="center" valign="top" style="padding:13px 0 0">
          <div style="${label}">${name}</div>
          <div style="font:bold 16px/23px Arial,sans-serif;color:${ink};padding-top:2px">${escape(value)}</div>
        </td>`).join('')}</tr>
      </table>
      <div style="font:13px/18px Arial,sans-serif;color:${muted};padding-top:10px">${tr('Local time in Kos','Τοπική ώρα Κω')}</div>
    </td></tr>
  </table>`;
}

function actionButton([caption,url]) {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto">
    <tr><td align="center" bgcolor="${ink}" style="border-radius:28px;mso-padding-alt:14px 28px">
      <a href="${escape(url)}" style="display:inline-block;padding:14px 28px;font:bold 16px/21px Arial,sans-serif;color:#fffaf0;text-decoration:none">${escape(caption)}</a>
    </td></tr>
  </table>`;
}

function guestContact(b) {
  const notes = b.notes?.trim();
  const link = 'color:'+ink+';text-decoration:underline;overflow-wrap:anywhere;word-break:break-all';
  return `<div style="${body};line-height:28px">
    <a style="${link}" href="tel:${b.phone.replace(/[^+0-9]/g,'')}">${escape(b.phone)}</a><br>
    <a style="${link}" href="mailto:${escape(b.email)}">${escape(b.email)}</a>
  </div>${notes ? `<div style="${body};margin-top:14px;text-align:left;border-top:1px solid #d9c9b5;padding-top:14px">
    <div style="${label};padding-bottom:6px">SPECIAL REQUESTS</div>${escape(notes).replace(/\r?\n/g,'<br>')}
  </div>` : ''}`;
}

function renderEmail({staff, thanks, info, preview, signature, lead, booking, reference, weekday, date, kind, party, tr}) {
  const ref = thanks ? 'Saloon Beach Bar' : tr('Ref.','Κωδικός')+' #'+escape(reference);
  const heading = staff ? escape(info.title) : escape(info.title).replace(/ (\S+)$/, ' <em>$1</em>');
  const title = `<h1 style="margin:0;font:normal ${staff ? '28px/34px' : '34px/40px'} Georgia,serif;color:${ink}">${heading}</h1>`;
  const row = (content, gap) => `<tr><td align="center" style="padding-top:${gap}px;overflow-wrap:anywhere;word-wrap:break-word">${content}</td></tr>`;
  const introduction = `<p style="${body};margin:0">${escape(lead)}<br>${escape(info.copy)}</p>`;
  const details = thanks ? '' : visitDetails({weekday,date,slot:booking.slot,kind,party,tr});
  const photo = !staff && backdrop;
  const header = `<tr><td align="center" bgcolor="#231d18" ${photo ? `background="${photo}" style="background-image:url('${photo}');background-position:50% 58%;background-repeat:no-repeat;background-size:cover"` : ''}>
    <table ${table}><tr><td align="center" class="${photo ? 'masthead' : ''}" style="padding:${staff ? '16px' : '48px'} 0;${photo ? 'background-color:rgba(28,16,8,.45)' : ''}">
      <img src="${logo}" alt="Saloon Beach Bar" width="${staff ? 105 : 164}" style="display:block;max-width:90%;height:auto;color:#fffaf0;font:18px Georgia,serif">
    </td></tr></table>
  </td></tr>`;
  // The decoration is optional. Every actionable detail is live text.
  return `<!doctype html><html lang="${tr('en','el')}"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${escape(info.title)}</title>
    <style>@media screen and (max-width:480px){
      .frame{padding:0!important}.content{padding:24px 5%!important}
      .masthead{padding:32px 0!important}
      h1{font-size:28px!important;line-height:34px!important}
    }</style>
  </head><body style="margin:0;padding:0;background-color:#e9dfd0">
    <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(preview)}</div>
    <table ${table} bgcolor="#e9dfd0"><tr><td class="frame" align="center" style="padding:24px 2%">
      <!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
      <table ${table} align="center" bgcolor="${paper}" style="max-width:600px;table-layout:fixed;margin:0 auto;border-radius:16px;overflow:hidden">
        ${header}
        <tr><td class="content" style="padding:${staff ? '22px' : '30px'} 7%">
          <table ${table} style="table-layout:fixed">
            ${row(title,0)}
            ${row(introduction,14)}
            ${details ? row(details,21) : ''}
            ${staff ? row(guestContact(booking),14) : ''}
            ${info.action ? row(actionButton(info.action),21) : ''}
            ${info.note ? row(`<p style="${small};margin:0">${escape(info.note)}</p>`,13) : ''}
            ${staff ? '' : row(`<p style="margin:0;font:italic 20px/27px Georgia,serif;color:${clay}">${signature}</p>`,20)}
          </table>
        </td></tr>
        <tr><td align="center" style="padding:16px 5%;border-top:1px solid #eadcca;${small}">
          <span style="display:inline-block">${ref}</span> &nbsp;·&nbsp;
          <a style="display:inline-block;text-decoration:none;color:${ink};white-space:nowrap" href="tel:+302242059450">${phone}</a>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr></table>
  </body></html>`;
}

function messageFor(event, tr, isTable) {
  switch (event) {
    case 'received':
      return {
        title:tr('Request received','Λάβαμε το αίτημά σας'),
        copy:tr('Thank you for choosing Saloon. We’ll check availability and email you shortly. Your booking is still pending.',
          'Ευχαριστούμε που επιλέξατε το Saloon. Θα ελέγξουμε τη διαθεσιμότητα και θα σας απαντήσουμε σύντομα. Η κράτησή σας εκκρεμεί.')
      };
    case 'confirmed':
      return {
        title:tr('Reservation confirmed','Η κράτησή σας επιβεβαιώθηκε'),
        copy:isTable
          ? tr('Your table is reserved. See you by the sea in Mastichari!',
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
        copy:tr('It was a pleasure to welcome you to Saloon. If you have a moment, we’d love to hear how your visit went.',
          'Χαρήκαμε που σας υποδεχτήκαμε στο Μαστιχάρι. Αν θέλετε να μας πείτε πώς περάσατε, θα χαρούμε να διαβάσουμε την ειλικρινή γνώμη σας.'),
        action:[tr('Write a Google review','Γράψτε μια κριτική στο Google'),review]
      };
    case 'staff':
      return {
        title:'New reservation request',
        copy:'Check availability before confirming.',
        action:['Open reservations',admin],
        note:'Reply to this email to reach the guest.'
      };
    default:
      throw new Error('Unsupported reservation email');
  }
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

  const html = renderEmail({
    staff,thanks,info,preview,signature,lead,booking:b,reference,weekday,
    date:format({day:'numeric', month:'long', year:'numeric'}),kind,party,tr
  });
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
