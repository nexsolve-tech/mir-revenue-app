import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const CRED_FILE = path.resolve(process.cwd(), '.gsheet-credentials.json');
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

const SHEET_NAMES = {
  MIR_SKU_MASTER: 'MIR_SKU_Master',
  PORTAL_LISTINGS: 'Portal_SKU_Listings',
  ORDER_BOOKING: 'Order_Booking',
  ORDER_RETURNS: 'Order_Returns',
  DROPDOWNS: 'Dropdown_Master',
  PORTAL_SETTINGS: 'Portal_Settings',
  CUSTOM_FIELDS: 'Custom_Fields',
  ROLES_USERS: 'Roles_And_Users'
};

const MIR_SKU_HEADERS = [
  'id',
  'mirSkuCode',
  'baseProductCode',
  'skuDescription',
  'type',
  'packSize',
  'packSizeEffectiveDate',
  'length',
  'height',
  'width',
  'uom',
  'weight',
  'customFieldValuesJson',
  'updatedAt'
];

const PORTAL_LISTING_HEADERS = [
  'id',
  'mirSkuCode',
  'portalName',
  'apolloSkuCode',
  'skuStatus',
  'msrp',
  'msrpEffectiveDate',
  'unitPrice',
  'unitEffectiveDate',
  'batchNo',
  'launchDate',
  'packSizeOverride',
  'updatedAt'
];

const ORDER_HEADERS = [
  'id',
  'srNo',
  'poNumber',
  'soNumber',
  'orderMonth',
  'poDate',
  'zipCode',
  'portalName',
  'internalSku',
  'orderQty',
  'unitPrice',
  'orderValue',
  'expectedPayment',
  'lineItemsJson',
  'orderDay',
  'dueDate',
  'orderDueDay',
  'assignedToWh',
  'soOrderTag',
  'processedBy',
  'orderCloseDate',
  'closeWithinDays',
  'daysLate',
  'portalPenaltyPercent',
  'penalty',
  'platformPenaltyAmount',
  'platformPenaltyRef',
  'penaltyVariance',
  'penaltyDisputeStatus',
  'penaltyNotes',
  'forwardTrackingId',
  'carrier',
  'expectedDod',
  'deliveredOrInTransit',
  'deliveryDate',
  'forwardTrackingComments',
  'trackingPackagesJson',
  'fulfillmentSplitMode',
  'poBacklog',
  'hasBacklog',
  'customFieldValuesJson',
  'createdAt',
  'updatedAt'
];

const RETURN_HEADERS = [
  'id',
  'srNo',
  'entryType',
  'matchedOrderId',
  'poNumber',
  'soNumber',
  'portalName',
  'sourceChannel',
  'returned',
  'rtvDate',
  'rtvNumber',
  'internalSku',
  'poQty',
  'returnQty',
  'fullOrPartial',
  'extendedReturnCost',
  'comments',
  'physicalStatus',
  'physicalReceivedDate',
  'receivedWh',
  'physicalTrackingId',
  'goodQty',
  'badQty',
  'qcInspectedBy',
  'qcNotes',
  'claimStatusManual',
  'claimStatus',
  'claimRef',
  'orderMonth',
  'createdAt',
  'updatedAt'
];

const CONFIG_HEADERS = ['configKey', 'jsonValue', 'updatedAt'];

const SHEET_HEADER_MAP = {
  [SHEET_NAMES.MIR_SKU_MASTER]: MIR_SKU_HEADERS,
  [SHEET_NAMES.PORTAL_LISTINGS]: PORTAL_LISTING_HEADERS,
  [SHEET_NAMES.ORDER_BOOKING]: ORDER_HEADERS,
  [SHEET_NAMES.ORDER_RETURNS]: RETURN_HEADERS,
  [SHEET_NAMES.DROPDOWNS]: CONFIG_HEADERS,
  [SHEET_NAMES.PORTAL_SETTINGS]: CONFIG_HEADERS,
  [SHEET_NAMES.CUSTOM_FIELDS]: CONFIG_HEADERS,
  [SHEET_NAMES.ROLES_USERS]: CONFIG_HEADERS
};

const tokenCache = {
  accessToken: '',
  expiresAt: 0,
  clientEmail: ''
};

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

export function extractSpreadsheetId(input = '') {
  const s = String(input || '').trim();
  if (!s) return '';
  const urlMatch = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch) return urlMatch[1];
  return s.replace(/[^a-zA-Z0-9-_]/g, '');
}

