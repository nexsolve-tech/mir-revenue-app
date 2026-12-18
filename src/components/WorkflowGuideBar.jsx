import React from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';

export default function WorkflowGuideBar({
  activeTab,
  orders = [],
  skus = [],
  returnsList = [],
  onNavigate
}) {
  const workflowTabs = new Set([
    'sku_master',
    'order_booking',
    'order_fulfillment',
    'penalty_calc',
    'delivery_tracking',
    'order_returns',
    'physical_returns'
  ]);
  if (!workflowTabs.has(activeTab)) return null;

  const totalOrders = orders.length;
  const pendingFulfillment = orders.filter(o => !o.orderCloseDate).length;
  const missingSoCount = orders.filter(o => !String(o.soNumber || '').trim() || !String(o.assignedToWh || '').trim()).length;
  const penaltyPOs = orders.filter(o => (Number(o.penalty) || 0) > 0 || (Number(o.platformPenaltyAmount) || 0) > 0).length;
  const pendingTracking = orders.filter(o => !Number(o.trackingCount)).length;
  const activeTracked = orders.filter(o => {
    const st = String(o.deliveredOrInTransit || '').trim().toLowerCase();
    const isDelivered = st === 'delivered' || (st.startsWith('delivered') && !st.includes('partial'));
    return Number(o.trackingCount) > 0 && !isDelivered;
  }).length;
  const pendingWhQc = returnsList.filter(
    r => r.returned === 'Yes' && (r.physicalStatus === 'Awaiting Receipt' || r.physicalStatus === 'Received - Pending QC')
  ).length;

  const steps = [
    { key: 'sku_master', short: '0. SKU Master', count: skus.length },
    { key: 'order_booking', short: '1. Book POs', count: totalOrders },
    { key: 'order_fulfillment', short: '2. Fulfillment', count: pendingFulfillment, pendingLabel: pendingFulfillment > 0 ? `${pendingFulfillment} open` : '' },
    { key: 'penalty_calc', short: '3. Penalty', count: penaltyPOs },
    { key: 'delivery_tracking', short: '4. Tracking', count: pendingTracking, pendingLabel: pendingTracking > 0 ? `${pendingTracking} pending` : '' },
    { key: 'order_returns', short: '5. Returns', count: returnsList.length },
    { key: 'physical_returns', short: '6. WH QC', count: pendingWhQc }
  ];

  let nextPrompt = '';
  let nextTab = '';
  let nextBtn = '';

  if (activeTab === 'sku_master') {
    nextPrompt = `${skus.length} Portal Apollo SKU listing(s) loaded.`;
    nextTab = 'order_booking';
    nextBtn = 'Next: 1. Book / Upload POs';
  } else if (activeTab === 'order_booking') {
    if (totalOrders === 0) {
      nextPrompt = 'Step 1: Upload daily Portal PO Excel/CSV or click "Book Order".';
    } else if (pendingFulfillment > 0) {
      nextPrompt = `${totalOrders} POs booked • ${pendingFulfillment} awaiting SO# / Close Date.`;
      nextTab = 'order_fulfillment';
      nextBtn = 'Next: 2. Order Fulfillment';
    } else {
      nextPrompt = `All ${totalOrders} POs fulfilled • ${pendingTracking} awaiting Tracking #.`;
      nextTab = 'delivery_tracking';
      nextBtn = 'Next: 4. Delivery Tracking';
    }
  } else if (activeTab === 'order_fulfillment') {
    nextPrompt =
      pendingFulfillment > 0
        ? `${pendingFulfillment} POs pending Close Date — upload 1 Fulfillment file or click Edit.`
        : missingSoCount > 0
        ? `All ${totalOrders} POs have Close Dates recorded • ${missingSoCount} PO(s) still missing Fishbowl SO# / WH.`
        : `All ${totalOrders} booked POs have Close Dates & SO# recorded.`;
    if (penaltyPOs > 0) {
      nextTab = 'penalty_calc';
      nextBtn = `Next: 3. Audit ${penaltyPOs} Late Penalties`;
    } else {
      nextTab = 'delivery_tracking';
      nextBtn = 'Next: 4. Delivery Tracking';
    }
  } else if (activeTab === 'penalty_calc') {
    nextPrompt =
      penaltyPOs > 0
        ? `${penaltyPOs} PO(s) have late penalty — upload platform chargeback sheet to reconcile.`
        : 'Zero late penalties detected across booked POs.';
    nextTab = 'delivery_tracking';
    nextBtn = 'Next: 4. Delivery Tracking';
  } else if (activeTab === 'delivery_tracking') {
    nextPrompt = `${pendingTracking} pending tracking • ${activeTracked} in transit / active.`;
    nextTab = 'order_returns';
    nextBtn = 'Next: 5. Returns & Cancel';
  } else if (activeTab === 'order_returns') {
    nextPrompt =
      pendingWhQc > 0
        ? `${pendingWhQc} return(s) waiting for Warehouse Physical QC receipt.`
        : `${returnsList.length} return/cancellation record(s) logged.`;
    nextTab = 'physical_returns';
    nextBtn = 'Next: 6. WH Physical QC';
  } else if (activeTab === 'physical_returns') {
    nextPrompt =
      pendingWhQc > 0
        ? `${pendingWhQc} physical return(s) awaiting Good/Bad Qty inspection.`
        : 'All returned shipments inspected.';
  }

  return (
    <div className="mb-5 rounded-xl border border-slate-200 bg-white px-4 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {steps.map((s, idx) => {
          const isActive = s.key === activeTab;
          return (
            <React.Fragment key={s.key}>
              <button
                type="button"
                onClick={() => onNavigate(s.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  isActive
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>{s.short}</span>
                <span
                  className={`rounded px-1.5 py-0.2 text-[10px] font-bold ${
                    isActive ? 'bg-indigo-600 text-white' : 'bg-white text-slate-500 border border-slate-200'
                  }`}
                >
                  {s.pendingLabel || s.count}
                </span>
              </button>
              {idx < steps.length - 1 && (
                <ArrowRight className="h-3 w-3 text-slate-300 shrink-0 hidden sm:inline" />
              )}
            </React.Fragment>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
        <div className="flex items-center gap-1.5 text-slate-600">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span>{nextPrompt}</span>
        </div>
        {nextTab && nextBtn && (
          <button
            type="button"
            onClick={() => onNavigate(nextTab)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            <span>{nextBtn}</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}
