import { dispatchVercelApi } from './_dispatch.js';

export default async function handler(req, res) {
  return dispatchVercelApi(req, res, '/api/carrier-config');
}
