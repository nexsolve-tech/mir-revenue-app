/**
 * Order Fulfillment Calculations & SO# Parser (Module 2)
 * Implements exact user-specified business rules only.
 */

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Parse YYYY-MM-DD cleanly in UTC so timezone offsets never shift dates.
 */
export function parseIsoDateUTC(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]) - 1;
    const d = Number(match[3]);
    return new Date(Date.UTC(y, m, d));
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

export function formatDateIsoUTC(dt) {
  if (!dt || Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

function formatValidatedYmd(year, month1Based, day) {
  const y = Number(year);
  const m = Number(month1Based);
  const d = Number(day);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return '';
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return '';
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Timezone-safe normalizer for Excel serial dates, Date objects, YYYY-MM-DD, and MM/DD/YYYY strings.
 * Avoids local-midnight -> UTC toISOString() day-shift bugs and rejects placeholder text ("—", "N/A", etc.).
 */
export function normalizeExcelDate(rawVal) {
  if (rawVal === '' || rawVal === null || rawVal === undefined) return '';
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    if (rawVal < 20000 || rawVal > 80000) return '';
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const dt = new Date(excelEpoch.getTime() + rawVal * 86400000);
    return Number.isNaN(dt.getTime())
      ? ''
      : formatValidatedYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  if (rawVal instanceof Date && !Number.isNaN(rawVal.getTime())) {
    return formatValidatedYmd(rawVal.getFullYear(), rawVal.getMonth() + 1, rawVal.getDate());
  }
  const str = String(rawVal).trim();
  if (!str) return '';
  const low = str.toLowerCase();
  if (low === '-' || low === '—' || low === 'n/a' || low === 'na' || low === 'none' || low === 'null' || low === 'pending' || low === 'open' || /^\d+$/.test(str)) {
    return '';
  }

  // Already YYYY-MM-DD (or YYYY/MM/DD)
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(str);
  if (isoMatch) {
    return formatValidatedYmd(isoMatch[1], isoMatch[2], isoMatch[3]);
  }

  // US MM/DD/YYYY or MM-DD-YYYY (or 2-digit year)
  const usMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s.*)?$/.exec(str);
  if (usMatch) {
    let yNum = Number(usMatch[3]);
    if (yNum < 100) yNum += 2000;
    return formatValidatedYmd(yNum, usMatch[1], usMatch[2]);
  }

  // Named month formats (e.g. "Dec 4, 2026") parsed locally, formatted without UTC shift
  if (/[a-z]/i.test(str)) {
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      return formatValidatedYmd(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
    }
  }
  return '';
}

export function normalizeStrictIsoDate(rawVal) {
  return normalizeExcelDate(rawVal);
}

/**
 * 1. Order Day = Weekday name of PO Date (Mon, Tue, ...)
 */
export function getWeekdayShort(dateStr) {
  const dt = parseIsoDateUTC(dateStr);
  if (!dt) return '';
  return WEEKDAYS_SHORT[dt.getUTCDay()];
}

/**
 * 2. Due Date = PO Date + 2 working days (skipping Sat & Sun)
 */
export function computeDueDate(poDateStr) {
  const dt = parseIsoDateUTC(poDateStr);
  if (!dt) return '';
  let added = 0;
  const cursor = new Date(dt.getTime());
  while (added < 2) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      added++;
    }
  }
  return formatDateIsoUTC(cursor);
}

/**
 * 3. Order Due Day = Weekday name of Due Date (Mon..Fri)
 */
export function computeOrderDueDay(poDateStr) {
  const dueDate = computeDueDate(poDateStr);
  return getWeekdayShort(dueDate);
}

/**
 * 4. Parse SO# for Assigned to (WH) and SO Tag (Sample / Pallet / Actual)
 * Examples:
 * - "202686195 S"      -> { warehouse: 'CA', soTag: 'Sample' }
 * - "202686195"        -> { warehouse: 'CA', soTag: 'Actual' }
 * - "202686195-P"      -> { warehouse: 'CA', soTag: 'Pallet' }
 * - "202686159-S-NJ"   -> { warehouse: 'NJ', soTag: 'Sample' }
 * - "202686159 NJ"     -> { warehouse: 'NJ', soTag: 'Actual' }
 * - "202686210-P-NJ"   -> { warehouse: 'NJ', soTag: 'Pallet' }
 */
