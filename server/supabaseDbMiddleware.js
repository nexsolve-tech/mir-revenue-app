import fs from 'node:fs';
import path from 'node:path';

const CRED_FILE = path.resolve(process.cwd(), '.supabase-credentials.json');
const DEFAULT_SUPABASE_URL = 'https://ldpozwqxlcymvfqdmebm.supabase.co';

let runtimeDbOverride = null;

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
    req.on('data', chunk => {
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function normalizeAllowedDomains(list) {
  const arr = Array.isArray(list) ? list : String(list || '').split(',');
  const cleaned = arr
    .map(d => String(d || '').trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  const unique = Array.from(new Set(cleaned));
  return unique.length > 0 ? unique.slice(0, 5) : ['mir-mosaic.com'];
}

function readDbCredentials() {
  const defaults = {
    supabaseUrl: DEFAULT_SUPABASE_URL,
    serviceRoleKey: '',
    allowedDomains: ['mir-mosaic.com'],
    enforceDomainWhitelist: true
  };
  let fileCreds = {};
  try {
    if (fs.existsSync(CRED_FILE)) {
      fileCreds = JSON.parse(fs.readFileSync(CRED_FILE, 'utf8'));
    }
  } catch {
    fileCreds = {};
  }
  const envCreds = {};
  if (process.env.SUPABASE_URL) envCreds.supabaseUrl = process.env.SUPABASE_URL.trim().replace(/\/+$/, '');
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) envCreds.serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
  if (process.env.SUPABASE_SECRET_KEY && !envCreds.serviceRoleKey) {
    envCreds.serviceRoleKey = process.env.SUPABASE_SECRET_KEY.trim();
  }
  if (process.env.ALLOWED_DOMAINS) envCreds.allowedDomains = normalizeAllowedDomains(process.env.ALLOWED_DOMAINS);
  if (process.env.ENFORCE_DOMAIN_WHITELIST !== undefined) {
    envCreds.enforceDomainWhitelist = process.env.ENFORCE_DOMAIN_WHITELIST !== 'false';
  }

  const merged = {
    ...defaults,
    ...fileCreds,
    ...envCreds,
    ...(runtimeDbOverride || {})
  };
  merged.supabaseUrl = String(merged.supabaseUrl || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, '');
  merged.allowedDomains = normalizeAllowedDomains(merged.allowedDomains);
  return merged;
}

function writeDbCredentials(creds) {
  runtimeDbOverride = creds;
  try {
    fs.writeFileSync(CRED_FILE, JSON.stringify(creds, null, 2), 'utf8');
  } catch (_) {}
}

function sanitizeDbConfigForClient(creds) {
  return {
    ok: true,
    isConfigured: Boolean(creds.supabaseUrl && creds.serviceRoleKey),
    hasServiceKey: Boolean(creds.serviceRoleKey),
    supabaseUrl: creds.supabaseUrl || '',
    allowedDomains: normalizeAllowedDomains(creds.allowedDomains),
    enforceDomainWhitelist: creds.enforceDomainWhitelist !== false
  };
}

const numOrNull = v => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const intOrNull = v => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.trunc(Number(v)));

function mirSkuToDb(s) {
  return {
    id: String(s.id || `MIR-${Date.now()}`),
    mir_sku_code: String(s.mirSkuCode || ''),
    base_product_code: String(s.baseProductCode || ''),
    sku_description: String(s.skuDescription || ''),
    type: String(s.type || 'Actual'),
    pack_size: String(s.packSize || ''),
    pack_size_effective_date: String(s.packSizeEffectiveDate || ''),
    length: numOrNull(s.length),
    height: numOrNull(s.height),
    width: numOrNull(s.width),
    uom: String(s.uom || 'Sheet'),
    weight: numOrNull(s.weight),
    custom_field_values: s.customFieldValues || {},
    updated_at: s.updatedAt || new Date().toISOString()
  };
}

function dbToMirSku(r) {
  return {
    id: r.id,
    mirSkuCode: r.mir_sku_code || '',
    baseProductCode: r.base_product_code || '',
    skuDescription: r.sku_description || '',
    type: r.type || 'Actual',
    packSize: r.pack_size || '',
    packSizeEffectiveDate: r.pack_size_effective_date || '',
    length: r.length ?? '',
    height: r.height ?? '',
    width: r.width ?? '',
    uom: r.uom || 'Sheet',
    weight: r.weight ?? '',
    customFieldValues: r.custom_field_values || {},
    updatedAt: r.updated_at || ''
  };
}

function listingToDb(l) {
  return {
    id: String(l.id || `LST-${Date.now()}`),
    mir_sku_code: String(l.mirSkuCode || ''),
    portal_name: String(l.portalName || ''),
    apollo_sku_code: String(l.apolloSkuCode || ''),
    sku_status: String(l.skuStatus || 'Live'),
    msrp: numOrNull(l.msrp),
    msrp_effective_date: String(l.msrpEffectiveDate || ''),
    unit_price: numOrNull(l.unitPrice),
    unit_effective_date: String(l.unitEffectiveDate || ''),
    batch_no: String(l.batchNo || ''),
    launch_date: String(l.launchDate || ''),
    pack_size_override: String(l.packSizeOverride || ''),
    updated_at: l.updatedAt || new Date().toISOString()
  };
}

function dbToListing(r) {
  return {
    id: r.id,
    mirSkuCode: r.mir_sku_code || '',
    portalName: r.portal_name || '',
    apolloSkuCode: r.apollo_sku_code || '',
    skuStatus: r.sku_status || 'Live',
    msrp: r.msrp ?? '',
    msrpEffectiveDate: r.msrp_effective_date || '',
    unitPrice: r.unit_price ?? '',
    unitEffectiveDate: r.unit_effective_date || '',
    batchNo: r.batch_no || '',
    launchDate: r.launch_date || '',
    packSizeOverride: r.pack_size_override || '',
    updatedAt: r.updated_at || ''
  };
}

function orderToDb(o) {
  const lines = Array.isArray(o.lineItems) ? o.lineItems : [];
  const first = lines[0] || {};
  return {
    id: String(o.id || `ORD-${Date.now()}`),
    sr_no: intOrNull(o.srNo),
    po_number: String(o.poNumber || ''),
    so_number: String(o.soNumber || ''),
    order_month: String(o.orderMonth || ''),
    po_date: String(o.poDate || ''),
    zip_code: String(o.zipCode || ''),
    portal_name: String(o.portalName || ''),
    internal_sku: lines.length > 1 ? lines.map(l => l.internalSku).join(', ') : String(first.internalSku || o.internalSku || ''),
    order_qty: numOrNull(o.orderQty),
    unit_price: numOrNull(o.unitPrice),
    order_value: numOrNull(o.orderValue),
    expected_payment: numOrNull(o.expectedPayment),
    platform_processing_fee: numOrNull(o.platformProcessingFee),
    line_items: lines,
    order_day: String(o.orderDay || ''),
    due_date: String(o.dueDate || ''),
    order_due_day: String(o.orderDueDay || ''),
    assigned_to_wh: String(o.assignedToWh || ''),
    so_order_tag: String(o.soOrderTag || ''),
    processed_by: String(o.processedBy || ''),
    order_close_date: String(o.orderCloseDate || ''),
    close_within_days: intOrNull(o.closeWithinDays),
    days_late: intOrNull(o.daysLate) ?? 0,
    portal_penalty_percent: numOrNull(o.portalPenaltyPercent) ?? 0,
    penalty: numOrNull(o.penalty),
    platform_penalty_amount: numOrNull(o.platformPenaltyAmount),
    platform_penalty_ref: String(o.platformPenaltyRef || ''),
    penalty_variance: numOrNull(o.penaltyVariance),
    penalty_dispute_status: String(o.penaltyDisputeStatus || ''),
    penalty_notes: String(o.penaltyNotes || ''),
    forward_tracking_id: String(o.forwardTrackingId || ''),
    carrier: String(o.carrier || ''),
    expected_dod: String(o.expectedDod || ''),
    delivered_or_in_transit: String(o.deliveredOrInTransit || ''),
    delivery_date: String(o.deliveryDate || ''),
    forward_tracking_comments: String(o.forwardTrackingComments || ''),
    tracking_packages: Array.isArray(o.trackingPackages) ? o.trackingPackages : [],
    fulfillment_split_mode: Boolean(o.fulfillmentSplitMode),
    po_backlog: Boolean(o.poBacklog),
    has_backlog: Boolean(o.hasBacklog),
    custom_field_values: o.customFieldValues || {},
    created_at: o.createdAt || new Date().toISOString(),
    updated_at: o.updatedAt || new Date().toISOString()
  };
}

function dbToOrder(r) {
  return {
    id: r.id,
    srNo: r.sr_no ?? '',
    poNumber: r.po_number || '',
    soNumber: r.so_number || '',
    orderMonth: r.order_month || '',
    poDate: r.po_date || '',
    zipCode: r.zip_code || '',
    portalName: r.portal_name || '',
    internalSku: r.internal_sku || '',
    orderQty: r.order_qty ?? '',
    unitPrice: r.unit_price ?? '',
    orderValue: r.order_value ?? '',
    expectedPayment: r.expected_payment ?? '',
    platformProcessingFee: r.platform_processing_fee ?? '',
    lineItems: Array.isArray(r.line_items) ? r.line_items : [],
    orderDay: r.order_day || '',
    dueDate: r.due_date || '',
    orderDueDay: r.order_due_day || '',
    assignedToWh: r.assigned_to_wh || '',
    soOrderTag: r.so_order_tag || '',
    processedBy: r.processed_by || '',
    orderCloseDate: r.order_close_date || '',
    closeWithinDays: r.close_within_days ?? '',
    daysLate: r.days_late ?? 0,
    portalPenaltyPercent: r.portal_penalty_percent ?? 0,
    penalty: r.penalty ?? '',
    platformPenaltyAmount: r.platform_penalty_amount ?? '',
    platformPenaltyRef: r.platform_penalty_ref || '',
    penaltyVariance: r.penalty_variance ?? '',
    penaltyDisputeStatus: r.penalty_dispute_status || '',
    penaltyNotes: r.penalty_notes || '',
    forwardTrackingId: r.forward_tracking_id || '',
    carrier: r.carrier || '',
    expectedDod: r.expected_dod || '',
    deliveredOrInTransit: r.delivered_or_in_transit || '',
    deliveryDate: r.delivery_date || '',
    forwardTrackingComments: r.forward_tracking_comments || '',
    trackingPackages: Array.isArray(r.tracking_packages) ? r.tracking_packages : [],
    fulfillmentSplitMode: Boolean(r.fulfillment_split_mode),
    poBacklog: Boolean(r.po_backlog),
    hasBacklog: Boolean(r.has_backlog),
    customFieldValues: r.custom_field_values || {},
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

function returnToDb(r) {
  return {
    id: String(r.id || `RET-${Date.now()}`),
    sr_no: intOrNull(r.srNo),
    entry_type: String(r.entryType || 'Matched PO'),
    matched_order_id: String(r.matchedOrderId || ''),
    po_number: String(r.poNumber || ''),
    so_number: String(r.soNumber || ''),
    portal_name: String(r.portalName || ''),
    source_channel: String(r.sourceChannel || ''),
    returned: String(r.returned || 'Yes'),
    rtv_date: String(r.rtvDate || ''),
    rtv_number: String(r.rtvNumber || ''),
    internal_sku: String(r.internalSku || ''),
    po_qty: numOrNull(r.poQty),
    return_qty: numOrNull(r.returnQty),
    full_or_partial: String(r.fullOrPartial || ''),
    extended_return_cost: numOrNull(r.extendedReturnCost),
    comments: String(r.comments || ''),
    physical_status: String(r.physicalStatus || ''),
    physical_received_date: String(r.physicalReceivedDate || ''),
    received_wh: String(r.receivedWh || ''),
    physical_tracking_id: String(r.physicalTrackingId || ''),
    good_qty: numOrNull(r.goodQty),
    bad_qty: numOrNull(r.badQty),
    qc_inspected_by: String(r.qcInspectedBy || ''),
    qc_notes: String(r.qcNotes || ''),
    claim_status_manual: Boolean(r.claimStatusManual),
    claim_status: String(r.claimStatus || ''),
    claim_ref: String(r.claimRef || ''),
    order_month: String(r.orderMonth || ''),
    created_at: r.createdAt || new Date().toISOString(),
    updated_at: r.updatedAt || new Date().toISOString()
  };
}

function dbToReturn(r) {
  return {
    id: r.id,
    srNo: r.sr_no ?? '',
    entryType: r.entry_type || 'Matched PO',
    matchedOrderId: r.matched_order_id || '',
    poNumber: r.po_number || '',
    soNumber: r.so_number || '',
    portalName: r.portal_name || '',
    sourceChannel: r.source_channel || '',
    returned: r.returned || 'Yes',
    rtvDate: r.rtv_date || '',
    rtvNumber: r.rtv_number || '',
    internalSku: r.internal_sku || '',
    poQty: r.po_qty ?? '',
    returnQty: r.return_qty ?? '',
    fullOrPartial: r.full_or_partial || '',
    extendedReturnCost: r.extended_return_cost ?? '',
    comments: r.comments || '',
    physicalStatus: r.physical_status || '',
    physicalReceivedDate: r.physical_received_date || '',
    receivedWh: r.received_wh || '',
    physicalTrackingId: r.physical_tracking_id || '',
    goodQty: r.good_qty ?? '',
    badQty: r.bad_qty ?? '',
    qcInspectedBy: r.qc_inspected_by || '',
    qcNotes: r.qc_notes || '',
    claimStatusManual: Boolean(r.claim_status_manual),
    claimStatus: r.claim_status || '',
    claimRef: r.claim_ref || '',
    orderMonth: r.order_month || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

async function pgRestFetch(creds, relPath, options = {}) {
  if (!creds.supabaseUrl || !creds.serviceRoleKey) {
    throw new Error('Supabase URL / Service Role Key is not configured on the server yet.');
  }
  const res = await fetch(`${creds.supabaseUrl}/rest/v1/${relPath}`, {
    method: options.method || 'GET',
    headers: {
      apikey: creds.serviceRoleKey,
      Authorization: `Bearer ${creds.serviceRoleKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    body: options.body
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = `Supabase HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(errText);
      msg = parsed.message || parsed.hint || parsed.details || msg;
    } catch {
      if (errText) msg = `${msg}: ${errText.slice(0, 180)}`;
    }
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}

async function fetchAllRows(creds, table, orderQuery = '') {
  const all = [];
  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const q = orderQuery ? `?select=*&order=${orderQuery}` : '?select=*';
    const chunk = await pgRestFetch(creds, `${table}${q}`, {
      headers: {
        Range: `${offset}-${offset + pageSize - 1}`,
        'Range-Unit': 'items'
      }
    });
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    all.push(...chunk);
    if (chunk.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

async function replaceTableRows(creds, table, dbRows) {
  if (!Array.isArray(dbRows) || dbRows.length === 0) {
    await pgRestFetch(creds, `${table}?id=not.is.null`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    return;
  }

  // Fetch existing IDs to prune deleted rows cleanly without wiping intact rows mid-request
  const existing = [];
  let offset = 0;
  while (true) {
    const chunk = await pgRestFetch(creds, `${table}?select=id`, {
      headers: { Range: `${offset}-${offset + 999}`, 'Range-Unit': 'items' }
    });
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    existing.push(...chunk);
    if (chunk.length < 1000) break;
    offset += 1000;
  }

  const nextIdSet = new Set(dbRows.map(r => r.id));
  const toDelete = existing.map(r => r.id).filter(id => !nextIdSet.has(id));
  for (let i = 0; i < toDelete.length; i += 200) {
    const batch = toDelete.slice(i, i + 200).map(id => `"${String(id).replace(/"/g, '')}"`).join(',');
    await pgRestFetch(creds, `${table}?id=in.(${encodeURIComponent(batch)})`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }

  for (let i = 0; i < dbRows.length; i += 500) {
    const batch = dbRows.slice(i, i + 500);
    await pgRestFetch(creds, `${table}?on_conflict=id`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(batch)
    });
  }
}

async function upsertConfigKey(creds, key, val) {
  await pgRestFetch(creds, 'app_configs?on_conflict=config_key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([
      {
        config_key: key,
        config_value: val ?? {},
        updated_at: new Date().toISOString()
      }
    ])
  });
}

async function handleDbAction(creds, payload) {
  const action = payload.action;
  const nowIso = new Date().toISOString();

  if (action === 'syncAll') {
    if (Array.isArray(payload.mirSkus)) {
      await replaceTableRows(creds, 'mir_skus', payload.mirSkus.map(mirSkuToDb));
    }
    if (Array.isArray(payload.portalListings)) {
      await replaceTableRows(creds, 'portal_listings', payload.portalListings.map(listingToDb));
    }
    if (Array.isArray(payload.orders)) {
      await replaceTableRows(creds, 'orders', payload.orders.map(orderToDb));
    }
    if (Array.isArray(payload.returns)) {
      await replaceTableRows(creds, 'order_returns', payload.returns.map(returnToDb));
    }
    if (payload.dropdowns) await upsertConfigKey(creds, 'dropdowns', payload.dropdowns);
    if (payload.portalSettings) await upsertConfigKey(creds, 'portalSettings', payload.portalSettings);
    if (payload.customFields) await upsertConfigKey(creds, 'customFields', payload.customFields);
    if (payload.rolesUsers) await upsertConfigKey(creds, 'rolesUsers', payload.rolesUsers);
    if (payload.branding) await upsertConfigKey(creds, 'branding', payload.branding);
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'clearTransactions') {
    await replaceTableRows(creds, 'orders', []);
    await replaceTableRows(creds, 'order_returns', []);
    return { ok: true, clearedAt: nowIso };
  }

  if (action === 'clearOperationalRecords') {
    await replaceTableRows(creds, 'mir_skus', []);
    await replaceTableRows(creds, 'portal_listings', []);
    await replaceTableRows(creds, 'orders', []);
    await replaceTableRows(creds, 'order_returns', []);
    return { ok: true, clearedAt: nowIso };
  }

  if (action === 'saveMirSkus') {
    const list = payload.mirSkus || [];
    await replaceTableRows(creds, 'mir_skus', list.map(mirSkuToDb));
    return { ok: true, count: list.length };
  }

  if (action === 'savePortalListings') {
    const list = payload.portalListings || [];
    await replaceTableRows(creds, 'portal_listings', list.map(listingToDb));
    return { ok: true, count: list.length };
  }

  if (action === 'saveOrders') {
    const list = payload.orders || [];
    await replaceTableRows(creds, 'orders', list.map(orderToDb));
    return { ok: true, count: list.length };
  }

  if (action === 'saveReturns') {
    const list = payload.returns || [];
    await replaceTableRows(creds, 'order_returns', list.map(returnToDb));
    return { ok: true, count: list.length };
  }

  if (action === 'saveDropdowns') {
    await upsertConfigKey(creds, 'dropdowns', payload.dropdowns || {});
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'savePortalSettings') {
    await upsertConfigKey(creds, 'portalSettings', payload.portalSettings || {});
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'saveCustomFields') {
    await upsertConfigKey(creds, 'customFields', payload.customFields || []);
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'saveRolesUsers') {
    await upsertConfigKey(creds, 'rolesUsers', payload.rolesUsers || {});
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'saveBranding') {
    await upsertConfigKey(creds, 'branding', payload.branding || {});
    return { ok: true, syncedAt: nowIso };
  }

  throw new Error(`Unknown DB action: ${action}`);
}

export function attachSupabaseDbRoutes(middlewares) {
  middlewares.use('/api/db/config', async (req, res) => {
    if (req.method === 'GET') {
      return sendJson(res, 200, sanitizeDbConfigForClient(readDbCredentials()));
    }
    if (req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const prev = readDbCredentials();
        const next = {
          supabaseUrl: body.supabaseUrl !== undefined ? String(body.supabaseUrl || '').trim().replace(/\/+$/, '') : prev.supabaseUrl,
          serviceRoleKey: body.serviceRoleKey && String(body.serviceRoleKey).trim()
            ? String(body.serviceRoleKey).trim()
            : prev.serviceRoleKey,
          allowedDomains: body.allowedDomains !== undefined ? normalizeAllowedDomains(body.allowedDomains) : prev.allowedDomains,
          enforceDomainWhitelist: body.enforceDomainWhitelist !== undefined ? Boolean(body.enforceDomainWhitelist) : prev.enforceDomainWhitelist
        };
        writeDbCredentials(next);
        return sendJson(res, 200, sanitizeDbConfigForClient(next));
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  });

  middlewares.use('/api/db/ping', async (req, res) => {
    if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'GET required' });
    try {
      const creds = readDbCredentials();
      const rows = await pgRestFetch(creds, 'app_configs?select=config_key');
      return sendJson(res, 200, {
        ok: true,
        message: 'Connected to Supabase Cloud SQL (PostgreSQL).',
        supabaseUrl: creds.supabaseUrl,
        configKeys: Array.isArray(rows) ? rows.length : 0,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  });

  middlewares.use('/api/db/all', async (req, res) => {
    if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'GET required' });
    try {
      const creds = readDbCredentials();
      const rawUrl = String(req.url || '');
      const qs = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '';
      const params = new URLSearchParams(qs);
      const scope = String(params.get('scope') || '').trim();
      const offsetParam = params.get('offset');
      const limitParam = params.get('limit');
      const offset = offsetParam !== null ? Math.max(0, Number(offsetParam) || 0) : null;
      const limit = limitParam !== null ? Math.max(1, Math.min(2500, Number(limitParam) || 1000)) : null;

      if (scope === 'configs') {
        const cfgRows = await fetchAllRows(creds, 'app_configs', '');
        const cfgMap = new Map((cfgRows || []).map(c => [c.config_key, c.config_value]));
        return sendJson(res, 200, {
          ok: true,
          dropdowns: cfgMap.get('dropdowns') || null,
          portalSettings: cfgMap.get('portalSettings') || null,
          customFields: cfgMap.get('customFields') || null,
          rolesUsers: cfgMap.get('rolesUsers') || null,
          branding: cfgMap.get('branding') || null
        });
      }

      const fetchPagedOrAll = async (table, orderQuery, mapFn) => {
        if (offset !== null && limit !== null) {
          const allPage = [];
          let curOffset = offset;
          let remaining = limit;
          let hasMore = false;
          while (remaining > 0) {
            const pageSize = Math.min(1000, remaining);
            const q = orderQuery ? `?select=*&order=${orderQuery}` : '?select=*';
            const chunk = await pgRestFetch(creds, `${table}${q}`, {
              headers: {
                Range: `${curOffset}-${curOffset + pageSize - 1}`,
                'Range-Unit': 'items'
              }
            });
            const arr = Array.isArray(chunk) ? chunk : [];
            allPage.push(...arr.map(mapFn));
            if (arr.length < pageSize) {
              hasMore = false;
              break;
            }
            curOffset += arr.length;
            remaining -= arr.length;
            hasMore = true;
          }
          return { rows: allPage, hasMore, nextOffset: offset + allPage.length };
        }
        const rows = await fetchAllRows(creds, table, orderQuery);
        return { rows: rows.map(mapFn), hasMore: false, nextOffset: rows.length };
      };

      if (scope === 'mir_skus') {
        const resPage = await fetchPagedOrAll('mir_skus', 'updated_at.desc,id.asc', dbToMirSku);
        return sendJson(res, 200, { ok: true, ...resPage });
      }
      if (scope === 'portal_listings') {
        const resPage = await fetchPagedOrAll('portal_listings', 'updated_at.desc,id.asc', dbToListing);
        return sendJson(res, 200, { ok: true, ...resPage });
      }
      if (scope === 'orders') {
        const resPage = await fetchPagedOrAll('orders', 'sr_no.desc.nullslast,created_at.desc,id.asc', dbToOrder);
        return sendJson(res, 200, { ok: true, ...resPage });
      }
      if (scope === 'returns') {
        const resPage = await fetchPagedOrAll('order_returns', 'sr_no.desc.nullslast,created_at.desc,id.asc', dbToReturn);
        return sendJson(res, 200, { ok: true, ...resPage });
      }

      const [mirRows, lstRows, ordRows, retRows, cfgRows] = await Promise.all([
        fetchAllRows(creds, 'mir_skus', 'updated_at.desc'),
        fetchAllRows(creds, 'portal_listings', 'updated_at.desc'),
        fetchAllRows(creds, 'orders', 'sr_no.desc.nullslast,created_at.desc'),
        fetchAllRows(creds, 'order_returns', 'sr_no.desc.nullslast,created_at.desc'),
        fetchAllRows(creds, 'app_configs', '')
      ]);
      const cfgMap = new Map((cfgRows || []).map(c => [c.config_key, c.config_value]));
      return sendJson(res, 200, {
        ok: true,
        mirSkus: mirRows.map(dbToMirSku),
        portalListings: lstRows.map(dbToListing),
        orders: ordRows.map(dbToOrder),
        returns: retRows.map(dbToReturn),
        dropdowns: cfgMap.get('dropdowns') || null,
        portalSettings: cfgMap.get('portalSettings') || null,
        customFields: cfgMap.get('customFields') || null,
        rolesUsers: cfgMap.get('rolesUsers') || null,
        branding: cfgMap.get('branding') || null
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  });

  middlewares.use('/api/db/action', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST required' });
    try {
      const payload = await readJsonBody(req);
      const creds = readDbCredentials();
      const result = await handleDbAction(creds, payload);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  });
}

export function supabaseDbApiPlugin() {
  return {
    name: 'mir-supabase-db-middleware',
    configureServer(server) {
      attachSupabaseDbRoutes(server.middlewares);
    },
    configurePreviewServer(server) {
      attachSupabaseDbRoutes(server.middlewares);
    }
  };
}
