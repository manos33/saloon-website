import { createHmac, timingSafeEqual } from 'node:crypto';
import { database } from '../../server/reservations.mjs';

export const config = {path:'/api/reservation-delivery'};
const states = new Set(['delivered','delivery_delayed','bounced','failed','suppressed','complained']);
const reply = status => new Response(null,{status});

// Verify the original bytes before parsing. Repeated events are harmless in SQL.
export async function receive(request,env,transport=fetch) {
  if (request.method !== 'POST') return reply(405);
  const secret=env.RESEND_WEBHOOK_SECRET;
  if (!secret?.startsWith('whsec_') || secret.length<24) return reply(503);
  const id=request.headers.get('svix-id'), time=request.headers.get('svix-timestamp');
  const signatures=request.headers.get('svix-signature');
  if (!id || !signatures || !/^\d+$/.test(time) || Math.abs(Date.now()/1000-Number(time))>300) return reply(401);
  const data=Buffer.from(await request.arrayBuffer());
  const digest=createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(id+'.'+time+'.').update(data).digest();
  if (!signatures.split(' ').some(item=>{
    if (!item.startsWith('v1,')) return false;
    const value=Buffer.from(item.slice(3),'base64');
    return value.length===digest.length && timingSafeEqual(value,digest);
  })) return reply(401);

  let event;
  try { event=JSON.parse(data.toString('utf8')); } catch { return reply(400); }
  const outcome=event?.type?.split('email.')[1];
  if (!states.has(outcome) || event.data?.tags?.source!=='saloon_reservations') return reply(204);
  if (!event.data.email_id || !Number.isFinite(Date.parse(event.created_at))) return reply(400);
  try {
    const saved=await database(env,transport)('rpc/record_reservation_delivery',{
      message_id:event.data.email_id, outcome, event_time:event.created_at
    });
    return reply(saved?204:503);
  } catch { return reply(503); }
}
export default request=>receive(request,process.env);
