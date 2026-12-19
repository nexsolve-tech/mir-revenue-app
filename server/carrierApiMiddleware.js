import fs from 'node:fs';
import path from 'node:path';

const CRED_FILE = path.resolve(process.cwd(), '.carrier-credentials.json');

const tokenCache = {
  ups: { token: '', expiresAt: 0 },
  fedex: { token: '', expiresAt: 0 }
};

let runtimeCarrierOverride = null;

function readEnvCarrierCredentials() {
  const out = {};
  if (process.env.UPS_CLIENT_ID) out.upsClientId = process.env.UPS_CLIENT_ID.trim();
  if (process.env.UPS_CLIENT_SECRET) out.upsClientSecret = process.env.UPS_CLIENT_SECRET.trim();
  if (process.env.UPS_ENV) out.upsEnv = process.env.UPS_ENV.trim();
  if (process.env.FEDEX_CLIENT_ID) out.fedexClientId = process.env.FEDEX_CLIENT_ID.trim();
  if (process.env.FEDEX_CLIENT_SECRET) out.fedexClientSecret = process.env.FEDEX_CLIENT_SECRET.trim();
  if (process.env.FEDEX_ENV) out.fedexEnv = process.env.FEDEX_ENV.trim();
  return out;
}

function readCredentials() {
  let fileCreds = {};
  try {
    if (fs.existsSync(CRED_FILE)) {
      fileCreds = JSON.parse(fs.readFileSync(CRED_FILE, 'utf8'));
    }
  } catch {
    fileCreds = {};
  }
  return {
    ...fileCreds,
    ...readEnvCarrierCredentials(),
    ...(runtimeCarrierOverride || {})
  };
}

function writeCredentials(creds) {
  runtimeCarrierOverride = creds;
  try {
    fs.writeFileSync(CRED_FILE, JSON.stringify(creds, null, 2), 'utf8');
  } catch (_) {
    // Cloud environments with read-only filesystems keep config in memory for the running instance
  }
}

function formatYyyymmddToIso(raw) {
  const s = String(raw || '').trim();
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  return '';
}

function detectCarrierType(carrierStr = '', trackingId = '') {
  const c = String(carrierStr || '').toLowerCase();
  const id = String(trackingId || '').trim().toUpperCase();
  if (c.includes('ups') || id.startsWith('1Z')) return 'ups';
  if (c.includes('fedex')) return 'fedex';
  if (/^\d{12}$|^\d{15}$|^\d{20}$|^\d{22}$/.test(id) && !id.startsWith('9')) return 'fedex';
  return 'unknown';
}

async function getUpsAccessToken(creds) {
  const now = Date.now();
  if (tokenCache.ups.token && tokenCache.ups.expiresAt > now + 30000) {
    return tokenCache.ups.token;
  }
  if (!creds.upsClientId || !creds.upsClientSecret) {
    throw new Error('UPS Client ID / Client Secret not configured in Carrier API Settings.');
  }

  const base = creds.upsEnv === 'cie' ? 'https://wwwcie.ups.com' : 'https://onlinetools.ups.com';
  const basicAuth = Buffer.from(`${creds.upsClientId}:${creds.upsClientSecret}`).toString('base64');

  const res = await fetch(`${base}/security/v1/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${basicAuth}`
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10000)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`UPS Auth failed (${res.status}): ${data.response?.errors?.[0]?.message || data.error_description || 'Invalid credentials'}`);
  }

  const ttlSec = Number(data.expires_in || 3600);
  tokenCache.ups = {
    token: data.access_token,
    expiresAt: now + ttlSec * 1000
  };
  return tokenCache.ups.token;
}

