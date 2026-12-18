import { formatMonthMmmYy } from './skuComparison';
import { normalizePoLookupKey } from './fulfillmentCalc.js';

export const RETURNED_OPTIONS = ['Yes', 'Cancelled'];
export const FULL_OR_PARTIAL_OPTIONS = ['Full', 'Partial'];
export const RETURN_SOURCE_OPTIONS = ['Portal RTV File', 'Email Notification', 'Manual Entry'];

export const PHYSICAL_STATUS_OPTIONS = [
  'Awaiting Receipt',
  'Received - Pending QC',
  'Inspected - All Good',
  'Inspected - Bad Qty Found',
  'Inspected - Short / Missing',
  'Not Received (Carrier Loss)',
  'N/A (Cancelled)'
];

export const CLAIM_STATUS_OPTIONS = [
  'Not Applicable',
  'Awaiting WH QC',
  'No Claim (All Good)',
  'Ready for Claim',
  'Claim Submitted',
  'Disputed',
  'Recovered / Closed'
];

export function normalizeReturnedStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'Yes';
  if (s.includes('cancel')) return 'Cancelled';
  if (s === 'no' || s === 'n') return 'Cancelled';
  return 'Yes';
}

export function normalizeFullOrPartial(raw, returnQty = 0, poQty = 0) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'f' || s === 'full' || s === 'full return') return 'Full';
  if (s === 'p' || s === 'partial' || s === 'partial return') return 'Partial';
  const r = Number(returnQty) || 0;
  const p = Number(poQty) || 0;
  if (p > 0) {
    return r >= p ? 'Full' : 'Partial';
  }
  return r > 0 ? 'Full' : 'Partial';
}

export function resolveReferencePoQty(order, internalSku = '') {
  if (!order) return 0;
  const skuKey = String(internalSku || '').trim().toLowerCase();
  const lines = Array.isArray(order.lineItems) ? order.lineItems : [];
  if (skuKey && lines.length > 0) {
    const matchingLines = lines.filter(
      li => String(li.internalSku || '').trim().toLowerCase() === skuKey
    );
    if (matchingLines.length > 0) {
      return matchingLines.reduce((sum, li) => sum + (Number(li.orderQty) || 0), 0);
    }
  }
  return Number(order.orderQty) || 0;
}

/**
 * Derive physical inspection status from Good / Bad / Return Qtys when inspected.
 */
export function derivePhysicalStatusFromQuantities({
  returned = 'Yes',
  physicalStatus = '',
  returnQty = 0,
  goodQty = 0,
  badQty = 0
}) {
  if (returned === 'Cancelled') {
    if (physicalStatus && physicalStatus !== 'Awaiting Receipt') return physicalStatus;
    return 'N/A (Cancelled)';
  }
  const r = Number(returnQty) || 0;
  const g = Number(goodQty) || 0;
  const b = Number(badQty) || 0;
  const totalPhys = g + b;

  if (physicalStatus === 'Not Received (Carrier Loss)') return physicalStatus;
  if (!physicalStatus || physicalStatus === 'Awaiting Receipt' || physicalStatus === 'N/A (Cancelled)') {
    if (totalPhys === 0) return 'Awaiting Receipt';
  }
  if (physicalStatus === 'Received - Pending QC' && totalPhys === 0) {
    return 'Received - Pending QC';
  }
  if (totalPhys > 0) {
    if (b > 0) return 'Inspected - Bad Qty Found';
    if (r > 0 && totalPhys < r) return 'Inspected - Short / Missing';
    return 'Inspected - All Good';
  }
  return physicalStatus || 'Awaiting Receipt';
}

/**
 * Industry best-practice Claim Eligibility evaluation:
 * - Cancelled before dispatch -> Not Applicable (unless billed/damaged)
 * - Returned = Yes, Awaiting WH Verification -> Hold until Warehouse verifies physical receipt & Good/Bad qty
 * - Verified Bad Qty > 0, Short/Missing Qty > 0, Over-Return > PO Qty, or Regular Merchandise -> Claim Eligible!
 * - All physically received Good & Matched -> No Claim Needed (close cleanly)
 */
