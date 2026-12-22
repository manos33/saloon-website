import { handle } from '../../server/reservations.mjs';

export const config = { path: '/api/reservations' };
export default (request, context) => handle(request, context, process.env);