async function trackUpsSingle(trackingId, creds) {
  const token = await getUpsAccessToken(creds);
  const base = creds.upsEnv === 'cie' ? 'https://wwwcie.ups.com' : 'https://onlinetools.ups.com';
  const transId = `mir_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const res = await fetch(`${base}/api/track/v1/details/${encodeURIComponent(trackingId)}?locale=en_US&returnSignature=false`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      transId,
      transactionSrc: 'mir-revenue-app'
    },
    signal: AbortSignal.timeout(10000)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data?.response?.errors?.[0]?.message || `UPS HTTP ${res.status}`;
    return { trackingId, error: errMsg };
  }

  const shipment = data?.trackResponse?.shipment?.[0];
  if (shipment?.warnings?.length && !shipment?.package?.length) {
    return { trackingId, error: shipment.warnings[0].message || 'Tracking not found on UPS' };
  }

  const pkg = shipment?.package?.[0];
  if (!pkg) {
    return { trackingId, error: 'Empty tracking package payload returned by UPS' };
  }

  const cur = pkg.currentStatus || {};
  const statusText = cur.simplifiedTextDescription || cur.description || pkg.activity?.[0]?.status?.description || 'In Transit';
  const isDelivered = cur.code === 'D' || String(statusText).toLowerCase() === 'delivered';

  const datesArr = Array.isArray(pkg.deliveryDate) ? pkg.deliveryDate : [];
  const delObj = datesArr.find(d => d.type === 'DEL');
  const estObj =
    datesArr.find(d => d.type === 'RDD') ||
    datesArr.find(d => d.type === 'EST') ||
    datesArr.find(d => d.type === 'SDD') ||
    datesArr.find(d => d.type !== 'DEL');

  const expectedDod = estObj ? formatYyyymmddToIso(estObj.date) : '';
  const deliveryDate = isDelivered
    ? formatYyyymmddToIso(delObj?.date || pkg.activity?.[0]?.date || '')
    : '';

  const latestAct = pkg.activity?.[0];
  const loc = latestAct?.location?.address;
  const locParts = [loc?.city, loc?.stateProvince].filter(Boolean).join(', ');
  const actDesc = latestAct?.status?.description || cur.description || '';
  const lastLocation = [locParts, actDesc].filter(Boolean).join(' — ');

  return {
    trackingId,
    status: statusText,
    expectedDod,
    deliveryDate,
    lastLocation,
    lastApiSyncAt: new Date().toISOString()
  };
}

async function getFedexAccessToken(creds) {
  const now = Date.now();
  if (tokenCache.fedex.token && tokenCache.fedex.expiresAt > now + 30000) {
    return tokenCache.fedex.token;
  }
  if (!creds.fedexClientId || !creds.fedexClientSecret) {
    throw new Error('FedEx API Key (Client ID) / Secret Key not configured in Carrier API Settings.');
  }

  const base = creds.fedexEnv === 'sandbox' ? 'https://apis-sandbox.fedex.com' : 'https://apis.fedex.com';
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: creds.fedexClientId,
    client_secret: creds.fedexClientSecret
  });

  const res = await fetch(`${base}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(10000)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`FedEx Auth failed (${res.status}): ${data.errors?.[0]?.message || data.error_description || 'Invalid credentials'}`);
  }

  const ttlSec = Number(data.expires_in || 3600);
  tokenCache.fedex = {
    token: data.access_token,
    expiresAt: now + ttlSec * 1000
  };
  return tokenCache.fedex.token;
}