export function parseSoNumberMeta(soNumber) {
  const raw = String(soNumber || '').trim();
  if (!raw) return { warehouse: '', soTag: '' };

  const upper = raw.toUpperCase();

  // Tokenize by spaces or hyphens after stripping leading digits/prefix if attached cleanly
  // Check trailing warehouse code: NJ, TX, FL (separated by space or hyphen, or end token)
  let warehouse = 'CA';
  let remainder = upper;

  const whMatch = /(?:[\s-]+)(NJ|TX|FL)$/.exec(upper);
  if (whMatch) {
    warehouse = whMatch[1];
    remainder = upper.slice(0, whMatch.index).trim();
  }

  // Check Sample (S) or Pallet (-P / P) tag in tokens
  let soTag = 'Actual';
  if (/(?:^|[\s-])S(?:$|[\s-])/.test(remainder) || /(?:^|[\s-])S(?:$|[\s-])/.test(upper)) {
    soTag = 'Sample';
  } else if (/(?:^|[\s-])P(?:$|[\s-])/.test(remainder) || /(?:^|[\s-])P(?:$|[\s-])/.test(upper)) {
    soTag = 'Pallet';
  }

  return { warehouse, soTag };
}

/**
 * 5. Close within Days = Order close date (FB & Chub) - PO Date
 */
