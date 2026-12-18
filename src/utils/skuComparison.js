import { normalizeExcelDate } from './fulfillmentCalc.js';

/**
 * Evaluates a booked order (or single line item) against the SKU Master
 * and flags any variation (missing SKU, unit price variance, portal mismatch, or SKU status risk).
 * Does NOT alter user-entered numbers or invent pricing formulas.
 */

export function normalizeSkuKey(val) {
  return String(val ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const PORTAL_ALIASES = {
  thd: 'the home depot (thd)',
  'home depot': 'the home depot (thd)',
  'the home depot': 'the home depot (thd)',
  'the home depot (thd)': 'the home depot (thd)',
  lowes: "lowe's",
  "lowe's": "lowe's",
  amazon: 'amazon us',
  'amazon us': 'amazon us',
  walmart: 'walmart marketplace',
  'walmart marketplace': 'walmart marketplace',
  wayfair: 'wayfair',
  zoro: 'zoro',
  shopify: 'shopify store',
  'shopify store': 'shopify store',
  hdqc: 'hdqc',
  overstock: 'overstock / beyond',
  beyond: 'overstock / beyond',
  'overstock / beyond': 'overstock / beyond',
  etsy: 'etsy',
  target: 'target plus',
  'target plus': 'target plus',
  ebay: 'ebay us',
  'ebay us': 'ebay us',
  houzz: 'houzz'
};

export function normalizePortalKey(portalName) {
  const clean = String(portalName ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!clean) return '';
  return PORTAL_ALIASES[clean] || clean;
}

export function findMatchingSku(internalSku, portalName, skus = []) {
  const cleanSku = normalizeSkuKey(internalSku);
  if (!cleanSku) return null;

  const cleanPortal = normalizePortalKey(portalName);

  // Match strictly against Apollo SKU (Internal SKU) — never fall back to MIR SKU
  const getApolloKey = (s) => normalizeSkuKey(s.internalSkuCode || s.apolloSkuCode);

  // Prefer exact Apollo SKU + Portal Name match
  const exactPortalMatch = skus.find(
    s => getApolloKey(s) === cleanSku && normalizePortalKey(s.portalName) === cleanPortal
  );
  if (exactPortalMatch) return { sku: exactPortalMatch, portalMatched: true };

  // Fallback to Apollo SKU match across any portal (flags Portal mismatch warning)
  const fallbackMatch = skus.find(s => getApolloKey(s) === cleanSku);
  if (fallbackMatch) return { sku: fallbackMatch, portalMatched: false };

  return null;
}

export function computeDiscountFromPrices(masterCost, orderPrice) {
  const hasCost = masterCost !== '' && masterCost !== null && masterCost !== undefined;
  const hasPrice = orderPrice !== '' && orderPrice !== null && orderPrice !== undefined;
  if (!hasCost || !hasPrice) {
    return { label: '', percentDiff: null, discRatio: null };
  }
  const cost = Number(masterCost);
  const price = Number(orderPrice);
  if (Number.isNaN(cost) || Number.isNaN(price)) {
    return { label: '', percentDiff: null, discRatio: null };
  }

  // Exact Excel formula:
  // Disc = IFERROR((Cost - Price) / Cost, 0)
  // Classify using rounded 2-decimal % (pct) so rounded 5.00% / 10.00% / 15.00% / 20.00%
  // always land in their exact tier and never contradict the displayed percentage.
  const rawDisc = cost !== 0 ? (cost - price) / cost : 0;
  const disc = Number.isFinite(rawDisc) ? Math.round(rawDisc * 1e9) / 1e9 : 0;
  const percentDiff = Number((disc * 100).toFixed(2));

  let label = 'Above 20%';
  if (percentDiff <= 0) label = 'No Discount';
  else if (percentDiff <= 5) label = '5%';
  else if (percentDiff <= 10) label = '10%';
  else if (percentDiff <= 15) label = '15%';
  else if (percentDiff <= 20) label = '20%';

  return { label, percentDiff, discRatio: disc };
}

export function evaluateLineVariation(line, orderPortal, skus = []) {
  const skuCode = String(line?.internalSku || '').trim();
  if (!skuCode) {
    return {
      hasVariation: true,
      severity: 'error',
      matchedSku: null,
      reasons: ['Missing Internal SKU'],
      masterUnitPrice: null,
      orderUnitPrice: line?.unitPrice ?? '',
      priceDiff: null,
      discount: computeDiscountFromPrices('', line?.unitPrice)
    };
  }

  const matchResult = findMatchingSku(skuCode, orderPortal, skus);
  if (!matchResult) {
    return {
      hasVariation: true,
      severity: 'error',
      matchedSku: null,
      reasons: [`SKU "${skuCode}" not found in SKU Master`],
      masterUnitPrice: null,
      orderUnitPrice: line?.unitPrice ?? '',
      priceDiff: null,
      discount: computeDiscountFromPrices('', line?.unitPrice)
    };
  }

  const { sku: master, portalMatched } = matchResult;
  const reasons = [];
  let severity = 'none';

  // Portal mismatch check
  if (!portalMatched && orderPortal && master.portalName) {
    reasons.push(`Portal mismatch (Order: ${orderPortal} vs Master: ${master.portalName})`);
    severity = 'warning';
  }

  // SKU Status check (allow Live / Active / Continue variants case-insensitively)
  const ACTIVE_STATUSES = ['live', 'active', 'continue', 'countinue', 'continuing', 'enabled'];
  const normStatus = String(master.skuStatus || '').trim().toLowerCase();
  if (normStatus && !ACTIVE_STATUSES.includes(normStatus)) {
    reasons.push(`SKU Status is "${master.skuStatus}"`);
    severity = severity === 'error' ? 'error' : 'warning';
  }

  // Unit Price comparison
  const hasOrderPrice = line?.unitPrice !== '' && line?.unitPrice !== null && line?.unitPrice !== undefined;
  const hasMasterPrice = master.unitPrice !== '' && master.unitPrice !== null && master.unitPrice !== undefined;
  let priceDiff = null;

  if (hasOrderPrice && hasMasterPrice) {
    const oPrice = Number(line.unitPrice);
    const mPrice = Number(master.unitPrice);
    if (!Number.isNaN(oPrice) && !Number.isNaN(mPrice) && Math.abs(oPrice - mPrice) > 0.0001) {
      priceDiff = Number((oPrice - mPrice).toFixed(2));
      const sign = priceDiff > 0 ? '+' : '';
      reasons.push(`Unit Price variance (Order: ${oPrice} vs Master: ${mPrice}, diff: ${sign}${priceDiff})`);
      severity = 'error';
    }
  } else if (hasOrderPrice && !hasMasterPrice) {
    reasons.push('Master Unit Price missing in SKU Master');
    severity = severity === 'error' ? 'error' : 'warning';
  }

  const discount = computeDiscountFromPrices(master.unitPrice, line?.unitPrice);

  return {
    hasVariation: reasons.length > 0,
    severity,
    matchedSku: master,
    reasons,
    masterUnitPrice: hasMasterPrice ? Number(master.unitPrice) : null,
    orderUnitPrice: hasOrderPrice ? Number(line.unitPrice) : null,
    priceDiff,
    discount
  };
}

export function evaluateOrderVariations(order, skus = []) {
  const lines = Array.isArray(order?.lineItems) && order.lineItems.length > 0
    ? order.lineItems
    : [{
        internalSku: order?.internalSku || '',
        orderQty: order?.orderQty,
        unitPrice: order?.unitPrice
      }];

  const lineResults = lines.map((line, idx) => ({
    lineIndex: idx,
    internalSku: line.internalSku,
    orderQty: line.orderQty,
    ...evaluateLineVariation(line, order?.portalName, skus)
  }));

  const flaggedLines = lineResults.filter(r => r.hasVariation);
  const hasError = flaggedLines.some(r => r.severity === 'error');

  // Order-level discount summary matching Excel formula:
  // If 1 line, use that line directly; if multi-line, compute weighted Cost vs Order Price across priced lines
  let discount;
  if (lineResults.length === 1) {
    discount = lineResults[0].discount;
  } else {
    const allHavePrices = lineResults.every(
      r => r.masterUnitPrice !== null && r.orderUnitPrice !== null && !Number.isNaN(Number(r.orderUnitPrice))
    );
    if (allHavePrices) {
      let totalCost = 0;
      let totalPrice = 0;
      lineResults.forEach(r => {
        const q = Number(r.orderQty);
        const qtyWeight = Number.isFinite(q) && q > 0 ? q : 1;
        totalCost += Number(r.masterUnitPrice) * qtyWeight;
        totalPrice += Number(r.orderUnitPrice) * qtyWeight;
      });
      discount = computeDiscountFromPrices(totalCost, totalPrice);
    } else {
      const firstValid = lineResults.find(r => r.discount?.label);
      discount = firstValid ? firstValid.discount : { label: '', percentDiff: null, discRatio: null };
    }
  }

  return {
    hasVariation: flaggedLines.length > 0,
    severity: hasError ? 'error' : flaggedLines.length > 0 ? 'warning' : 'none',
    flaggedCount: flaggedLines.length,
    lineResults,
    allReasons: flaggedLines.flatMap(r => r.reasons),
    discount
  };
}

/**
 * Explicit user-defined formula:
 * Close within Days = Order close date (FB & Chub) - PO Date
 * Returns '' if either date is missing.
 */
export function computeCloseWithinDays(poDate, orderCloseDate) {
  if (!poDate || !orderCloseDate) return '';
  const start = new Date(poDate);
  const end = new Date(orderCloseDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays;
}

/**
 * Formats a date string into mmm-yy (e.g. "2026-11-04" -> "Nov-26") safely without timezone shift.
 */
export function formatMonthMmmYy(dateStr) {
  const iso = normalizeExcelDate(dateStr);
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return '';
  const mIdx = Number(match[2]) - 1;
  if (mIdx < 0 || mIdx > 11) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[mIdx]}-${match[1].slice(-2)}`;
}
