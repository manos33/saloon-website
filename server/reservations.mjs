import { createHash } from 'node:crypto';
import { sendPending } from './mail.mjs';

const project = 'https://sxurflrazvrjvuswlavs.supabase.co';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const staffActions = ['confirmed','rejected','cancelled','completed','no_show','thank_you','skip'];
const statuses = ['pending','confirmed','rejected','cancelled','completed','no_show'];
const validDay = date => /^20\d\d-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
  new Date(date).toISOString().slice(0,10) === date;

export function parseBooking(input, now = new Date()) {
  const clean = key => typeof input[key] === 'string' ? input[key].trim() : '';
  const first = clean('firstName'), last = clean('lastName');
  const data = {
    id:clean('id'), name:first+' '+last, phone:clean('phone'), email:clean('email').toLowerCase(),
    date:clean('date'), time:clean('time'), reservationType:clean('reservationType'),
    guests:clean('guests'), message:clean('message'), lang:clean('lang')
  };
  if (!uuid.test(data.id) || !first || !last || first.length>70 || last.length>70 ||
      /[\r\n<>@:/]/.test(data.name) || data.message.length>1500 || data.email.length>254 ||
      !/^[^\s@<>(),;"]+@[^\s@<>(),;"]+\.[^\s@<>(),;"]+$/.test(data.email) ||
      !/^\+?[\d\s().-]{7,30}$/.test(data.phone) || !/^\d{7,15}$/.test(data.phone.replace(/\D/g,'')) ||
      !['Table','Sunbeds'].includes(data.reservationType) || !['en','el'].includes(data.lang) ||
      !['1','2','3','4','5','6+'].includes(data.guests) || input.consent !== 'on' || input.website ||
      !validDay(data.date) || !/-(0[4-9]|10)-/.test(data.date) ||
      !/^(00|0[89]|1\d|2[0-3]):00$/.test(data.time)) return null;

  const kos = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Athens',year:'numeric',
    month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
  const parts = Object.fromEntries(kos.formatToParts(now).map(p=>[p.type,p.value]));
  const today = [parts.year,parts.month,parts.day].join('-');
  if (data.date < today || (data.date === today && data.time !== '00:00' && data.time.slice(0,2) <= parts.hour)) return null;
  return data;
}

export function database(env, transport = fetch) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Missing database configuration');
  return async (path, body, method = body ? 'POST' : 'GET', token) => {
    const headers = { apikey:key, 'Content-Type':'application/json' };
    if (token || key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + (token || key);
    const result = await transport(project + (token ? '/auth/v1/' : '/rest/v1/') + path, {
      method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(6000)
    });
    if (token && [401,403].includes(result.status)) return null;
    if (!result.ok) throw new Error('Database returned ' + result.status);
    return result.status === 204 ? null : result.json();
  };
}

function reply(status, data) {
  return Response.json(data, { status, headers:{'Cache-Control':'private, no-store'} });
}
const fail = (status,error) => reply(status,{success:false,error});

async function listBookings(db, params, staffId, search) {
  const page = Math.max(0, Math.min(10000,parseInt(params.get('page'),10) || 0));
  const status = params.get('status');
  const date = params.get('date');
  let term;
  try { term = decodeURIComponent(search || '').trim(); } catch { return fail(400,'search'); }
  if (term.length > 100 || term.includes('\0')) return fail(400,'search');
  const month = (params.get('month') || '') + '-01';
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Athens'}).format(new Date());
  const month_start = validDay(month) ? month : (validDay(date)?date:today).slice(0,7)+'-01';
  const [calendar, rows, pending] = await Promise.all([
    db('rpc/reservation_calendar',{staff_id:staffId,month_start}),
    db('rpc/reservation_page',{staff_id:staffId,state_filter:statuses.includes(status)?status:null,
      day_filter:validDay(date)?date:null,term,page_number:page}),
    db('reservations?select=id,created_at&status=eq.pending&order=created_at.desc,id.desc&limit=100')
  ]);
  return reply(200,{ success:true, calendar:{...calendar,month:month_start.slice(0,7)}, rows:rows.slice(0,30), more:rows.length>30,
    pending:pending.length, latest:pending[0]?.id ?? null, latestAt:pending[0]?.created_at ?? null });
}

function staffFields(body) {
  const clean = key => typeof body[key] === 'string' ? body[key].trim() : '';
  if (body.decision === 'limits') {
    const {tables,sunbeds,basis}=body;
    if (![tables,sunbeds].every(n=>n===null || (Number.isInteger(n) && n>=0 && n<=9999)) ||
        !['hour','day'].includes(basis)) return null;
    return {tables,sunbeds,basis};
  }
  if (!uuid.test(body.id)) return null;
  const fields={id:body.id};
  if (body.version!==undefined) {
    if (!/^\d{4}-\d\d-\d\dT/.test(clean('version')) || !Number.isFinite(Date.parse(body.version))) return null;
    fields.version=body.version;
  }
  if (staffActions.includes(body.decision)) return fields;
  if (!['create','edit'].includes(body.decision)) return null;
  if (body.decision==='edit' && !fields.version) return null;
  for (const key of ['date','time','source','kind','guests','name','phone','email','notes','lang']) fields[key]=clean(key);
  if (!validDay(fields.date) || !/^(00|0[89]|1\d|2[0-3]):00$/.test(fields.time) ||
      !['Table','Sunbeds'].includes(fields.kind) || !['en','el'].includes(fields.lang) ||
      (body.decision==='create' && !['Phone','Walk-in'].includes(fields.source)) ||
      !/^(6\+|[1-9]\d{0,2})$/.test(fields.guests) || !fields.name || fields.name.length>141 ||
      /[\r\n<>@:/]/.test(fields.name) || fields.notes.length>1500 || fields.email.length>254 ||
      (fields.email && !/^[^\s@<>(),;"]+@[^\s@<>(),;"]+\.[^\s@<>(),;"]+$/.test(fields.email)) ||
      (fields.phone && (!/^\+?[\d\s().-]{7,30}$/.test(fields.phone) || !/^\d{7,15}$/.test(fields.phone.replace(/\D/g,''))))) return null;
  return fields;
}

export async function handle(request, context, env, transport = fetch) {
  try {
    const db = database(env, transport);
    const method = request.method;
    const url = new URL(request.url);
    const publicRequest = method === 'POST';
    if (!publicRequest && !['GET','PATCH'].includes(method)) return fail(405,'method');
    let body;
    if (method !== 'GET') {
      if (!request.headers.get('content-type')?.startsWith('application/json')) return fail(415,'json');
      const raw = await request.text();
      if (raw.length > 8192) return fail(413,'size');
      try { body = JSON.parse(raw); } catch { return fail(400,'invalid'); }
      if (!body || typeof body !== 'object') return fail(400,'invalid');
    }
    let id;
    if (publicRequest) {
      const booking = parseBooking(body);
      if (!booking) return fail(400,'invalid');
      id = booking.id;
      const source_hash = createHash('sha256').update(context.ip || 'unknown').digest('hex');
      const result = await db('rpc/request_reservation', {booking, source_hash});
      if (result === 'limited') return fail(429,'limited');
      if (result !== 'saved') return fail(503,'unavailable');
    } else {
      const auth = request.headers.get('authorization')?.match(/^Bearer (\S+)$/);
      if (!auth) return fail(401,'login');
      const user = await db('user',undefined,'GET',auth[1]);
      if (!user?.id) return fail(401,'login');
      const staff = await db('reservation_operators?select=user_id&user_id=eq.' + encodeURIComponent(user.id));
      if (!staff.length) return fail(403,'staff');
      if (method === 'GET') return await listBookings(db,url.searchParams,user.id,request.headers.get("X-Booking-Search"));
      id = body.id;
      const fields=staffFields(body);
      if (!fields) return fail(400,'invalid');
      const result = await db('rpc/manage_booking',{staff_id:user.id,operation:body.decision,fields});
      if (result !== 'saved') return fail(result==='forbidden'?403:409,result);
      if (!staffActions.includes(body.decision)) return reply(200,{success:true});
    }
    // A mail outage must never report an already saved request as a failed booking.
    const delivery = sendPending(db,env,id,transport).catch(()=>console.error('Reservation email queue unavailable'));
    if (context.waitUntil) context.waitUntil(delivery);
    else await delivery;
    return reply(200,{success:true});
  } catch {
    return fail(503,'unavailable');
  }
}
