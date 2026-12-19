import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachGoogleSheetsRoutes } from './googleSheetsMiddleware.js';
import { attachSupabaseDbRoutes } from './supabaseDbMiddleware.js';
import { attachCarrierRoutes } from './carrierApiMiddleware.js';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

/**
 * Lightweight Connect-compatible middleware router for production hosting (Render / Railway / Fly / Docker).
 */
export function createProdRequestHandler() {
  const routes = [];
  const middlewares = {
    use(prefix, handler) {
      routes.push({ prefix, handler });
    }
  };

  attachCarrierRoutes(middlewares);
  attachGoogleSheetsRoutes(middlewares);
  attachSupabaseDbRoutes(middlewares);

  return async (req, res) => {
    const reqUrl = String(req.url || '/');
    const urlPath = reqUrl.split('?')[0];

    for (const r of routes) {
      if (urlPath === r.prefix || urlPath.startsWith(`${r.prefix}/`)) {
        return r.handler(req, res, () => {
          res.statusCode = 404;
          res.end('Not Found');
        });
      }
    }

    if (!fs.existsSync(DIST_DIR)) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Build directory "dist" not found. Run "npm run build" first.');
      return;
    }

    const safeRel = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
    let targetFile = path.join(DIST_DIR, safeRel || 'index.html');
    if (!targetFile.startsWith(DIST_DIR) || !fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      targetFile = path.join(DIST_DIR, 'index.html');
    }

    const ext = path.extname(targetFile).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    fs.createReadStream(targetFile).pipe(res);
  };
}

const __filename = fileURLToPath(import.meta.url);
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  const handler = createProdRequestHandler();
  const server = http.createServer(handler);
  server.listen(PORT, HOST, () => {
    console.log(`MIR Revenue App production server listening on http://${HOST}:${PORT}`);
  });
}