async function trackFedexBatch(trackingIds, creds) {
  if (trackingIds.length === 0) return [];
  const token = await getFedexAccessToken(creds);
  const base = creds.fedexEnv === 'sandbox' ? 'https://apis-sandbox.fedex.com' : 'https://apis.fedex.com';

  const results = [];
  for (let i = 0; i < trackingIds.length; i += 30) {
    const chunk = trackingIds.slice(i, i + 30);
    const res = await fetch(`${base}/track/v1/trackingnumbers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-locale': 'en_US'
      },
      body: JSON.stringify({
        includeDetailedScans: true,
        trackingInfo: chunk.map(tn => ({ trackingNumberInfo: { trackingNumber: tn } }))
      }),
      signal: AbortSignal.timeout(12000)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.errors?.[0]?.message || `FedEx HTTP ${res.status}`;
      chunk.forEach(tn => results.push({ trackingId: tn, error: msg }));
      continue;
    }

    const complete = data?.output?.completeTrackResults || [];
    chunk.forEach((tn, idx) => {
      const item = complete.find(c => c.trackingNumber === tn) || complete[idx];
      const tr = item?.trackResults?.[0];
      if (!tr || tr.error) {
        results.push({ trackingId: tn, error: tr?.error?.message || 'Not found on FedEx' });
        return;
      }

      const lsd = tr.latestStatusDetail || {};
      const statusText = lsd.statusByLocale || lsd.description || 'In transit';
      const isDelivered = lsd.code === 'DL' || lsd.derivedCode === 'DL' || String(statusText).toLowerCase() === 'delivered';

      const dateList = Array.isArray(tr.dateAndTimes) ? tr.dateAndTimes : [];
      const actualObj = dateList.find(d => d.type === 'ACTUAL_DELIVERY');
      const estObj = dateList.find(d => d.type === 'ESTIMATED_DELIVERY' || d.type === 'ESTIMATED_ARRIVAL');

      const winEst =
        tr.estimatedDeliveryTimeWindow?.window?.ends ||
        tr.estimatedDeliveryTimeWindow?.window?.begins ||
        tr.standardTransitTimeWindow?.window?.ends ||
        estObj?.dateTime ||
        '';

      const expectedDod = formatYyyymmddToIso(winEst);
      const deliveryDate = isDelivered
        ? formatYyyymmddToIso(actualObj?.dateTime || tr.scanEvents?.[0]?.date || '')
        : '';

      const loc = lsd.scanLocation || tr.scanEvents?.[0]?.scanLocation || {};
      const locParts = [loc.city, loc.stateOrProvinceCode].filter(Boolean).join(', ');
      const lastLocation = [locParts, lsd.description].filter(Boolean).join(' — ');

      results.push({
        trackingId: tn,
        status: statusText,
        expectedDod,
        deliveryDate,
        lastLocation,
        lastApiSyncAt: new Date().toISOString()
      });
    });
  }
  return results;
}

async function mapWithConcurrency(items, concurrency, fn) {
  if (!items.length) return [];
  const results = new Array(items.length);
  let nextIdx = 0;
  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < items.length) {
        const idx = nextIdx++;
        results[idx] = await fn(items[idx], idx);
      }
    })
  );
  return results;
}

function readJsonBody(req) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return Promise.resolve(req.body ? JSON.parse(req.body) : {});
    }
    if (Buffer.isBuffer(req.body)) {
      const s = req.body.toString('utf8');
      return Promise.resolve(s ? JSON.parse(s) : {});
    }
    return Promise.resolve(req.body || {});
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function registerCarrierRoutes(middlewares) {
      middlewares.use('/api/carrier-config', async (req, res) => {
        if (req.method === 'GET') {
          const creds = readCredentials();
          return sendJson(res, 200, {
            ok: true,
            hasUpsKeys: Boolean(creds.upsClientId && creds.upsClientSecret),
            hasFedexKeys: Boolean(creds.fedexClientId && creds.fedexClientSecret),
            upsEnv: creds.upsEnv || 'prod',
            fedexEnv: creds.fedexEnv || 'prod',
            upsClientIdPreview: creds.upsClientId ? `${creds.upsClientId.slice(0, 6)}...` : '',
            fedexClientIdPreview: creds.fedexClientId ? `${creds.fedexClientId.slice(0, 6)}...` : ''
          });
        }

        if (req.method === 'POST') {
          try {
            const body = await readJsonBody(req);
            const prev = readCredentials();
            const next = {
              upsClientId: body.upsClientId !== undefined ? body.upsClientId.trim() : (prev.upsClientId || ''),
              upsClientSecret: body.upsClientSecret ? body.upsClientSecret.trim() : (prev.upsClientSecret || ''),
              upsEnv: body.upsEnv || prev.upsEnv || 'prod',
              fedexClientId: body.fedexClientId !== undefined ? body.fedexClientId.trim() : (prev.fedexClientId || ''),
              fedexClientSecret: body.fedexClientSecret ? body.fedexClientSecret.trim() : (prev.fedexClientSecret || ''),
              fedexEnv: body.fedexEnv || prev.fedexEnv || 'prod'
            };
            writeCredentials(next);
            tokenCache.ups = { token: '', expiresAt: 0 };
            tokenCache.fedex = { token: '', expiresAt: 0 };
            return sendJson(res, 200, {
              ok: true,
              hasUpsKeys: Boolean(next.upsClientId && next.upsClientSecret),
              hasFedexKeys: Boolean(next.fedexClientId && next.fedexClientSecret),
              upsEnv: next.upsEnv,
              fedexEnv: next.fedexEnv
            });
          } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message });
          }
        }

        return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
      });

      middlewares.use('/api/track', async (req, res) => {
        if (req.method !== 'POST') {
          return sendJson(res, 405, { ok: false, error: 'POST required' });
        }
        try {
          const body = await readJsonBody(req);
          const packages = Array.isArray(body.packages) ? body.packages : [];
          const creds = readCredentials();

          const upsSet = new Map();
          const fedexSet = new Map();
          const results = [];
          const skippedSeen = new Set();

          packages.forEach(p => {
            const tn = String(p.trackingId || '').trim();
            if (!tn) return;
            const key = tn.toLowerCase();
            const kind = detectCarrierType(p.carrier, tn);
            if (kind === 'ups') {
              if (!upsSet.has(key)) upsSet.set(key, tn);
            } else if (kind === 'fedex') {
              if (!fedexSet.has(key)) fedexSet.set(key, tn);
            } else if (!skippedSeen.has(key)) {
              skippedSeen.add(key);
              results.push({
                trackingId: tn,
                skipped: true,
                carrier: p.carrier || 'Unknown',
                reason: `Manual / LTL carrier "${p.carrier || 'Unknown'}" (only UPS & FedEx APIs active)`
              });
            }
          });

          const upsList = Array.from(upsSet.values());
          const fedexList = Array.from(fedexSet.values());

          const upsPromise = (async () => {
            if (upsList.length === 0) return [];
            try {
              await getUpsAccessToken(creds);
            } catch (authErr) {
              return upsList.map(tn => ({ trackingId: tn, error: authErr.message }));
            }
            return mapWithConcurrency(upsList, 8, async (tn) => {
              try {
                return await trackUpsSingle(tn, creds);
              } catch (err) {
                return { trackingId: tn, error: err.message };
              }
            });
          })();

          const fedexPromise = (async () => {
            if (fedexList.length === 0) return [];
            try {
              return await trackFedexBatch(fedexList, creds);
            } catch (err) {
              return fedexList.map(tn => ({ trackingId: tn, error: err.message }));
            }
          })();

          const [upsResults, fedexResults] = await Promise.all([upsPromise, fedexPromise]);
          results.push(...upsResults, ...fedexResults);

          return sendJson(res, 200, { ok: true, results });
        } catch (err) {
          return sendJson(res, 500, { ok: false, error: err.message });
        }
      });
}

export function attachCarrierRoutes(middlewares) {
  return registerCarrierRoutes(middlewares);
}

export function carrierApiPlugin() {
  return {
    name: 'mir-carrier-api-middleware',
    configureServer(server) {
      registerCarrierRoutes(server.middlewares);
    },
    configurePreviewServer(server) {
      registerCarrierRoutes(server.middlewares);
    }
  };
}