export function assessClaimEligibility(record) {
  const returned = record.returned || 'Yes';
  const entryType = record.entryType || 'Matched PO';
  const physStatus = record.physicalStatus || (returned === 'Cancelled' ? 'N/A (Cancelled)' : 'Awaiting Receipt');
  const r = Number(record.returnQty) || 0;
  const g = Number(record.goodQty) || 0;
  const b = Number(record.badQty) || 0;
  const totalPhysicalQty = g + b;

  const isInspectedOrVerified =
    physStatus.startsWith('Inspected') || physStatus === 'Not Received (Carrier Loss)';

  const shortQty = isInspectedOrVerified ? Math.max(0, r - totalPhysicalQty) : 0;
  const overReceivedQty = isInspectedOrVerified ? Math.max(0, totalPhysicalQty - r) : 0;

  if (returned === 'Cancelled' && !isInspectedOrVerified) {
    return {
      totalPhysicalQty,
      shortQty: 0,
      overReceivedQty: 0,
      claimEligible: false,
      claimEligibilityLabel: 'Not Applicable',
      recommendedClaimStatus: 'Not Applicable',
      claimReason: 'Cancelled before dispatch — no physical return or claim required'
    };
  }

  const reasons = [];
  if (b > 0) reasons.push(`Bad/Damaged Qty: ${b}`);
  if (shortQty > 0) reasons.push(`Short / Not Received: ${shortQty}`);
  if (record.isOverReturn) reasons.push(`Over-Return (+${record.excessQty || 0} vs PO)`);
  if (entryType === 'Regular Merchandise') reasons.push('Regular Merchandise (Unmatched PO)');

  if (!isInspectedOrVerified && b === 0) {
    if (entryType === 'Regular Merchandise' || record.isOverReturn) {
      return {
        totalPhysicalQty,
        shortQty: 0,
        overReceivedQty: 0,
        claimEligible: true,
        claimEligibilityLabel: 'Verify & Claim',
        recommendedClaimStatus: 'Ready for Claim',
        claimReason: `${reasons.join(' • ')} — pending WH physical confirmation`
      };
    }
    return {
      totalPhysicalQty,
      shortQty: 0,
      overReceivedQty: 0,
      claimEligible: false,
      claimEligibilityLabel: 'Pending WH QC',
      recommendedClaimStatus: 'Awaiting WH QC',
      claimReason: 'Waiting for warehouse physical verification (Good/Bad inspection)'
    };
  }

  if (reasons.length > 0) {
    return {
      totalPhysicalQty,
      shortQty,
      overReceivedQty,
      claimEligible: true,
      claimEligibilityLabel: 'Claim Eligible',
      recommendedClaimStatus: 'Ready for Claim',
      claimReason: reasons.join(' • ')
    };
  }

  return {
    totalPhysicalQty,
    shortQty: 0,
    overReceivedQty,
    claimEligible: false,
    claimEligibilityLabel: 'No Claim Needed',
    recommendedClaimStatus: 'No Claim (All Good)',
    claimReason: `All ${g} unit(s) received Good & restocked — no claim required`
  };
}

/**
 * Match a return row to orders[], resolve PO qty, Physical status defaults, and Claim Status defaults.
 */
