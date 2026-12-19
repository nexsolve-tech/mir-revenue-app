import { attachGoogleSheetsRoutes } from '../server/googleSheetsMiddleware.js';
import { attachCarrierRoutes } from '../server/carrierApiMiddleware.js';
import { attachSupabaseDbRoutes } from '../server/supabaseDbMiddleware.js';

const routeTable = [];
const mockMiddlewareApp = {
  use(prefix, handler) {
    routeTable.push({ prefix, handler });
  }
};

attachCarrierRoutes(mockMiddlewareApp);
attachGoogleSheetsRoutes(mockMiddlewareApp);
attachSupabaseDbRoutes(mockMiddlewareApp);

/**
 * Shared Vercel Serverless Function dispatcher delegating to existing server middleware handlers.
 */
export async function dispatchVercelApi(req, res, forcedPath) {
  const rawUrl = String(req.url || '');
  const qs = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?')) : '';
  const targetPath = forcedPath || rawUrl.split('?')[0];

  const matched = routeTable.find(
    r => targetPath === r.prefix || targetPath.startsWith(`${r.prefix}/`)
  );

  if (!matched) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: `Unknown API route: ${targetPath}` }));
    return;
  }

  req.url = `${targetPath}${qs}`;
  return matched.handler(req, res, () => {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: 'Route handler passed through' }));
  });
}
