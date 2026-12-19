import { googleSheetsApi } from './googleSheetsApi';

/**
 * Generates direct carrier tracking portal URLs for quick manual verification.
 */
export function getCarrierTrackingUrl(carrier = '', trackingId = '') {
  const id = encodeURIComponent(String(trackingId || '').trim());
  if (!id) return '';
  const c = String(carrier || '').toLowerCase();
  if (c.includes('ups') || String(trackingId).trim().toUpperCase().startsWith('1Z')) {
    return `https://www.ups.com/track?tracknum=${id}`;
  }
  if (c.includes('fedex')) return `https://www.fedex.com/fedextrack/?trknbr=${id}`;
  if (c.includes('usps')) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${id}`;
  if (c.includes('aaa cooper')) return `https://www.aaacooper.com/p/tracking?pro=${id}`;
  if (c.includes('r+l') || c.includes('rl')) return `https://www.rlcarriers.com/freight/shipping/shipment-tracing?pro=${id}`;
  if (c.includes('estes')) return `https://www.estes-express.com/myestes/tracking/shipment?searchValue=${id}`;
  if (c.includes('old dominion') || c.includes('odfl')) return `https://www.odfl.com/us/en/tools/trace-track-ltl/trace.html?pro=${id}`;
  return `https://www.google.com/search?q=${encodeURIComponent(`${carrier} tracking ${trackingId}`)}`;
}

export async function getLocalCarrierConfigStatus() {
  const res = await fetch('/api/carrier-config');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function saveLocalCarrierCredentials(payload) {
  const res = await fetch('/api/carrier-config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to save carrier API keys');
  return data;
}

/**
 * Calls live UPS & FedEx Track v1 APIs via:
 * 1) Local Vite Node middleware (/api/track) — default on localhost
 * 2) Google Apps Script Web App Proxy (action=trackPackages) if configured
 */
export async function syncTrackingPackages(packages = [], trackingApiConfig = {}, sheetConfig = {}) {
  const mode = trackingApiConfig?.mode || 'local_api';
  const proxyUrl = trackingApiConfig?.proxyUrl?.trim() || sheetConfig?.webAppUrl?.trim();
  const isAppsScriptSheet = sheetConfig?.syncMode === 'apps_script' && Boolean(proxyUrl);
  const isStaticHost =
    typeof window !== 'undefined' &&
    window.location?.hostname &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  if ((mode === 'apps_script_proxy' || (isStaticHost && isAppsScriptSheet)) && proxyUrl) {
    const res = await googleSheetsApi.postAction(proxyUrl, {
      action: 'trackPackages',
      packages: packages.map(p => ({
        trackingId: p.trackingId,
        carrier: p.carrier
      }))
    });
    return {
      mode: 'apps_script_proxy',
      results: Array.isArray(res.results) ? res.results : []
    };
  }

  // Deduplicate by trackingId and process in small chunks (15 per request) so Vercel serverless functions never hit 504 timeouts
  const seen = new Set();
  const uniquePackages = [];
  for (const p of packages) {
    const tn = String(p?.trackingId || '').trim();
    if (!tn) continue;
    const key = tn.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniquePackages.push({ trackingId: tn, carrier: p.carrier });
  }

  const CHUNK_SIZE = 15;
  const allResults = [];
  for (let i = 0; i < uniquePackages.length; i += CHUNK_SIZE) {
    const chunk = uniquePackages.slice(i, i + CHUNK_SIZE);
    const res = await fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packages: chunk })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Tracking API failed (${res.status})`);
    }
    if (Array.isArray(data.results)) {
      allResults.push(...data.results);
    }
  }

  return {
    mode: 'live_api',
    results: allResults
  };
}
