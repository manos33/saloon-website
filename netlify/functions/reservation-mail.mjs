import { database } from '../../server/reservations.mjs';
import { sendPending } from '../../server/mail.mjs';

export const config = { schedule: '*/5 * * * *' };
export default async () => {
  await sendPending(database(process.env), process.env);
  return new Response(null, { status: 204 });
};
