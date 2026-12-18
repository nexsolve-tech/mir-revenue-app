/**
 * ============================================================================
 * MIR REVENUE & E-COMMERCE OPERATIONS HUB — GOOGLE APPS SCRIPT BACKEND
 * ============================================================================
 * Setup Instructions:
 * 1. Open your Google Sheet (or create a new one at sheets.new).
 * 2. Go to Extensions -> Apps Script.
 * 3. Delete any existing code in Code.gs and paste this entire script.
 * 4. Click Save (Ctrl+S).
 * 5. Click Deploy -> New deployment -> Select type: "Web app".
 *    - Description: MIR Revenue API v1
 *    - Execute as: Me
 *    - Who has access: Anyone (or Anyone with Google account in your org)
 * 6. Authorize permissions when prompted, then copy the Web App URL.
 * 7. Paste the Web App URL inside the app under "Setup -> Google Sheet Sync".
 * ============================================================================
 */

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

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'ping';
    if (action === 'ping') {
      return jsonResponse({ ok: true, message: 'MIR Revenue Google Sheet API is live', timestamp: new Date().toISOString() });
    }
    if (action === 'getAllData') {
      ensureAllSheets();
      return jsonResponse({
        ok: true,
        mirSkus: readTableRows(SHEET_NAMES.MIR_SKU_MASTER, ['customFieldValuesJson']),
        portalListings: readTableRows(SHEET_NAMES.PORTAL_LISTINGS, []),
        orders: readTableRows(SHEET_NAMES.ORDER_BOOKING, ['lineItemsJson', 'trackingPackagesJson', 'customFieldValuesJson']),
        returns: readTableRows(SHEET_NAMES.ORDER_RETURNS, []),
        dropdowns: readKeyValueConfig(SHEET_NAMES.DROPDOWNS, 'dropdowns'),
        portalSettings: readKeyValueConfig(SHEET_NAMES.PORTAL_SETTINGS, 'portalSettings'),
        customFields: readKeyValueConfig(SHEET_NAMES.CUSTOM_FIELDS, 'customFields'),
        rolesUsers: readKeyValueConfig(SHEET_NAMES.ROLES_USERS, 'rolesUsers')
      });
    }
    return jsonResponse({ ok: false, error: 'Unknown GET action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    ensureAllSheets();
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = payload.action;

    if (action === 'syncAll') {
      if (Array.isArray(payload.mirSkus)) {
        overwriteTableRows(SHEET_NAMES.MIR_SKU_MASTER, MIR_SKU_HEADERS, payload.mirSkus.map(normalizeMirSkuRow));
      }
      if (Array.isArray(payload.portalListings)) {
        overwriteTableRows(SHEET_NAMES.PORTAL_LISTINGS, PORTAL_LISTING_HEADERS, payload.portalListings.map(normalizePortalListingRow));
      }
      if (Array.isArray(payload.orders)) {
        overwriteTableRows(SHEET_NAMES.ORDER_BOOKING, ORDER_HEADERS, payload.orders.map(normalizeOrderRow));
      }
      if (Array.isArray(payload.returns)) {
        overwriteTableRows(SHEET_NAMES.ORDER_RETURNS, RETURN_HEADERS, payload.returns.map(normalizeReturnRow));
      }
      if (payload.dropdowns) {
        writeKeyValueConfig(SHEET_NAMES.DROPDOWNS, 'dropdowns', payload.dropdowns);
      }
      if (payload.portalSettings) {
        writeKeyValueConfig(SHEET_NAMES.PORTAL_SETTINGS, 'portalSettings', payload.portalSettings);
      }
      if (payload.customFields) {
        writeKeyValueConfig(SHEET_NAMES.CUSTOM_FIELDS, 'customFields', payload.customFields);
      }
      if (payload.rolesUsers) {
        writeKeyValueConfig(SHEET_NAMES.ROLES_USERS, 'rolesUsers', payload.rolesUsers);
      }
      return jsonResponse({ ok: true, syncedAt: new Date().toISOString() });
    }

    if (action === 'clearOperationalRecords') {
      overwriteTableRows(SHEET_NAMES.MIR_SKU_MASTER, MIR_SKU_HEADERS, []);
      overwriteTableRows(SHEET_NAMES.PORTAL_LISTINGS, PORTAL_LISTING_HEADERS, []);
      overwriteTableRows(SHEET_NAMES.ORDER_BOOKING, ORDER_HEADERS, []);
      overwriteTableRows(SHEET_NAMES.ORDER_RETURNS, RETURN_HEADERS, []);
      return jsonResponse({ ok: true, clearedAt: new Date().toISOString() });
    }

    if (action === 'clearTransactions') {
      overwriteTableRows(SHEET_NAMES.ORDER_BOOKING, ORDER_HEADERS, []);
      overwriteTableRows(SHEET_NAMES.ORDER_RETURNS, RETURN_HEADERS, []);
      return jsonResponse({ ok: true, clearedAt: new Date().toISOString() });
    }

    if (action === 'saveMirSkus') {
      overwriteTableRows(SHEET_NAMES.MIR_SKU_MASTER, MIR_SKU_HEADERS, (payload.mirSkus || []).map(normalizeMirSkuRow));
      return jsonResponse({ ok: true, count: (payload.mirSkus || []).length });
    }

    if (action === 'savePortalListings') {
      overwriteTableRows(SHEET_NAMES.PORTAL_LISTINGS, PORTAL_LISTING_HEADERS, (payload.portalListings || []).map(normalizePortalListingRow));
      return jsonResponse({ ok: true, count: (payload.portalListings || []).length });
    }

    if (action === 'saveOrders') {
      overwriteTableRows(SHEET_NAMES.ORDER_BOOKING, ORDER_HEADERS, (payload.orders || []).map(normalizeOrderRow));
      return jsonResponse({ ok: true, count: (payload.orders || []).length });
    }

    if (action === 'saveReturns') {
      overwriteTableRows(SHEET_NAMES.ORDER_RETURNS, RETURN_HEADERS, (payload.returns || []).map(normalizeReturnRow));
      return jsonResponse({ ok: true, count: (payload.returns || []).length });
    }

    if (action === 'saveDropdowns') {
      writeKeyValueConfig(SHEET_NAMES.DROPDOWNS, 'dropdowns', payload.dropdowns || {});
      return jsonResponse({ ok: true, syncedAt: new Date().toISOString() });
    }

    if (action === 'savePortalSettings') {
      writeKeyValueConfig(SHEET_NAMES.PORTAL_SETTINGS, 'portalSettings', payload.portalSettings || {});
      return jsonResponse({ ok: true, syncedAt: new Date().toISOString() });
    }

    if (action === 'saveCustomFields') {
      writeKeyValueConfig(SHEET_NAMES.CUSTOM_FIELDS, 'customFields', payload.customFields || []);
      return jsonResponse({ ok: true });
    }

    if (action === 'saveRolesUsers') {
      writeKeyValueConfig(SHEET_NAMES.ROLES_USERS, 'rolesUsers', payload.rolesUsers || {});
      return jsonResponse({ ok: true });
    }

    if (action === 'trackPackages') {
      const results = trackPackagesViaCarrierApis(payload.packages || []);
      return jsonResponse({ ok: true, results: results });
    }

    return jsonResponse({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function ensureAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheetWithHeaders(ss, SHEET_NAMES.MIR_SKU_MASTER, MIR_SKU_HEADERS);
  ensureSheetWithHeaders(ss, SHEET_NAMES.PORTAL_LISTINGS, PORTAL_LISTING_HEADERS);
  ensureSheetWithHeaders(ss, SHEET_NAMES.ORDER_BOOKING, ORDER_HEADERS);
  ensureSheetWithHeaders(ss, SHEET_NAMES.ORDER_RETURNS, RETURN_HEADERS);
  ensureSheetWithHeaders(ss, SHEET_NAMES.DROPDOWNS, ['configKey', 'jsonValue', 'updatedAt']);
  ensureSheetWithHeaders(ss, SHEET_NAMES.PORTAL_SETTINGS, ['configKey', 'jsonValue', 'updatedAt']);
  ensureSheetWithHeaders(ss, SHEET_NAMES.CUSTOM_FIELDS, ['configKey', 'jsonValue', 'updatedAt']);
  ensureSheetWithHeaders(ss, SHEET_NAMES.ROLES_USERS, ['configKey', 'jsonValue', 'updatedAt']);
}

function ensureSheetWithHeaders(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  const needsHeaderInit = sheet.getLastRow() === 0 || sheet.getLastColumn() < headers.length;
  let headerMismatch = false;
  if (!needsHeaderInit) {
    const existing = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    headerMismatch = headers.some((h, idx) => String(existing[idx] || '') !== h);
  }
  if (needsHeaderInit || headerMismatch) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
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
    internalSku: lines.length > 1 ? lines.map(l => l.internalSku).join(', ') : (firstLine.internalSku || order.internalSku || ''),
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

function overwriteTableRows(sheetName, headers, rowObjects) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureSheetWithHeaders(ss, sheetName, headers);
  const lastRow = sheet.getLastRow();
  const clearCols = Math.max(sheet.getLastColumn(), headers.length);
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, clearCols).clearContent();
  }
  if (!rowObjects || rowObjects.length === 0) return;
  const matrix = rowObjects.map(obj =>
    headers.map(h => (obj[h] !== undefined && obj[h] !== null ? obj[h] : ''))
  );
  const targetRange = sheet.getRange(2, 1, matrix.length, headers.length);
  // Format cells as plain text first so ZIP codes (07001), tracking numbers, and YYYY-MM-DD dates stay exact
  targetRange.setNumberFormat('@');
  targetRange.setValues(matrix);
}

function readTableRows(sheetName, jsonKeys) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const tz = ss.getSpreadsheetTimeZone();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const boolKeys = { fulfillmentSplitMode: true, poBacklog: true, hasBacklog: true, claimStatusManual: true };
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (row.every(cell => cell === '' || cell === null)) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      let val = row[idx];
      if (val instanceof Date) {
        val = h === 'createdAt' || h === 'updatedAt'
          ? val.toISOString()
          : Utilities.formatDate(val, tz, 'yyyy-MM-dd');
      } else if (boolKeys[h] && typeof val === 'string') {
        val = val.toLowerCase() === 'true';
      }
      obj[h] = val;
    });
    if (jsonKeys && jsonKeys.length) {
      jsonKeys.forEach(jk => {
        if (jk === 'lineItemsJson' && obj[jk]) {
          try { obj.lineItems = JSON.parse(obj[jk]); } catch (e) { obj.lineItems = []; }
          delete obj[jk];
        }
        if (jk === 'trackingPackagesJson' && obj[jk]) {
          try { obj.trackingPackages = JSON.parse(obj[jk]); } catch (e) { obj.trackingPackages = []; }
          delete obj[jk];
        }
        if (jk === 'customFieldValuesJson' && obj[jk]) {
          try { obj.customFieldValues = JSON.parse(obj[jk]); } catch (e) { obj.customFieldValues = {}; }
          delete obj[jk];
        }
      });
    }
    rows.push(obj);
  }
  return rows;
}