export function computeCloseWithinDaysValue(poDate, orderCloseDate) {
  const start = parseIsoDateUTC(poDate);
  const end = parseIsoDateUTC(orderCloseDate);
  if (!start || !end) return '';
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

export function findPortalRule(portalSettings = {}, portalName = '') {
  if (!portalName) return undefined;
  if (portalSettings?.[portalName]) return portalSettings[portalName];
  const target = String(portalName).trim().toLowerCase();
  const entry = Object.entries(portalSettings || {}).find(
    ([k]) => String(k || '').trim().toLowerCase() === target
  );
  return entry ? entry[1] : undefined;
}

export function getPortalProcessingFee(portalSettings = {}, portalName = '') {
  const rule = findPortalRule(portalSettings, portalName);
  if (rule && rule.platformProcessingFee !== undefined && rule.platformProcessingFee !== '') {
    const fee = Number(rule.platformProcessingFee);
    return Number.isFinite(fee) ? fee : 0;
  }
  const norm = String(portalName || '').trim().toLowerCase();
  if (norm === 'the home depot (thd)' || norm === 'thd' || norm === 'home depot') {
    return 3.25;
  }
  return 0;
}

/**
 * Calculates Order Value (Qty * Unit Price) & Expected Payment (Order Value - Portal Processing Fee).
 */
export function computeOrderFinancials(order, portalSettings = {}) {
  const processingFee = getPortalProcessingFee(portalSettings, order?.portalName);
  const rawLines = Array.isArray(order?.lineItems) ? order.lineItems : [];

  if (rawLines.length > 0) {
    const updatedLines = rawLines.map(li => {
      const hasQty = li.orderQty !== '' && li.orderQty !== null && li.orderQty !== undefined && !Number.isNaN(Number(li.orderQty));
      const hasPrice = li.unitPrice !== '' && li.unitPrice !== null && li.unitPrice !== undefined && !Number.isNaN(Number(li.unitPrice));
      const computedVal = hasQty && hasPrice
        ? Number((Number(li.orderQty) * Number(li.unitPrice)).toFixed(2))
        : (li.orderValue !== '' && li.orderValue !== null && li.orderValue !== undefined && !Number.isNaN(Number(li.orderValue))
          ? Number(Number(li.orderValue).toFixed(2))
          : '');
      return {
        ...li,
        orderValue: computedVal
      };
    });

    const hasAnyValue = updatedLines.some(l => l.orderValue !== '' && l.orderValue !== null && l.orderValue !== undefined);
    const totalOrderValue = hasAnyValue
      ? Number(updatedLines.reduce((sum, l) => sum + (Number(l.orderValue) || 0), 0).toFixed(2))
      : '';

    const finalLines = updatedLines.map((li, idx) => {
      if (li.orderValue === '' || li.orderValue === null || li.orderValue === undefined) {
        return { ...li, expectedPayment: '' };
      }
      const lineExp = idx === 0
        ? Number((Number(li.orderValue) - processingFee).toFixed(2))
        : Number(Number(li.orderValue).toFixed(2));
      return {
        ...li,
        expectedPayment: lineExp
      };
    });

    const expectedPayment = hasAnyValue
      ? Number((Number(totalOrderValue) - processingFee).toFixed(2))
      : '';

    return {
      lineItems: finalLines,
      orderValue: totalOrderValue,
      expectedPayment,
      platformProcessingFee: processingFee
    };
  }

  const hasQty = order?.orderQty !== '' && order?.orderQty !== null && order?.orderQty !== undefined && !Number.isNaN(Number(order?.orderQty));
  const hasPrice = order?.unitPrice !== '' && order?.unitPrice !== null && order?.unitPrice !== undefined && !Number.isNaN(Number(order?.unitPrice));
  const orderValue = hasQty && hasPrice
    ? Number((Number(order.orderQty) * Number(order.unitPrice)).toFixed(2))
    : (order?.orderValue !== '' && order?.orderValue !== null && order?.orderValue !== undefined && !Number.isNaN(Number(order?.orderValue))
      ? Number(Number(order.orderValue).toFixed(2))
      : '');
  const expectedPayment = orderValue !== ''
    ? Number((Number(orderValue) - processingFee).toFixed(2))
    : '';

  return {
    lineItems: rawLines,
    orderValue,
    expectedPayment,
    platformProcessingFee: processingFee
  };
}

/**
 * 6. Penalty = If Portal has penaltyApplicable === true AND penaltyPercent > 0 AND Order close date > Due Date
 * (and PO Date >= Penalty Effective Date if set),
 * then (penaltyPercent / 100) * Order Value, else 0 (or '' if order is not closed yet).
 */
export function computeOrderPenalty({
  poDate,
  orderCloseDate,
  orderValue,
  portalName,
  portalSettings = {}
}) {
  if (!orderCloseDate) return '';
  const dueDate = computeDueDate(poDate);
  const dueDt = parseIsoDateUTC(dueDate);
  const closeDt = parseIsoDateUTC(orderCloseDate);
  if (!dueDt || !closeDt) return '';

  const portalRule = findPortalRule(portalSettings, portalName);
  const penaltyEnabled = portalRule ? Boolean(portalRule.penaltyApplicable) : false;
  const penaltyPct = portalRule && portalRule.penaltyPercent !== undefined ? Number(portalRule.penaltyPercent) : 0;

  if (!penaltyEnabled || Number.isNaN(penaltyPct) || penaltyPct <= 0) return 0;

  if (portalRule?.penaltyEffectiveDate && poDate) {
    const effDt = parseIsoDateUTC(portalRule.penaltyEffectiveDate);
    const poDt = parseIsoDateUTC(poDate);
    if (effDt && poDt && poDt.getTime() < effDt.getTime()) {
      return 0;
    }
  }

  if (closeDt.getTime() > dueDt.getTime()) {
    const val = Number(orderValue);
    if (Number.isNaN(val) || val <= 0) return 0;
    return Number((val * (penaltyPct / 100)).toFixed(2));
  }
  return 0;
}

/**
 * 7. Days Late = Order close date (FB & Chub) - Due Date (only when close date > due date)
 */
export function computeDaysLate(poDate, orderCloseDate) {
  if (!poDate || !orderCloseDate) return 0;
  const dueDate = computeDueDate(poDate);
  const dueDt = parseIsoDateUTC(dueDate);
  const closeDt = parseIsoDateUTC(orderCloseDate);
  if (!dueDt || !closeDt) return 0;
  const diff = Math.round((closeDt.getTime() - dueDt.getTime()) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 0;
}

/**
 * Splits comma/semicolon/newline-separated tracking IDs & carriers cleanly into normalized trackingPackages.
 */
export function buildTrackingPackagesFromStrings(trackingIdRaw, carrierRaw, existingPackages = []) {
  const ids = String(trackingIdRaw || '')
    .split(/[,;\n]+/)
    .map(s => s.trim())
    .filter(Boolean);

  if (ids.length === 0) return existingPackages || [];

  const carriers = String(carrierRaw || '')
    .split(/[,;\n]+/)
    .map(s => s.trim())
    .filter(Boolean);

  const existingMap = new Map(
    (existingPackages || []).map(p => [String(p.trackingId || '').trim().toLowerCase(), p])
  );

  return ids.map((idStr, idx) => {
    const prev = existingMap.get(idStr.toLowerCase()) || {};
    const assignedCarrier = carriers[idx] || carriers[0] || prev.carrier || '';
    return {
      id: prev.id || `trk-${Date.now()}-${idx}`,
      trackingId: idStr,
      carrier: assignedCarrier,
      expectedDod: prev.expectedDod || '',
      status: prev.status || '',
      deliveryDate: prev.deliveryDate || '',
      comments: prev.comments || '',
      lastApiSyncAt: prev.lastApiSyncAt || '',
      lastLocation: prev.lastLocation || ''
    };
  });
}

/**
 * Strips Fishbowl trailing warehouse codes (FL, NJ, TX, CA) from PO or SO lookup keys.
 * e.g. "56572752 FL" -> "56572752", "34904958-NJ" -> "34904958".
 */
export function normalizePoLookupKey(rawCode = '') {
  const clean = String(rawCode || '').trim().toLowerCase();
  if (!clean) return '';
  return clean.replace(/(?:[\s-]+)(fl|nj|tx|ca)$/i, '').trim();
}

/**
 * Merges incoming tracking packages with existing packages on a PO,
 * keeping unique Tracking IDs from multiple warehouse shipments (e.g. FL + NJ)
 * without duplicating identical tracking numbers across multi-SKU lines.
 */
export function mergeTrackingPackages(existingPackages = [], incomingPackages = []) {
  const byId = new Map();

  (existingPackages || []).forEach(pkg => {
    const k = String(pkg?.trackingId || '').trim().toLowerCase();
    if (!k) return;
    byId.set(k, { ...pkg });
  });

  (incomingPackages || []).forEach(pkg => {
    const idStr = String(pkg?.trackingId || '').trim();
    const k = idStr.toLowerCase();
    if (!k) return;
    const prev = byId.get(k);
    if (prev) {
      byId.set(k, {
        ...prev,
        carrier: pkg.carrier || prev.carrier || '',
        expectedDod: pkg.expectedDod || prev.expectedDod || '',
        status: pkg.status || prev.status || '',
        deliveryDate: pkg.deliveryDate || prev.deliveryDate || '',
        comments: pkg.comments || prev.comments || ''
      });
    } else {
      byId.set(k, {
        ...pkg,
        id: pkg.id || `trk-${Date.now()}-${byId.size}-${Math.random().toString(36).slice(2, 6)}`,
        trackingId: idStr
      });
    }
  });

  return Array.from(byId.values());
}

function isDeliveredStatusText(status) {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return false;
  if (s.includes('partial')) return false;
  return s === 'delivered' || s.startsWith('delivered');
}

/**
 * Evaluates a single tracking package delay status (Expected DOD < Today and not Delivered).
 */
export function isPackageDelayed(pkg, todayIso) {
  if (!pkg || !pkg.expectedDod) return false;
  if (isDeliveredStatusText(pkg.status)) return false;
  const today = todayIso || new Date().toISOString().slice(0, 10);
  return pkg.expectedDod < today;
}

export function computeDaysOverdue(expectedDod, status, todayIso) {
  if (!expectedDod || isDeliveredStatusText(status)) return 0;
  const today = todayIso || new Date().toISOString().slice(0, 10);
  const expDt = parseIsoDateUTC(expectedDod);
  const todDt = parseIsoDateUTC(today);
  if (!expDt || !todDt) return 0;
  const diff = Math.round((todDt.getTime() - expDt.getTime()) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 0;
}

/**
 * Computes PO-level tracking rollup from trackingPackages (supports multiple tracking IDs per PO).
 */
export function deriveTrackingSummary(order, todayIso) {
  const today = todayIso || new Date().toISOString().slice(0, 10);
  let packages = Array.isArray(order.trackingPackages) ? [...order.trackingPackages] : [];

  if (packages.length === 0 && order.forwardTrackingId) {
    packages = buildTrackingPackagesFromStrings(order.forwardTrackingId, order.carrier, []);
  }

  if (packages.length === 0) {
    return {
      trackingPackages: [],
      trackingCount: 0,
      forwardTrackingId: '',
      carrier: order.carrier || '',
      expectedDod: order.expectedDod || '',
      deliveredOrInTransit: order.deliveredOrInTransit || 'Pending Tracking',
      deliveryDate: order.deliveryDate || '',
      isTrackingDelayed: false,
      delayedCount: 0,
      maxDaysOverdue: 0
    };
  }

  const enrichedPackages = packages.map(pkg => {
    const delayed = isPackageDelayed(pkg, today);
    const daysOverdue = computeDaysOverdue(pkg.expectedDod, pkg.status, today);
    return { ...pkg, isDelayed: delayed, daysOverdue };
  });

  const deliveredCount = enrichedPackages.filter(p => isDeliveredStatusText(p.status)).length;
  const hasException = enrichedPackages.some(p => {
    const s = String(p.status || '').toLowerCase();
    return s.includes('exception') || s.includes('delay') || s.includes('hold');
  });

  let rollupStatus = enrichedPackages[0]?.status || 'In Transit';
  if (enrichedPackages.length === 1) {
    // Preserve exact front-page status text returned by carrier API / manual entry
    rollupStatus = enrichedPackages[0].status || 'In Transit';
  } else if (deliveredCount === enrichedPackages.length) {
    rollupStatus = 'Delivered';
  } else if (deliveredCount > 0) {
    rollupStatus = `Partial (${deliveredCount}/${enrichedPackages.length} Delivered)`;
  } else if (hasException) {
    const excPkg = enrichedPackages.find(p => {
      const s = String(p.status || '').toLowerCase();
      return s.includes('exception') || s.includes('delay') || s.includes('hold');
    });
    rollupStatus = excPkg?.status || 'Exception / Hold';
  } else {
    const uniqueStatuses = Array.from(new Set(enrichedPackages.map(p => p.status).filter(Boolean)));
    rollupStatus = uniqueStatuses.length === 1 ? uniqueStatuses[0] : (uniqueStatuses[0] || 'In Transit');
  }

  const uniqueCarriers = Array.from(new Set(enrichedPackages.map(p => p.carrier).filter(Boolean)));
  const expectedDods = enrichedPackages.map(p => p.expectedDod).filter(Boolean).sort();
  const deliveryDates = enrichedPackages.map(p => p.deliveryDate).filter(Boolean).sort();
  const delayedPackages = enrichedPackages.filter(p => p.isDelayed);
  const maxDaysOverdue = delayedPackages.reduce((mx, p) => Math.max(mx, p.daysOverdue || 0), 0);

  return {
    trackingPackages: enrichedPackages,
    trackingCount: enrichedPackages.length,
    forwardTrackingId: enrichedPackages.map(p => p.trackingId).join(', '),
    carrier: uniqueCarriers.join(', '),
    expectedDod: expectedDods.length > 0 ? expectedDods[expectedDods.length - 1] : '',
    deliveredOrInTransit: rollupStatus,
    deliveryDate:
      deliveredCount === enrichedPackages.length && deliveryDates.length > 0
        ? deliveryDates[deliveryDates.length - 1]
        : deliveryDates.length > 0
        ? deliveryDates[deliveryDates.length - 1]
        : '',
    isTrackingDelayed: delayedPackages.length > 0,
    delayedCount: delayedPackages.length,
    maxDaysOverdue
  };
}

/**
 * Derives summarized PO-level fulfillment, penalty & tracking fields.
 */
export function deriveOrderFulfillmentFields(order, portalSettings = {}) {
  const orderDay = getWeekdayShort(order.poDate);
  const dueDate = computeDueDate(order.poDate);
  const orderDueDay = getWeekdayShort(dueDate);

  const lines = Array.isArray(order.lineItems) ? order.lineItems : [];
  const cleanLines = lines.map(li => ({
    ...li,
    orderCloseDate: normalizeStrictIsoDate(li?.orderCloseDate)
  }));
  const isSplit = Boolean(order.fulfillmentSplitMode) && cleanLines.length > 1;

  let effectiveSoNumber = String(order.soNumber || '').trim();
  let effectiveWh = String(order.assignedToWh || '').trim();
  let effectiveSoTag = String(order.soOrderTag || '').trim();
  let effectiveProcessedBy = String(order.processedBy || '').trim();
  let effectiveCloseDate = normalizeStrictIsoDate(order.orderCloseDate);

  if (isSplit) {
    const whSet = Array.from(new Set(cleanLines.map(l => l.assignedToWh).filter(Boolean)));
    const procSet = Array.from(new Set(cleanLines.map(l => l.processedBy).filter(Boolean)));
    const closeDates = cleanLines.map(l => l.orderCloseDate).filter(Boolean).sort();
    const allLinesClosed = cleanLines.every(l => Boolean(l.orderCloseDate));

    if (whSet.length === 1) effectiveWh = whSet[0];
    else if (whSet.length > 1) effectiveWh = `Split (${whSet.join(', ')})`;

    if (procSet.length === 1) effectiveProcessedBy = procSet[0];
    else if (procSet.length > 1) effectiveProcessedBy = `Split (${procSet.length} users)`;

    if (allLinesClosed && closeDates.length > 0) {
      effectiveCloseDate = closeDates[closeDates.length - 1];
    } else if (closeDates.length > 0 && !effectiveCloseDate) {
      effectiveCloseDate = '';
    }
  } else if (effectiveSoNumber && !effectiveWh) {
    const parsed = parseSoNumberMeta(effectiveSoNumber);
    effectiveWh = parsed.warehouse;
    effectiveSoTag = parsed.soTag;
  }

  // Determine close date for penalty check: if split & some item already closed late, use latest close date
  let penaltyCheckCloseDate = effectiveCloseDate;
  if (isSplit && !penaltyCheckCloseDate) {
    const anyLateDates = cleanLines.map(l => l.orderCloseDate).filter(Boolean).sort();
    if (anyLateDates.length > 0) {
      const latestClosedSoFar = anyLateDates[anyLateDates.length - 1];
      const dDue = parseIsoDateUTC(dueDate);
      const dClose = parseIsoDateUTC(latestClosedSoFar);
      if (dDue && dClose && dClose.getTime() > dDue.getTime()) {
        penaltyCheckCloseDate = latestClosedSoFar;
      }
    }
  }

  const financials = computeOrderFinancials({ ...order, lineItems: cleanLines }, portalSettings);
  const effectiveOrderValue = financials.orderValue;

  const closeWithinDays = computeCloseWithinDaysValue(order.poDate, effectiveCloseDate);
  const daysLate = computeDaysLate(order.poDate, penaltyCheckCloseDate || effectiveCloseDate);
  const portalRule = findPortalRule(portalSettings, order.portalName) || {};
  const penaltyPenaltyActiveForPo =
    Boolean(portalRule.penaltyApplicable) &&
    (!portalRule.penaltyEffectiveDate ||
      !order.poDate ||
      order.poDate >= portalRule.penaltyEffectiveDate);
  const portalPenaltyPercent = penaltyPenaltyActiveForPo ? Number(portalRule.penaltyPercent ?? 0) : 0;

  const penalty = computeOrderPenalty({
    poDate: order.poDate,
    orderCloseDate: penaltyCheckCloseDate,
    orderValue: effectiveOrderValue,
    portalName: order.portalName,
    portalSettings
  });

  const hasPlatformPenalty =
    order.platformPenaltyAmount !== '' &&
    order.platformPenaltyAmount !== null &&
    order.platformPenaltyAmount !== undefined;

  const calcPenaltyNum = penalty === '' ? 0 : Number(penalty) || 0;
  const platformPenaltyNum = hasPlatformPenalty ? Number(order.platformPenaltyAmount) || 0 : '';
  const penaltyVariance = hasPlatformPenalty
    ? Number((platformPenaltyNum - calcPenaltyNum).toFixed(2))
    : '';

  const hasBacklog = Boolean(order.poBacklog) || cleanLines.some(l => Boolean(l.backlog));
  const trackingRollup = deriveTrackingSummary(order);

  return {
    ...order,
    lineItems: financials.lineItems,
    orderValue: financials.orderValue,
    expectedPayment: financials.expectedPayment,
    platformProcessingFee: financials.platformProcessingFee,
    orderDay,
    dueDate,
    orderDueDay,
    soNumber: effectiveSoNumber,
    assignedToWh: effectiveWh,
    soOrderTag: effectiveSoTag,
    processedBy: effectiveProcessedBy,
    orderCloseDate: effectiveCloseDate,
    closeWithinDays,
    daysLate,
    portalPenaltyPercent,
    penalty,
    platformPenaltyAmount: platformPenaltyNum,
    penaltyVariance,
    hasBacklog,
    ...trackingRollup
  };
}