function normalizeAllowedDomains(list) {
  const arr = Array.isArray(list) ? list : String(list || '').split(',');
  const cleaned = arr
    .map(d => String(d || '').trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  const unique = Array.from(new Set(cleaned));
  return unique.length > 0 ? unique.slice(0, 5) : ['mir-mosaic.com'];
}

let runtimeCredOverride = null;

function normalizePemPrivateKey(raw = '') {
  let s = String(raw || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1);
  }
  s = s.replace(/\\n/g, '\n').replace(/\r/g, '').trim();
  if (!s) return '';
  const match = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/.exec(s);
  if (!match) return s;
  const label = match[1].trim();
  const body = match[2].replace(/\s+/g, '');
  const wrapped = (body.match(/.{1,64}/g) || [body]).join('\n');
  return `-----BEGIN ${label}-----\n${wrapped}\n-----END ${label}-----\n`;
}

function readEnvSheetCredentials() {
  const out = {};
  if (process.env.GSHEET_CREDENTIALS_B64) {
    try {
      const rawJson = Buffer.from(process.env.GSHEET_CREDENTIALS_B64.trim(), 'base64').toString('utf8');
      const sa = JSON.parse(rawJson);
      if (sa.clientEmail || sa.client_email) out.clientEmail = sa.clientEmail || sa.client_email;
      if (sa.privateKey || sa.private_key) out.privateKey = normalizePemPrivateKey(sa.privateKey || sa.private_key);
      if (sa.projectId || sa.project_id) out.projectId = sa.projectId || sa.project_id;
      if (sa.spreadsheetId) out.spreadsheetId = extractSpreadsheetId(sa.spreadsheetId);
      if (sa.sheetUrl) out.sheetUrl = sa.sheetUrl;
      if (Array.isArray(sa.allowedDomains)) out.allowedDomains = normalizeAllowedDomains(sa.allowedDomains);
      if (sa.enforceDomainWhitelist !== undefined) out.enforceDomainWhitelist = Boolean(sa.enforceDomainWhitelist);
    } catch (_) {}
  }
  if (process.env.GSHEET_SERVICE_ACCOUNT_JSON) {
    try {
      const sa = JSON.parse(process.env.GSHEET_SERVICE_ACCOUNT_JSON);
      if (sa.client_email) out.clientEmail = sa.client_email;
      if (sa.private_key) out.privateKey = normalizePemPrivateKey(sa.private_key);
      if (sa.project_id) out.projectId = sa.project_id;
    } catch (_) {}
  }
  if (process.env.GSHEET_CLIENT_EMAIL) out.clientEmail = process.env.GSHEET_CLIENT_EMAIL.trim();
  if (process.env.GSHEET_PRIVATE_KEY && !out.privateKey) out.privateKey = normalizePemPrivateKey(process.env.GSHEET_PRIVATE_KEY);
  if (process.env.GSHEET_PROJECT_ID) out.projectId = process.env.GSHEET_PROJECT_ID.trim();
  if (process.env.GSHEET_URL) {
    out.sheetUrl = process.env.GSHEET_URL.trim();
    out.spreadsheetId = extractSpreadsheetId(out.sheetUrl);
  }
  if (process.env.GSHEET_SPREADSHEET_ID) {
    out.spreadsheetId = extractSpreadsheetId(process.env.GSHEET_SPREADSHEET_ID.trim());
  }
  if (process.env.ALLOWED_DOMAINS) {
    out.allowedDomains = normalizeAllowedDomains(process.env.ALLOWED_DOMAINS);
  }
  if (process.env.ENFORCE_DOMAIN_WHITELIST !== undefined) {
    out.enforceDomainWhitelist = process.env.ENFORCE_DOMAIN_WHITELIST !== 'false';
  }
  return out;
}