function writeKeyValueConfig(sheetName, key, value) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureSheetWithHeaders(ss, sheetName, ['configKey', 'jsonValue', 'updatedAt']);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, 3).clearContent();
  }
  sheet.getRange(2, 1, 1, 3).setValues([[key, JSON.stringify(value), new Date().toISOString()]]);
}

function readKeyValueConfig(sheetName, key) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === key && data[i][1]) {
      try {
        return JSON.parse(data[i][1]);
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Live UPS & FedEx Track v1 calls for Google Apps Script cloud execution.
 * Set Script Properties: UPS_CLIENT_ID, UPS_CLIENT_SECRET, FEDEX_CLIENT_ID, FEDEX_CLIENT_SECRET
 */
function trackPackagesViaCarrierApis(packages) {
  const props = PropertiesService.getScriptProperties();
  const upsId = props.getProperty('UPS_CLIENT_ID') || '';
  const upsSecret = props.getProperty('UPS_CLIENT_SECRET') || '';
  const fedexId = props.getProperty('FEDEX_CLIENT_ID') || '';
  const fedexSecret = props.getProperty('FEDEX_CLIENT_SECRET') || '';

  const results = [];
  let upsToken = '';
  let fedexToken = '';

  packages.forEach(function(pkg) {
    const tn = String(pkg.trackingId || '').trim();
    const c = String(pkg.carrier || '').toLowerCase();
    if (!tn) return;

    if (c.indexOf('ups') !== -1 || tn.toUpperCase().indexOf('1Z') === 0) {
      if (!upsId || !upsSecret) {
        results.push({ trackingId: tn, error: 'UPS_CLIENT_ID / UPS_CLIENT_SECRET not set in Script Properties' });
        return;
      }
      if (!upsToken) {
        const authRes = UrlFetchApp.fetch('https://onlinetools.ups.com/security/v1/oauth/token', {
          method: 'post',
          headers: { Authorization: 'Basic ' + Utilities.base64Encode(upsId + ':' + upsSecret) },
          payload: { grant_type: 'client_credentials' },
          muteHttpExceptions: true
        });
        const authJson = JSON.parse(authRes.getContentText() || '{}');
        upsToken = authJson.access_token || '';
      }
      const res = UrlFetchApp.fetch('https://onlinetools.ups.com/api/track/v1/details/' + encodeURIComponent(tn) + '?locale=en_US', {
        method: 'get',
        headers: { Authorization: 'Bearer ' + upsToken, transId: 'mir_' + Date.now(), transactionSrc: 'mir-gs' },
        muteHttpExceptions: true
      });
      const data = JSON.parse(res.getContentText() || '{}');
      const p = data.trackResponse && data.trackResponse.shipment && data.trackResponse.shipment[0] && data.trackResponse.shipment[0].package && data.trackResponse.shipment[0].package[0];
      if (!p) {
        results.push({ trackingId: tn, error: 'Not found on UPS' });
        return;
      }
      const cur = p.currentStatus || {};
      const statusText = cur.simplifiedTextDescription || cur.description || 'In Transit';
      const isDel = cur.code === 'D' || String(statusText).toLowerCase() === 'delivered';
      const dates = p.deliveryDate || [];
      const delObj = dates.filter(function(d) { return d.type === 'DEL'; })[0];
      const estObj = dates.filter(function(d) { return d.type === 'RDD' || d.type === 'EST' || d.type === 'SDD'; })[0];
      const fmt = function(s) { return s && s.length === 8 ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) : ''; };
      results.push({
        trackingId: tn,
        status: statusText,
        expectedDod: estObj ? fmt(estObj.date) : '',
        deliveryDate: isDel && delObj ? fmt(delObj.date) : '',
        lastApiSyncAt: new Date().toISOString()
      });
    } else if (c.indexOf('fedex') !== -1) {
      if (!fedexId || !fedexSecret) {
        results.push({ trackingId: tn, error: 'FEDEX_CLIENT_ID / FEDEX_CLIENT_SECRET not set in Script Properties' });
        return;
      }
      if (!fedexToken) {
        const fAuth = UrlFetchApp.fetch('https://apis.fedex.com/oauth/token', {
          method: 'post',
          payload: { grant_type: 'client_credentials', client_id: fedexId, client_secret: fedexSecret },
          muteHttpExceptions: true
        });
        fedexToken = (JSON.parse(fAuth.getContentText() || '{}')).access_token || '';
      }
      const fRes = UrlFetchApp.fetch('https://apis.fedex.com/track/v1/trackingnumbers', {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + fedexToken, 'X-locale': 'en_US' },
        payload: JSON.stringify({ includeDetailedScans: true, trackingInfo: [{ trackingNumberInfo: { trackingNumber: tn } }] }),
        muteHttpExceptions: true
      });
      const fData = JSON.parse(fRes.getContentText() || '{}');
      const tr = fData.output && fData.output.completeTrackResults && fData.output.completeTrackResults[0] && fData.output.completeTrackResults[0].trackResults && fData.output.completeTrackResults[0].trackResults[0];
      if (!tr || tr.error) {
        results.push({ trackingId: tn, error: (tr && tr.error && tr.error.message) || 'Not found on FedEx' });
        return;
      }
      const lsd = tr.latestStatusDetail || {};
      const st = lsd.statusByLocale || lsd.description || 'In transit';
      const isDel = lsd.code === 'DL' || lsd.derivedCode === 'DL';
      const dList = tr.dateAndTimes || [];
      const act = dList.filter(function(d) { return d.type === 'ACTUAL_DELIVERY'; })[0];
      const est = dList.filter(function(d) { return d.type === 'ESTIMATED_DELIVERY'; })[0];
      const winEst = (tr.estimatedDeliveryTimeWindow && tr.estimatedDeliveryTimeWindow.window && tr.estimatedDeliveryTimeWindow.window.ends) || (est && est.dateTime) || '';
      results.push({
        trackingId: tn,
        status: st,
        expectedDod: winEst ? String(winEst).slice(0, 10) : '',
        deliveryDate: isDel && act && act.dateTime ? String(act.dateTime).slice(0, 10) : '',
        lastApiSyncAt: new Date().toISOString()
      });
    } else {
      results.push({ trackingId: tn, error: 'Unsupported carrier for API' });
    }
  });
  return results;
}
