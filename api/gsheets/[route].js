import { dispatchVercelApi } from '../_dispatch.js';

export default async function handler(req, res) {
  const routeParam = Array.isArray(req.query?.route)
    ? req.query.route.join('/')
    : String(req.query?.route || '').trim();
  const path = routeParam ? `/api/gsheets/${routeParam}` : String(req.url || '').split('?')[0];
  return dispatchVercelApi(req, res, path);
}