export function normalizeAndMatchReturnEntry(entry, orders = []) {
  const poKey = String(entry.poNumber || '').trim().toLowerCase();
  const soKey = String(entry.soNumber || '').trim().toLowerCase();
  const targetPortal = entry.portalName && entry.portalName !== 'ALL' ? entry.portalName : '';

  const findOrder = (scopedOnly) => {
    if (entry.matchedOrderId) {
      const direct = orders.find(o => o.id === entry.matchedOrderId);
      if (direct) return direct;
    }
    if (poKey) {
      const byPo = orders.find(o => {
        if (scopedOnly && targetPortal && o.portalName !== targetPortal) return false;
        return String(o.poNumber || '').trim().toLowerCase() === poKey;
      });
      if (byPo) return byPo;

      const basePo = normalizePoLookupKey(poKey);
      if (basePo) {
        const byBasePo = orders.find(o => {
          if (scopedOnly && targetPortal && o.portalName !== targetPortal) return false;
          return normalizePoLookupKey(o.poNumber) === basePo;
        });
        if (byBasePo) return byBasePo;
      }
    }
    if (soKey) {
      const bySo = orders.find(o => {
        if (scopedOnly && targetPortal && o.portalName !== targetPortal) return false;
        return String(o.soNumber || '').trim().toLowerCase() === soKey;
      });
      if (bySo) return bySo;
    }
    return null;
  };

  const matchedOrder = findOrder(true) || findOrder(false);
  const entryType = matchedOrder ? 'Matched PO' : 'Regular Merchandise';
  const poQty = matchedOrder ? resolveReferencePoQty(matchedOrder, entry.internalSku) : 0;
  const returnQty = Number(entry.returnQty) || 0;
  const extendedReturnCost =
    entry.extendedReturnCost === '' || entry.extendedReturnCost === null || entry.extendedReturnCost === undefined
      ? 0
      : Number(entry.extendedReturnCost) || 0;

  const returned = normalizeReturnedStatus(entry.returned);
  const fullOrPartial = normalizeFullOrPartial(entry.fullOrPartial, returnQty, poQty);

  const fallbackDate = entry.rtvDate || matchedOrder?.poDate || new Date().toISOString().slice(0, 10);
  const orderMonth = entry.orderMonth || matchedOrder?.orderMonth || formatMonthMmmYy(fallbackDate);

  const goodQty = entry.goodQty === '' || entry.goodQty === undefined ? 0 : Number(entry.goodQty) || 0;
  const badQty = entry.badQty === '' || entry.badQty === undefined ? 0 : Number(entry.badQty) || 0;
  const physicalStatus = derivePhysicalStatusFromQuantities({
    returned,
    physicalStatus: entry.physicalStatus,
    returnQty,
    goodQty,
    badQty
  });

  // Legacy 'Not Required' compatibility mapping
  let claimStatus = entry.claimStatus || '';
  if (claimStatus === 'Not Required') {
    claimStatus = returned === 'Cancelled' ? 'Not Applicable' : '';
  }

  const baseObj = {
    ...entry,
    entryType,
    matchedOrderId: matchedOrder ? matchedOrder.id : '',
    poNumber: entry.poNumber ? String(entry.poNumber).trim() : (matchedOrder?.poNumber || ''),
    soNumber: matchedOrder?.soNumber || entry.soNumber || '',
    portalName: entry.portalName || matchedOrder?.portalName || '',
    sourceChannel: entry.sourceChannel || (entry.rtvNumber ? 'Portal RTV File' : 'Email Notification'),
    returned,
    rtvDate: entry.rtvDate || '',
    rtvNumber: entry.rtvNumber ? String(entry.rtvNumber).trim() : '',
    internalSku: entry.internalSku ? String(entry.internalSku).trim() : (matchedOrder?.internalSku || ''),
    poQty,
    returnQty,
    fullOrPartial,
    extendedReturnCost,
    comments: entry.comments || '',
    physicalStatus,
    physicalReceivedDate: entry.physicalReceivedDate || '',
    receivedWh: entry.receivedWh || matchedOrder?.assignedToWh || '',
    physicalTrackingId: entry.physicalTrackingId || '',
    goodQty,
    badQty,
    qcInspectedBy: entry.qcInspectedBy || '',
    qcNotes: entry.qcNotes || '',
    claimStatusManual: Boolean(entry.claimStatusManual),
    claimStatus,
    claimRef: entry.claimRef || '',
    orderMonth
  };

  if (!baseObj.claimStatus) {
    const assessment = assessClaimEligibility(baseObj);
    baseObj.claimStatus = assessment.recommendedClaimStatus;
  }

  return baseObj;
}

/**
 * Enriches returns with cumulative Over-Return detection + Physical QC variance & Claim Eligibility assessment.
 */
export function enrichReturnRecords(returnsList = [], orders = []) {
  const orderMap = new Map(orders.map(o => [o.id, o]));
  const normalized = returnsList.map(r => normalizeAndMatchReturnEntry(r, orders));

  const poTotals = new Map();
  normalized.forEach(r => {
    if (!r.matchedOrderId) return;
    const prev = poTotals.get(r.matchedOrderId) || 0;
    poTotals.set(r.matchedOrderId, prev + (Number(r.returnQty) || 0));
  });

  return normalized.map(r => {
    const order = r.matchedOrderId ? orderMap.get(r.matchedOrderId) : null;
    const totalPoOrderQty = order ? Number(order.orderQty) || 0 : 0;
    const cumulativePoReturnQty = r.matchedOrderId ? (poTotals.get(r.matchedOrderId) || 0) : 0;

    const lineOver = r.poQty > 0 && r.returnQty > r.poQty;
    const poOver = totalPoOrderQty > 0 && cumulativePoReturnQty > totalPoOrderQty;
    const isOverReturn = Boolean(r.matchedOrderId && (lineOver || poOver));

    const excessQty = lineOver
      ? r.returnQty - r.poQty
      : poOver
      ? cumulativePoReturnQty - totalPoOrderQty
      : 0;

    const withOver = {
      ...r,
      totalPoOrderQty,
      cumulativePoReturnQty,
      isOverReturn,
      excessQty
    };

    const assessment = assessClaimEligibility(withOver);
    return {
      ...withOver,
      ...assessment
    };
  });
}
