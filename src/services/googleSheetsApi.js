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
    if (!webAppUrl) throw new Error('Missing Google Apps Script Web App URL');
    const url = `${webAppUrl.trim()}?action=ping`;
    const res = await fetch(url, { method: 'GET' });
    return parseJsonResponse(res, 'Google Sheet ping failed');
  },

  async getAllData(webAppUrl) {
    if (!webAppUrl) throw new Error('Missing Google Apps Script Web App URL');
    const url = `${webAppUrl.trim()}?action=getAllData`;
    const res = await fetch(url, { method: 'GET' });
    return parseJsonResponse(res, 'Failed to pull data from Google Sheet');
  },

  async postAction(webAppUrl, payload) {
    if (!webAppUrl) return { ok: false, skipped: true };
    const res = await fetch(webAppUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    });
    return parseJsonResponse(res, 'Google Sheet sync failed');
  }
};
