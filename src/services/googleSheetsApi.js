/**
 * Google Sheets sync client supporting:
 * 1. Enterprise Service Account via Node server (/api/gsheets/*) - works across 2+ Workspace domains with zero public URLs.
 * 2. Legacy Apps Script Web App (/exec) fallback.
 */

const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'aol.com',
  'proton.me',
  'protonmail.com'
]);

export function normalizeAllowedDomains(list) {
  const arr = Array.isArray(list) ? list : String(list || '').split(',');
  const cleaned = arr
    .map(d => String(d || '').trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  return Array.from(new Set(cleaned));
}

export function extractEmailDomain(email = '') {
  const parts = String(email || '').trim().toLowerCase().split('@');
  return parts.length === 2 ? parts[1] : '';
}

export function isPersonalEmailDomain(email = '') {
  const domain = extractEmailDomain(email);
  return PERSONAL_EMAIL_DOMAINS.has(domain);
}

export function isEmailAllowedByCompanyDomains(email = '', allowedDomains = []) {
  const domain = extractEmailDomain(email);
  if (!domain || isPersonalEmailDomain(email)) return false;
  const normalized = normalizeAllowedDomains(allowedDomains);
  if (normalized.length === 0) return true;
  return normalized.includes(domain);
}

export function normalizeAppsScriptWebAppUrl(rawUrl = '') {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  // Google Workspace generates /a/macros/<domain>/s/... which bounces via Workspace SSO and fails browser CORS.
  // Normalizing to /macros/s/... hits the public endpoint directly when "Who has access" is set to "Anyone".
  return s.replace(
    /^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\//i,
    'https://script.google.com/macros/s/'
  );
}

async function parseJsonResponse(res, fallbackMsg) {
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      `Invalid response from server/Google endpoint (HTTP ${res.status}). Check deployment permissions.`
    );
  }
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `${fallbackMsg} (HTTP ${res.status})`);
  }
  return data;
}

export const googleSheetsApi = {
  // ---------------- Service Account Server API (Option 3) ----------------
  async getServerConfig() {
    const res = await fetch('/api/gsheets/config', { method: 'GET' });
    return parseJsonResponse(res, 'Failed to read server Google Sheets config');
  },

  async saveServerConfig(payload) {
    const res = await fetch('/api/gsheets/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    return parseJsonResponse(res, 'Failed to save Google Sheets credentials');
  },

  async pingServiceAccount() {
    const res = await fetch('/api/gsheets/ping', { method: 'GET' });
    return parseJsonResponse(res, 'Service Account ping failed');
  },

  async getAllDataServiceAccount() {
    const res = await fetch('/api/gsheets/all', { method: 'GET' });
    return parseJsonResponse(res, 'Failed to pull data via Service Account');
  },

  async postActionServiceAccount(payload) {
    const res = await fetch('/api/gsheets/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    return parseJsonResponse(res, 'Google Sheet sync failed');
  },

  // ---------------- Legacy Apps Script Web App API ----------------
  async ping(webAppUrl) {
    return appsScriptFetch(webAppUrl, { method: 'GET', query: 'action=ping' }, 'Google Sheet ping failed');
  },

  async getAllData(webAppUrl) {
    return appsScriptFetch(webAppUrl, { method: 'GET', query: 'action=getAllData' }, 'Failed to pull data from Google Sheet');
  },

  async postAction(webAppUrl, payload) {
    if (!webAppUrl) return { ok: false, skipped: true };
    return appsScriptFetch(
      webAppUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify(payload)
      },
      'Google Sheet sync failed'
    );
  }
};

async function appsScriptFetch(rawUrl, options, actionLabel) {
  const cleanUrl = normalizeAppsScriptWebAppUrl(rawUrl);
  if (!cleanUrl) throw new Error('Missing Google Apps Script Web App URL');
  if (/\/dev(?:[?#]|$)/i.test(cleanUrl)) {
    throw new Error(
      'You pasted a "/dev" test deployment URL. Open Apps Script → Deploy → Manage deployments and copy the Web app URL ending in "/exec".'
    );
  }
  const finalUrl = options.query ? `${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}${options.query}` : cleanUrl;
  try {
    const res = await fetch(finalUrl, {
      method: options.method || 'GET',
      headers: options.headers,
      body: options.body
    });
    return parseJsonResponse(res, actionLabel);
  } catch (err) {
    if (err instanceof TypeError || /failed to fetch/i.test(String(err?.message || ''))) {
      throw new Error(
        'Blocked by Google CORS / Workspace redirect (Failed to fetch). In Apps Script → Deploy → Manage deployments: set "Execute as = Me" and "Who has access = Anyone" (not "Anyone within mir-mosaic.com"), and copy the /exec URL. Note: if your mir-mosaic.com Workspace Admin blocks "Anyone" external Web Apps, Google prevents browser-direct Apps Script access.'
      );
    }
    throw err;
  }
}