function readCredentials() {
  const defaults = {
    spreadsheetId: '',
    sheetUrl: '',
    clientEmail: '',
    privateKey: '',
    projectId: '',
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
  const merged = {
    ...defaults,
    ...fileCreds,
    ...readEnvSheetCredentials(),
    ...(runtimeCredOverride || {})
  };
  merged.privateKey = normalizePemPrivateKey(merged.privateKey);
  merged.allowedDomains = normalizeAllowedDomains(merged.allowedDomains);
  return merged;
}

function writeCredentials(creds) {
  runtimeCredOverride = creds;
  try {
    fs.writeFileSync(CRED_FILE, JSON.stringify(creds, null, 2), 'utf8');
  } catch (_) {
    // Cloud environments with read-only filesystems keep config in memory for the running instance
  }
}

function sanitizeConfigForClient(creds) {
  return {
    ok: true,
    hasCredentials: Boolean(creds.clientEmail && creds.privateKey),
    isConfigured: Boolean(creds.clientEmail && creds.privateKey && creds.spreadsheetId),
    clientEmail: creds.clientEmail || '',
    projectId: creds.projectId || '',
    spreadsheetId: creds.spreadsheetId || '',
    sheetUrl: creds.sheetUrl || '',
    allowedDomains: normalizeAllowedDomains(creds.allowedDomains),
    enforceDomainWhitelist: creds.enforceDomainWhitelist !== false
  };
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getServiceAccountToken(creds) {
  if (!creds.clientEmail || !creds.privateKey) {
    throw new Error('Google Service Account JSON credentials are not configured on the server yet.');
  }
  if (!creds.spreadsheetId) {
    throw new Error('Google Spreadsheet URL / ID is missing.');
  }

  const now = Date.now();
  if (
    tokenCache.accessToken &&
    tokenCache.clientEmail === creds.clientEmail &&
    tokenCache.expiresAt > now + 60000
  ) {
    return tokenCache.accessToken;
  }

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: SHEETS_SCOPE,
      aud: 'https://oauth2.googleapis.com/token',
      exp,
      iat
    })
  );

  const signingInput = `${header}.${claimSet}`;
  const privateKey = String(creds.privateKey).replace(/\\n/g, '\n');

  let signature;
  try {
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    signature = base64UrlEncode(signer.sign(privateKey));
  } catch (err) {
    throw new Error(`Invalid Service Account private key format: ${err.message}`);
  }

  const assertion = `${signingInput}.${signature}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }).toString()
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(
      `Google OAuth token exchange failed (${res.status}): ${data.error_description || data.error || 'Verify Service Account JSON key'}`
    );
  }

  const ttl = Number(data.expires_in || 3600);
  tokenCache.accessToken = data.access_token;
  tokenCache.clientEmail = creds.clientEmail;
  tokenCache.expiresAt = now + ttl * 1000;
  return tokenCache.accessToken;
}

async function sheetsFetch(creds, suffixPath, options = {}) {
  const token = await getServiceAccountToken(creds);
  const spreadsheetId = encodeURIComponent(creds.spreadsheetId);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}${suffixPath}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const gErr = json?.error?.message || `Google Sheets API HTTP ${res.status}`;
    if (res.status === 403 && gErr.toLowerCase().includes('permission')) {
      throw new Error(
        `Permission denied on Google Sheet. Please click Share in your Google Sheet and add "${creds.clientEmail}" as an Editor.`
      );
    }
    throw new Error(gErr);
  }

  return json;
}

function normalizeMirSkuRow(sku) {
  return {
    id: sku.id || '',
    mirSkuCode: sku.mirSkuCode || '',
    baseProductCode: sku.baseProductCode || sku.mirSkuCode || '',
    skuDescription: sku.skuDescription || '',
    type: sku.type || '',
    packSize: sku.packSize || '',
    packSizeEffectiveDate: sku.packSizeEffectiveDate || '',
    length: sku.length ?? '',
    height: sku.height ?? '',
    width: sku.width ?? '',
    uom: sku.uom || '',
    weight: sku.weight ?? '',
    customFieldValuesJson: JSON.stringify(sku.customFieldValues || {}),
    updatedAt: sku.updatedAt || new Date().toISOString()
  };
}

function normalizePortalListingRow(lst) {
  return {
    id: lst.id || '',
    mirSkuCode: lst.mirSkuCode || '',
    portalName: lst.portalName || '',
    apolloSkuCode: lst.apolloSkuCode || '',
    skuStatus: lst.skuStatus || '',
    msrp: lst.msrp ?? '',
    msrpEffectiveDate: lst.msrpEffectiveDate || '',
    unitPrice: lst.unitPrice ?? '',
    unitEffectiveDate: lst.unitEffectiveDate || '',
    batchNo: lst.batchNo || '',
    launchDate: lst.launchDate || '',
    packSizeOverride: lst.packSizeOverride || '',
    updatedAt: lst.updatedAt || new Date().toISOString()
  };
}

function normalizeOrderRow(order) {
  const lines = Array.isArray(order.lineItems) ? order.lineItems : [];
  const firstLine = lines[0] || {};
  return {
    id: order.id || '',
    srNo: order.srNo ?? '',
    poNumber: order.poNumber || '',
    soNumber: order.soNumber || '',
    orderMonth: order.orderMonth || '',
    poDate: order.poDate || '',
    zipCode: order.zipCode || '',
    portalName: order.portalName || '',
    internalSku:
      lines.length > 1
        ? lines.map(l => l.internalSku).join(', ')
        : firstLine.internalSku || order.internalSku || '',
    orderQty: order.orderQty ?? '',
    unitPrice: order.unitPrice ?? '',
    orderValue: order.orderValue ?? '',
    expectedPayment: order.expectedPayment ?? '',
    lineItemsJson: JSON.stringify(lines),
    orderDay: order.orderDay || '',
    dueDate: order.dueDate || '',
    orderDueDay: order.orderDueDay || '',
    assignedToWh: order.assignedToWh || '',
    soOrderTag: order.soOrderTag || '',
    processedBy: order.processedBy || '',
    orderCloseDate: order.orderCloseDate || '',
    closeWithinDays: order.closeWithinDays ?? '',
    daysLate: order.daysLate ?? '',
    portalPenaltyPercent: order.portalPenaltyPercent ?? '',
    penalty: order.penalty ?? '',
    platformPenaltyAmount: order.platformPenaltyAmount ?? '',
    platformPenaltyRef: order.platformPenaltyRef || '',
    penaltyVariance: order.penaltyVariance ?? '',
    penaltyDisputeStatus: order.penaltyDisputeStatus || '',
    penaltyNotes: order.penaltyNotes || '',
    forwardTrackingId: order.forwardTrackingId || '',
    carrier: order.carrier || '',
    expectedDod: order.expectedDod || '',
    deliveredOrInTransit: order.deliveredOrInTransit || '',
    deliveryDate: order.deliveryDate || '',
    forwardTrackingComments: order.forwardTrackingComments || '',
    trackingPackagesJson: JSON.stringify(order.trackingPackages || []),
    fulfillmentSplitMode: Boolean(order.fulfillmentSplitMode),
    poBacklog: Boolean(order.poBacklog),
    hasBacklog: Boolean(order.hasBacklog),
    customFieldValuesJson: JSON.stringify(order.customFieldValues || {}),
    createdAt: order.createdAt || new Date().toISOString(),
    updatedAt: order.updatedAt || new Date().toISOString()
  };
}

function normalizeReturnRow(ret) {
  return {
    id: ret.id || '',
    srNo: ret.srNo ?? '',
    entryType: ret.entryType || 'Matched PO',
    matchedOrderId: ret.matchedOrderId || '',
    poNumber: ret.poNumber || '',
    soNumber: ret.soNumber || '',
    portalName: ret.portalName || '',
    sourceChannel: ret.sourceChannel || '',
    returned: ret.returned || 'Yes',
    rtvDate: ret.rtvDate || '',
    rtvNumber: ret.rtvNumber || '',
    internalSku: ret.internalSku || '',
    poQty: ret.poQty ?? '',
    returnQty: ret.returnQty ?? '',
    fullOrPartial: ret.fullOrPartial || '',
    extendedReturnCost: ret.extendedReturnCost ?? '',
    comments: ret.comments || '',
    physicalStatus: ret.physicalStatus || '',
    physicalReceivedDate: ret.physicalReceivedDate || '',
    receivedWh: ret.receivedWh || '',
    physicalTrackingId: ret.physicalTrackingId || '',
    goodQty: ret.goodQty ?? '',
    badQty: ret.badQty ?? '',
    qcInspectedBy: ret.qcInspectedBy || '',
    qcNotes: ret.qcNotes || '',
    claimStatusManual: Boolean(ret.claimStatusManual),
    claimStatus: ret.claimStatus || '',
    claimRef: ret.claimRef || '',
    orderMonth: ret.orderMonth || '',
    createdAt: ret.createdAt || new Date().toISOString(),
    updatedAt: ret.updatedAt || new Date().toISOString()
  };
}

function columnIndexToLetter(colCount) {
  let num = colCount;
  let letter = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    num = Math.floor((num - 1) / 26);
  }
  return letter || 'Z';
}

async function ensureAllSheets(creds, targetSheetNames = Object.values(SHEET_NAMES)) {
  const meta = await sheetsFetch(creds, '?fields=properties.title,sheets.properties(sheetId,title)');
  const existingMap = new Map();
  (meta.sheets || []).forEach(s => {
    existingMap.set(s.properties.title, s.properties.sheetId);
  });

  const missingNames = targetSheetNames.filter(name => !existingMap.has(name));
  if (missingNames.length > 0) {
    const addRes = await sheetsFetch(creds, ':batchUpdate', {
      method: 'POST',
      body: JSON.stringify({
        requests: missingNames.map(title => ({
          addSheet: { properties: { title } }
        }))
      })
    });
    (addRes.replies || []).forEach(r => {
      if (r.addSheet?.properties) {
        existingMap.set(r.addSheet.properties.title, r.addSheet.properties.sheetId);
      }
    });
  }

  // Batch read row 1 headers for target tabs
  const rangesParam = targetSheetNames
    .map(name => `ranges=${encodeURIComponent(`'${name}'!1:1`)}`)
    .join('&');
  const headerRead = await sheetsFetch(creds, `/values:batchGet?${rangesParam}`);

  const valueUpdates = [];
  const formatRequests = [];

  (headerRead.valueRanges || []).forEach((vr, idx) => {
    const sheetName = targetSheetNames[idx];
    const headers = SHEET_HEADER_MAP[sheetName];
    if (!headers) return;
    const existingRow = (vr.values && vr.values[0]) || [];
    const mismatch =
      existingRow.length < headers.length ||
      headers.some((h, cIdx) => String(existingRow[cIdx] || '') !== h);

    if (mismatch) {
      const endCol = columnIndexToLetter(headers.length);
      valueUpdates.push({
        range: `'${sheetName}'!A1:${endCol}1`,
        values: [headers]
      });

      const sheetId = existingMap.get(sheetName);
      if (sheetId !== undefined) {
        formatRequests.push(
          {
            repeatCell: {
              range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: headers.length },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.118, green: 0.161, blue: 0.231 },
                  textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true }
                }
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)'
            }
          },
          {
            repeatCell: {
              range: { sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: headers.length },
              cell: {
                userEnteredFormat: {
                  numberFormat: { type: 'TEXT' }
                }
              },
              fields: 'userEnteredFormat.numberFormat'
            }
          },
          {
            updateSheetProperties: {
              properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
              fields: 'gridProperties.frozenRowCount'
            }
          }
        );
      }
    }
  });

  if (valueUpdates.length > 0) {
    await sheetsFetch(creds, '/values:batchUpdate', {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: valueUpdates
      })
    });
  }

  if (formatRequests.length > 0) {
    await sheetsFetch(creds, ':batchUpdate', {
      method: 'POST',
      body: JSON.stringify({ requests: formatRequests })
    });
  }

  return meta;
}

async function overwriteSheetsBatch(creds, sheetUpdates) {
  const targetNames = sheetUpdates.map(u => u.sheetName);
  await ensureAllSheets(creds, targetNames);

  const clearRanges = sheetUpdates.map(u => {
    const endCol = columnIndexToLetter(Math.max(u.headers.length, 45));
    return `'${u.sheetName}'!A2:${endCol}`;
  });

  await sheetsFetch(creds, '/values:batchClear', {
    method: 'POST',
    body: JSON.stringify({ ranges: clearRanges })
  });

  const dataUpdates = [];
  sheetUpdates.forEach(u => {
    if (!u.rows || u.rows.length === 0) return;
    const endCol = columnIndexToLetter(u.headers.length);
    const endRow = 1 + u.rows.length;
    dataUpdates.push({
      range: `'${u.sheetName}'!A2:${endCol}${endRow}`,
      values: u.rows
    });
  });

  if (dataUpdates.length > 0) {
    await sheetsFetch(creds, '/values:batchUpdate', {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: dataUpdates
      })
    });
  }
}

function buildTableMatrix(headers, objects) {
  return (objects || []).map(obj =>
    headers.map(h => {
      const val = obj[h];
      if (val === undefined || val === null) return '';
      if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
      return val;
    })
  );
}

function parseTableValues(values, jsonKeys = []) {
  if (!Array.isArray(values) || values.length < 2) return [];
  const headers = values[0];
  const boolKeys = new Set(['fulfillmentSplitMode', 'poBacklog', 'hasBacklog', 'claimStatusManual']);
  const numericKeys = new Set([
    'srNo',
    'length',
    'height',
    'width',
    'weight',
    'msrp',
    'unitPrice',
    'orderQty',
    'orderValue',
    'expectedPayment',
    'closeWithinDays',
    'daysLate',
    'portalPenaltyPercent',
    'penalty',
    'platformPenaltyAmount',
    'penaltyVariance',
    'poQty',
    'returnQty',
    'extendedReturnCost',
    'goodQty',
    'badQty'
  ]);

  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i] || [];
    if (row.every(c => c === '' || c === null || c === undefined)) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      let val = row[idx] !== undefined ? row[idx] : '';
      if (boolKeys.has(h) && typeof val === 'string') {
        val = val.toLowerCase() === 'true';
      } else if (numericKeys.has(h) && val !== '' && typeof val === 'string') {
        const num = Number(val);
        if (Number.isFinite(num)) val = num;
      }
      obj[h] = val;
    });

    jsonKeys.forEach(jk => {
      if (jk === 'lineItemsJson') {
        try {
          obj.lineItems = obj[jk] ? JSON.parse(obj[jk]) : [];
        } catch {
          obj.lineItems = [];
        }
        delete obj[jk];
      } else if (jk === 'trackingPackagesJson') {
        try {
          obj.trackingPackages = obj[jk] ? JSON.parse(obj[jk]) : [];
        } catch {
          obj.trackingPackages = [];
        }
        delete obj[jk];
      } else if (jk === 'customFieldValuesJson') {
        try {
          obj.customFieldValues = obj[jk] ? JSON.parse(obj[jk]) : {};
        } catch {
          obj.customFieldValues = {};
        }
        delete obj[jk];
      }
    });
    rows.push(obj);
  }
  return rows;
}

function parseKeyValueSheet(values, expectedKey) {
  if (!Array.isArray(values) || values.length < 2) return null;
  for (let i = 1; i < values.length; i++) {
    const row = values[i] || [];
    if (row[0] === expectedKey && row[1]) {
      try {
        return JSON.parse(row[1]);
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function handleSheetAction(creds, payload) {
  const action = payload.action;
  const nowIso = new Date().toISOString();

  if (action === 'syncAll') {
    const updates = [];
    if (Array.isArray(payload.mirSkus)) {
      updates.push({
        sheetName: SHEET_NAMES.MIR_SKU_MASTER,
        headers: MIR_SKU_HEADERS,
        rows: buildTableMatrix(MIR_SKU_HEADERS, payload.mirSkus.map(normalizeMirSkuRow))
      });
    }
    if (Array.isArray(payload.portalListings)) {
      updates.push({
        sheetName: SHEET_NAMES.PORTAL_LISTINGS,
        headers: PORTAL_LISTING_HEADERS,
        rows: buildTableMatrix(PORTAL_LISTING_HEADERS, payload.portalListings.map(normalizePortalListingRow))
      });
    }
    if (Array.isArray(payload.orders)) {
      updates.push({
        sheetName: SHEET_NAMES.ORDER_BOOKING,
        headers: ORDER_HEADERS,
        rows: buildTableMatrix(ORDER_HEADERS, payload.orders.map(normalizeOrderRow))
      });
    }
    if (Array.isArray(payload.returns)) {
      updates.push({
        sheetName: SHEET_NAMES.ORDER_RETURNS,
        headers: RETURN_HEADERS,
        rows: buildTableMatrix(RETURN_HEADERS, payload.returns.map(normalizeReturnRow))
      });
    }
    if (payload.dropdowns) {
      updates.push({
        sheetName: SHEET_NAMES.DROPDOWNS,
        headers: CONFIG_HEADERS,
        rows: [['dropdowns', JSON.stringify(payload.dropdowns), nowIso]]
      });
    }
    if (payload.portalSettings) {
      updates.push({
        sheetName: SHEET_NAMES.PORTAL_SETTINGS,
        headers: CONFIG_HEADERS,
        rows: [['portalSettings', JSON.stringify(payload.portalSettings), nowIso]]
      });
    }
    if (payload.customFields) {
      updates.push({
        sheetName: SHEET_NAMES.CUSTOM_FIELDS,
        headers: CONFIG_HEADERS,
        rows: [['customFields', JSON.stringify(payload.customFields), nowIso]]
      });
    }
    if (payload.rolesUsers) {
      updates.push({
        sheetName: SHEET_NAMES.ROLES_USERS,
        headers: CONFIG_HEADERS,
        rows: [['rolesUsers', JSON.stringify(payload.rolesUsers), nowIso]]
      });
    }
    if (updates.length > 0) {
      await overwriteSheetsBatch(creds, updates);
    }
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'clearOperationalRecords') {
    await overwriteSheetsBatch(creds, [
      { sheetName: SHEET_NAMES.MIR_SKU_MASTER, headers: MIR_SKU_HEADERS, rows: [] },
      { sheetName: SHEET_NAMES.PORTAL_LISTINGS, headers: PORTAL_LISTING_HEADERS, rows: [] },
      { sheetName: SHEET_NAMES.ORDER_BOOKING, headers: ORDER_HEADERS, rows: [] },
      { sheetName: SHEET_NAMES.ORDER_RETURNS, headers: RETURN_HEADERS, rows: [] }
    ]);
    return { ok: true, clearedAt: nowIso };
  }

  if (action === 'clearTransactions') {
    await overwriteSheetsBatch(creds, [
      { sheetName: SHEET_NAMES.ORDER_BOOKING, headers: ORDER_HEADERS, rows: [] },
      { sheetName: SHEET_NAMES.ORDER_RETURNS, headers: RETURN_HEADERS, rows: [] }
    ]);
    return { ok: true, clearedAt: nowIso };
  }

  if (action === 'saveMirSkus') {
    const list = payload.mirSkus || [];
    await overwriteSheetsBatch(creds, [
      {
        sheetName: SHEET_NAMES.MIR_SKU_MASTER,
        headers: MIR_SKU_HEADERS,
        rows: buildTableMatrix(MIR_SKU_HEADERS, list.map(normalizeMirSkuRow))
      }
    ]);
    return { ok: true, count: list.length };
  }

  if (action === 'savePortalListings') {
    const list = payload.portalListings || [];
    await overwriteSheetsBatch(creds, [
      {
        sheetName: SHEET_NAMES.PORTAL_LISTINGS,
        headers: PORTAL_LISTING_HEADERS,
        rows: buildTableMatrix(PORTAL_LISTING_HEADERS, list.map(normalizePortalListingRow))
      }
    ]);
    return { ok: true, count: list.length };
  }

  if (action === 'saveOrders') {
    const list = payload.orders || [];
    await overwriteSheetsBatch(creds, [
      {
        sheetName: SHEET_NAMES.ORDER_BOOKING,
        headers: ORDER_HEADERS,
        rows: buildTableMatrix(ORDER_HEADERS, list.map(normalizeOrderRow))
      }
    ]);
    return { ok: true, count: list.length };
  }

  if (action === 'saveReturns') {
    const list = payload.returns || [];
    await overwriteSheetsBatch(creds, [
      {
        sheetName: SHEET_NAMES.ORDER_RETURNS,
        headers: RETURN_HEADERS,
        rows: buildTableMatrix(RETURN_HEADERS, list.map(normalizeReturnRow))
      }
    ]);
    return { ok: true, count: list.length };
  }

  if (action === 'saveDropdowns') {
    await overwriteSheetsBatch(creds, [
      {
        sheetName: SHEET_NAMES.DROPDOWNS,
        headers: CONFIG_HEADERS,
        rows: [['dropdowns', JSON.stringify(payload.dropdowns || {}), nowIso]]
      }
    ]);
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'savePortalSettings') {
    await overwriteSheetsBatch(creds, [
      {
        sheetName: SHEET_NAMES.PORTAL_SETTINGS,
        headers: CONFIG_HEADERS,
        rows: [['portalSettings', JSON.stringify(payload.portalSettings || {}), nowIso]]
      }
    ]);
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'saveCustomFields') {
    await overwriteSheetsBatch(creds, [
      {
        sheetName: SHEET_NAMES.CUSTOM_FIELDS,
        headers: CONFIG_HEADERS,
        rows: [['customFields', JSON.stringify(payload.customFields || []), nowIso]]
      }
    ]);
    return { ok: true, syncedAt: nowIso };
  }

  if (action === 'saveRolesUsers') {
    await overwriteSheetsBatch(creds, [
      {
        sheetName: SHEET_NAMES.ROLES_USERS,
        headers: CONFIG_HEADERS,
        rows: [['rolesUsers', JSON.stringify(payload.rolesUsers || {}), nowIso]]
      }
    ]);
    return { ok: true, syncedAt: nowIso };
  }

  throw new Error(`Unknown action: ${action}`);
}

function attachRoutes(middlewares) {
  middlewares.use('/api/gsheets/config', async (req, res) => {
    if (req.method === 'GET') {
      const creds = readCredentials();
      return sendJson(res, 200, sanitizeConfigForClient(creds));
    }

    if (req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const prev = readCredentials();

        let parsedSa = null;
        if (body.serviceAccountJson && String(body.serviceAccountJson).trim()) {
          try {
            parsedSa =
              typeof body.serviceAccountJson === 'string'
                ? JSON.parse(body.serviceAccountJson)
                : body.serviceAccountJson;
          } catch {
            return sendJson(res, 400, {
              ok: false,
              error: 'Invalid Service Account JSON file. Please paste the full downloaded .json content.'
            });
          }
          if (!parsedSa?.client_email || !parsedSa?.private_key) {
            return sendJson(res, 400, {
              ok: false,
              error: 'Service Account JSON must contain both "client_email" and "private_key".'
            });
          }
        }

        const rawSheetInput = body.sheetUrl !== undefined ? body.sheetUrl : body.spreadsheetId;
        const spreadsheetId =
          rawSheetInput !== undefined
            ? extractSpreadsheetId(rawSheetInput)
            : prev.spreadsheetId;

        const next = {
          spreadsheetId,
          sheetUrl: body.sheetUrl !== undefined ? String(body.sheetUrl || '').trim() : prev.sheetUrl,
          clientEmail: parsedSa?.client_email || (body.clientEmail !== undefined ? String(body.clientEmail).trim() : prev.clientEmail),
          privateKey: parsedSa?.private_key || prev.privateKey,
          projectId: parsedSa?.project_id || prev.projectId,
          allowedDomains:
            body.allowedDomains !== undefined
              ? normalizeAllowedDomains(body.allowedDomains)
              : normalizeAllowedDomains(prev.allowedDomains),
          enforceDomainWhitelist:
            body.enforceDomainWhitelist !== undefined
              ? Boolean(body.enforceDomainWhitelist)
              : prev.enforceDomainWhitelist !== false
        };

        writeCredentials(next);
        tokenCache.accessToken = '';
        tokenCache.expiresAt = 0;
        tokenCache.clientEmail = '';

        return sendJson(res, 200, sanitizeConfigForClient(next));
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  });

  middlewares.use('/api/gsheets/ping', async (req, res) => {
    if (req.method !== 'GET') {
      return sendJson(res, 405, { ok: false, error: 'GET required' });
    }
    try {
      const creds = readCredentials();
      const meta = await sheetsFetch(creds, '?fields=properties.title,sheets.properties.title');
      return sendJson(res, 200, {
        ok: true,
        message: `Connected to "${meta?.properties?.title || 'Google Sheet'}" via Service Account.`,
        spreadsheetTitle: meta?.properties?.title || '',
        sheetCount: (meta?.sheets || []).length,
        clientEmail: creds.clientEmail,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  });

  middlewares.use('/api/gsheets/all', async (req, res) => {
    if (req.method !== 'GET') {
      return sendJson(res, 405, { ok: false, error: 'GET required' });
    }
    try {
      const creds = readCredentials();
      const allNames = Object.values(SHEET_NAMES);
      await ensureAllSheets(creds, allNames);

      const rangesParam = allNames
        .map(name => `ranges=${encodeURIComponent(`'${name}'!A1:AZ`)}`)
        .join('&');
      const batchRes = await sheetsFetch(creds, `/values:batchGet?${rangesParam}`);

      const bySheet = new Map();
      (batchRes.valueRanges || []).forEach((vr, idx) => {
        bySheet.set(allNames[idx], vr.values || []);
      });

      return sendJson(res, 200, {
        ok: true,
        mirSkus: parseTableValues(bySheet.get(SHEET_NAMES.MIR_SKU_MASTER), ['customFieldValuesJson']),
        portalListings: parseTableValues(bySheet.get(SHEET_NAMES.PORTAL_LISTINGS), []),
        orders: parseTableValues(bySheet.get(SHEET_NAMES.ORDER_BOOKING), [
          'lineItemsJson',
          'trackingPackagesJson',
          'customFieldValuesJson'
        ]),
        returns: parseTableValues(bySheet.get(SHEET_NAMES.ORDER_RETURNS), []),
        dropdowns: parseKeyValueSheet(bySheet.get(SHEET_NAMES.DROPDOWNS), 'dropdowns'),
        portalSettings: parseKeyValueSheet(bySheet.get(SHEET_NAMES.PORTAL_SETTINGS), 'portalSettings'),
        customFields: parseKeyValueSheet(bySheet.get(SHEET_NAMES.CUSTOM_FIELDS), 'customFields'),
        rolesUsers: parseKeyValueSheet(bySheet.get(SHEET_NAMES.ROLES_USERS), 'rolesUsers')
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  });

  middlewares.use('/api/gsheets/action', async (req, res) => {
    if (req.method !== 'POST') {
      return sendJson(res, 405, { ok: false, error: 'POST required' });
    }
    try {
      const payload = await readJsonBody(req);
      const creds = readCredentials();
      const result = await handleSheetAction(creds, payload);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  });
}

export function attachGoogleSheetsRoutes(middlewares) {
  return attachRoutes(middlewares);
}

export function googleSheetsApiPlugin() {
  return {
    name: 'mir-google-sheets-service-account-middleware',
    configureServer(server) {
      attachRoutes(server.middlewares);
    },
    configurePreviewServer(server) {
      attachRoutes(server.middlewares);
    }
  };
}
