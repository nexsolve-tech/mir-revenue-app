/**
 * Client-side API wrapper for server-backed Supabase PostgreSQL (/api/db/*).
 * Service-role credentials live strictly on the server (Vercel / Node) and are never sent to the browser.
 */

async function parseJsonResponse(res, fallbackMsg) {
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(text?.slice(0, 220) || fallbackMsg || `HTTP ${res.status}`);
  }
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || fallbackMsg || `Request failed (${res.status})`);
  }
  return json;
}

async function sendSingleDbAction(payload) {
  const res = await fetch('/api/db/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return parseJsonResponse(res, 'Failed to save changes to Supabase Cloud SQL');
}

export const supabaseDbApi = {
  async getConfig() {
    const res = await fetch('/api/db/config', { method: 'GET', cache: 'no-store' });
    return parseJsonResponse(res, 'Failed to read Cloud SQL configuration');
  },

  async saveConfig({ supabaseUrl, serviceRoleKey, allowedDomains, enforceDomainWhitelist }) {
    const res = await fetch('/api/db/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        supabaseUrl,
        serviceRoleKey,
        allowedDomains,
        enforceDomainWhitelist
      })
    });
    return parseJsonResponse(res, 'Failed to save Cloud SQL configuration');
  },

  async ping() {
    const res = await fetch('/api/db/ping', { method: 'GET', cache: 'no-store' });
    return parseJsonResponse(res, 'Failed to ping Supabase Cloud SQL');
  },

  async getAllData() {
    const res = await fetch('/api/db/all', { method: 'GET', cache: 'no-store' });
    return parseJsonResponse(res, 'Failed to fetch data from Supabase Cloud SQL');
  },

  async postAction(payload) {
    if (payload?.action !== 'syncAll') {
      return sendSingleDbAction(payload);
    }
    // Split full sync per table so each request stays well below Vercel's 4.5 MB body limit.
    let lastRes = { ok: true };
    if (Array.isArray(payload.mirSkus)) {
      lastRes = await sendSingleDbAction({ action: 'saveMirSkus', mirSkus: payload.mirSkus });
    }
    if (Array.isArray(payload.portalListings)) {
      lastRes = await sendSingleDbAction({ action: 'savePortalListings', portalListings: payload.portalListings });
    }
    if (Array.isArray(payload.orders)) {
      lastRes = await sendSingleDbAction({ action: 'saveOrders', orders: payload.orders });
    }
    if (Array.isArray(payload.returns)) {
      lastRes = await sendSingleDbAction({ action: 'saveReturns', returns: payload.returns });
    }
    if (payload.dropdowns) {
      lastRes = await sendSingleDbAction({ action: 'saveDropdowns', dropdowns: payload.dropdowns });
    }
    if (payload.portalSettings) {
      lastRes = await sendSingleDbAction({ action: 'savePortalSettings', portalSettings: payload.portalSettings });
    }
    if (payload.customFields) {
      lastRes = await sendSingleDbAction({ action: 'saveCustomFields', customFields: payload.customFields });
    }
    if (payload.rolesUsers) {
      lastRes = await sendSingleDbAction({ action: 'saveRolesUsers', rolesUsers: payload.rolesUsers });
    }
    if (payload.branding) {
      lastRes = await sendSingleDbAction({ action: 'saveBranding', branding: payload.branding });
    }
    return lastRes;
  }
};
