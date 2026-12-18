import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Upload,
  Download,
  Edit3,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lock,
  Layers,
  TrendingUp,
  TrendingDown,
  Minus
} from 'lucide-react';
import SearchableSelect from '../components/SearchableSelect';
import TableScrollContainer from '../components/TableScrollContainer';
import { getEffectivePermissions } from '../utils/permissions';
import { evaluateOrderVariations, evaluateLineVariation, computeCloseWithinDays } from '../utils/skuComparison';
import { dedupeCaseInsensitive, matchesFilter } from '../utils/filterMatch';

const MONTHS_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseMmmYyIndex(mmmYy) {
  if (!mmmYy || typeof mmmYy !== 'string') return null;
  const parts = mmmYy.trim().split('-');
  if (parts.length !== 2) return null;
  const mIdx = MONTHS_ABBR.findIndex(m => m.toLowerCase() === parts[0].toLowerCase());
  const yr = Number(parts[1]);
  if (mIdx === -1 || Number.isNaN(yr)) return null;
  const fullYear = yr < 100 ? 2000 + yr : yr;
  return fullYear * 12 + mIdx;
}

function indexToMmmYy(idx) {
  const fullYear = Math.floor(idx / 12);
  const mIdx = idx % 12;
  return `${MONTHS_ABBR[mIdx]}-${String(fullYear).slice(-2)}`;
}

function buildMoMDelta(currentVal, prevVal, prevMonthLabel, currMonthLabel, invertGood = false) {
  if (!prevMonthLabel || !currMonthLabel) {
    return { text: 'Current view total', tone: 'neutral', dir: 'flat' };
  }
  if (prevVal === 0) {
    return { text: `${currMonthLabel}: ${currentVal} • No ${prevMonthLabel} data`, tone: 'neutral', dir: 'flat' };
  }
  const pct = Math.round(((currentVal - prevVal) / prevVal) * 100);
  if (pct === 0) {
    return { text: `${currMonthLabel}: ${currentVal} = ${prevMonthLabel}`, tone: 'neutral', dir: 'flat' };
  }
  const isHigher = pct > 0;
  const absPct = Math.abs(pct);
  const text = `${currMonthLabel}: ${currentVal} vs ${prevMonthLabel}: ${prevVal} (${isHigher ? '+' : '-'}${absPct}%)`;
  const isPositive = invertGood ? !isHigher : isHigher;
  return {
    text,
    tone: isPositive ? 'positive' : 'negative',
    dir: isHigher ? 'up' : 'down'
  };
}

export default function OrdersView({
  orders,
  skus,
  dropdowns,
  customFields = [],
  currentUser,
  roles,
  resetFiltersKey = 0,
  onAddOrder,
  onEditOrder,
  onDeleteOrder,
  onOpenBulkUpload,
  onExportOrders
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'order_booking');

  const [portalFilter, setPortalFilter] = useState([]);
  const [monthFilter, setMonthFilter] = useState([]);
  const [verificationFilter, setVerificationFilter] = useState([]);
  const [viewMode, setViewMode] = useState('grouped'); // 'grouped' | 'flat'
  const [showFulfillmentCols, setShowFulfillmentCols] = useState(true);
  const [expandedPOs, setExpandedPOs] = useState({});

  useEffect(() => {
    if (resetFiltersKey > 0) {
      setPortalFilter([]);
      setMonthFilter([]);
      setVerificationFilter([]);
    }
  }, [resetFiltersKey]);

  const orderCustomFields = customFields.filter(f => f.section === 'order_booking');

  // Precompute Discount (%) & SKU Master cost match evaluations
  const enrichedOrders = useMemo(() => {
    return orders.map(order => {
      const variation = evaluateOrderVariations(order, skus);
      const closeWithinDays = computeCloseWithinDays(order.poDate, order.orderCloseDate);
      const discount = variation.discount || { label: '', percentDiff: null, discRatio: null };
      const discountFilterLabel = discount.label || 'Blank / Missing Cost or Price';
      return {
        ...order,
        closeWithinDays,
        variation,
        discount,
        discountFilterLabel
      };
    });
  }, [orders, skus]);

  // All unique Portals (Dropdown Master + actual booked orders)
  const portalOptions = useMemo(() => {
    const configured = dropdowns?.portalName?.options || [];
    const fromOrders = enrichedOrders.map(o => o.portalName);
    return dedupeCaseInsensitive([...configured, ...fromOrders]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, enrichedOrders]);

  // All unique Order Months sorted chronologically
  const uniqueMonths = useMemo(() => {
    const raw = Array.from(new Set(enrichedOrders.map(o => o.orderMonth).filter(Boolean)));
    return raw.sort((a, b) => {
      const ia = parseMmmYyIndex(a);
      const ib = parseMmmYyIndex(b);
      if (ia === null || ib === null) return a.localeCompare(b);
      return ib - ia;
    });
  }, [enrichedOrders]);

  // All unique Discount (%) tiers present across orders
  const verificationOptions = useMemo(() => {
    const orderedTiers = ['No Discount', '5%', '10%', '15%', '20%', 'Above 20%', 'Blank / Missing Cost or Price'];
    const present = new Set(enrichedOrders.map(o => o.discountFilterLabel));
    const list = [];
    if (enrichedOrders.some(o => o.discount?.discRatio > 0)) {
      list.push('Has Discount (>0%)');
    }
    orderedTiers.forEach(tier => {
      if (present.has(tier)) list.push(tier);
    });
    return list;
  }, [enrichedOrders]);

  const matchesVerification = (order) => {
    if (verificationFilter.length === 0) return true;
    return verificationFilter.some(selected => {
      if (selected === 'Has Discount (>0%)') return Number(order.discount?.discRatio) > 0;
      return order.discountFilterLabel === selected;
    });
  };

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    return enrichedOrders.filter(o => {
      if (!matchesFilter(portalFilter, o.portalName)) return false;
      if (!matchesFilter(monthFilter, o.orderMonth)) return false;
      if (!matchesVerification(o)) return false;
      return true;
    });
  }, [enrichedOrders, portalFilter, monthFilter, verificationFilter]);

  // Dynamic KPI Stats + Month-over-Month comparison based on active filters
  const stats = useMemo(() => {
    const computeMetrics = (list) => ({
      totalPOs: list.length,
      totalLineItems: list.reduce(
        (sum, o) => sum + (Array.isArray(o.lineItems) && o.lineItems.length > 0 ? o.lineItems.length : 1),
        0
      ),
      totalQty: Number(list.reduce((sum, o) => sum + (Number(o.orderQty) || 0), 0).toFixed(2)),
      flaggedCount: list.filter(o => Number(o.discount?.discRatio) > 0).length,
      closedCount: list.filter(o => Boolean(o.orderCloseDate)).length
    });

    const currentMetrics = computeMetrics(filteredOrders);

    // Determine target month vs immediate previous calendar month (within non-month filters)
    const nonMonthFiltered = enrichedOrders.filter(o => {
      if (!matchesFilter(portalFilter, o.portalName)) return false;
      if (!matchesVerification(o)) return false;
      return true;
    });

    const candidateMonths = (monthFilter.length > 0 ? monthFilter : filteredOrders.map(o => o.orderMonth))
      .map(m => ({ label: m, idx: parseMmmYyIndex(m) }))
      .filter(x => x.idx !== null)
      .sort((a, b) => b.idx - a.idx);

    const latest = candidateMonths[0];
    if (!latest) {
      return {
        ...currentMetrics,
        deltas: {
          totalPOs: buildMoMDelta(0, 0, null),
          totalLineItems: buildMoMDelta(0, 0, null),
          totalQty: buildMoMDelta(0, 0, null),
          flaggedCount: buildMoMDelta(0, 0, null, null, true),
          closedCount: buildMoMDelta(0, 0, null)
        }
      };
    }

    const prevLabel = indexToMmmYy(latest.idx - 1);
    const currMonthList = nonMonthFiltered.filter(o => o.orderMonth === latest.label);
    const prevMonthList = nonMonthFiltered.filter(o => o.orderMonth === prevLabel);

    const currM = computeMetrics(currMonthList);
    const prevM = computeMetrics(prevMonthList);

    return {
      ...currentMetrics,
      compareContext: `${latest.label} vs ${prevLabel}`,
      deltas: {
        totalPOs: buildMoMDelta(currM.totalPOs, prevM.totalPOs, prevLabel, latest.label),
        totalLineItems: buildMoMDelta(currM.totalLineItems, prevM.totalLineItems, prevLabel, latest.label),
        totalQty: buildMoMDelta(currM.totalQty, prevM.totalQty, prevLabel, latest.label),
        flaggedCount: buildMoMDelta(currM.flaggedCount, prevM.flaggedCount, prevLabel, latest.label, true),
        closedCount: buildMoMDelta(currM.closedCount, prevM.closedCount, prevLabel, latest.label)
      }
    };
  }, [filteredOrders, enrichedOrders, portalFilter, monthFilter, verificationFilter]);

  const flatRows = useMemo(() => {
    if (viewMode !== 'flat') return [];
    const list = [];
    filteredOrders.forEach(order => {
      const lines = Array.isArray(order.lineItems) && order.lineItems.length > 0
        ? order.lineItems
        : [{
            id: `${order.id}-single`,
            internalSku: order.internalSku,
            orderQty: order.orderQty,
            unitPrice: order.unitPrice,
            orderValue: order.orderValue,
            expectedPayment: order.expectedPayment
          }];
      lines.forEach((li, idx) => {
        const lineVar = evaluateLineVariation(li, order.portalName, skus);
        list.push({
          rowId: `${order.id}-${idx}`,
          srNo: `${order.srNo}.${idx + 1}`,
          order,
          li,
          lineVar
        });
      });
    });
    return list;
  }, [filteredOrders, viewMode, skus]);

  const toggleExpand = (id) => {
    setExpandedPOs(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const renderDeltaBadge = (delta) => {
    if (!delta) return null;
    const toneCls =
      delta.tone === 'positive'
        ? 'text-emerald-700 bg-emerald-50'
        : delta.tone === 'negative'
        ? 'text-rose-700 bg-rose-50'
        : 'text-slate-500 bg-slate-100';

    const Icon = delta.dir === 'up' ? TrendingUp : delta.dir === 'down' ? TrendingDown : Minus;

    return (
      <div className={`mt-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${toneCls}`}>
        <Icon className="h-3 w-3 shrink-0" />
        <span className="truncate">{delta.text}</span>
      </div>
    );
  };

  const isFlagFilterActive = verificationFilter.includes('Has Discount (>0%)');

  const renderDiscountCell = (discount, masterCost, orderPrice) => {
    const label = discount?.label || '';
    if (!label) {
      return (
        <span
          className="text-slate-400 text-[11px]"
          title="Master Unit Price or Order Unit Price missing"
        >
          —
        </span>
      );
    }

    const diff = discount?.percentDiff;
    const diffText = diff !== null && diff !== undefined ? `${diff > 0 ? '' : ''}${diff}%` : '';

    let pillCls = 'border-emerald-200 bg-emerald-50 text-emerald-700';
    if (label === '5%') pillCls = 'border-sky-200 bg-sky-50 text-sky-700';
    else if (label === '10%') pillCls = 'border-amber-200 bg-amber-50 text-amber-800';
    else if (label === '15%' || label === '20%') pillCls = 'border-orange-200 bg-orange-50 text-orange-800';
    else if (label === 'Above 20%') pillCls = 'border-rose-200 bg-rose-50 text-rose-700';

    const titleParts = [];
    if (masterCost !== null && masterCost !== undefined && masterCost !== '') {
      titleParts.push(`Master Cost: $${masterCost}`);
    }
    if (orderPrice !== null && orderPrice !== undefined && orderPrice !== '') {
      titleParts.push(`Order Price: $${orderPrice}`);
    }
    if (diffText) titleParts.push(`Difference: ${diffText}`);

    return (
      <div className="inline-flex items-center gap-1.5" title={titleParts.join(' • ')}>
        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${pillCls}`}>
          {label}
        </span>
        {diffText && (
          <span className="font-mono text-[11px] text-slate-500">
            ({diffText})
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Dynamic Responsive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Total POs Booked</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.totalPOs}</div>
          {renderDeltaBadge(stats.deltas.totalPOs)}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Total Line Items</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.totalLineItems}</div>
          {renderDeltaBadge(stats.deltas.totalLineItems)}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Total Ordered Qty</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.totalQty}</div>
          {renderDeltaBadge(stats.deltas.totalQty)}
        </div>

        <button
          type="button"
          onClick={() =>
            setVerificationFilter(prev =>
              prev.includes('Has Discount (>0%)') ? [] : ['Has Discount (>0%)']
            )
          }
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            isFlagFilterActive
              ? 'border-amber-400 bg-amber-50/70'
              : 'border-slate-200 bg-white hover:border-amber-200'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <span>Discounted POs (&gt;0%)</span>
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{stats.flaggedCount}</div>
          {renderDeltaBadge(stats.deltas.flaggedCount)}
        </button>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Fulfillment Closed</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{stats.closedCount}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            {stats.totalPOs - stats.closedCount} awaiting close date
          </div>
          {renderDeltaBadge(stats.deltas.closedCount)}
        </div>
      </div>

      {/* Controls & Multi-Select Searchable Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* View Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  viewMode === 'grouped' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Group by PO
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  viewMode === 'flat' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                All Line Items
              </button>
            </div>

            <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showFulfillmentCols}
                onChange={(e) => setShowFulfillmentCols(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <Lock className="h-3 w-3 text-slate-400" />
              <span>Show Order Fulfillment (View-Only)</span>
            </label>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {perms.create && (
              <>
                <button
                  type="button"
                  onClick={onAddOrder}
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Book Order</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenBulkUpload}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Upload className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Bulk Upload CSV/Excel</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onExportOrders(filteredOrders)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Export</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <SearchableSelect
            label="Portal Name"
            multiple
            options={portalOptions}
            value={portalFilter}
            onChange={setPortalFilter}
            allLabel="All Portals"
          />
          <SearchableSelect
            label="Order Month"
            multiple
            options={uniqueMonths}
            value={monthFilter}
            onChange={setMonthFilter}
            allLabel="All Months"
          />
          <SearchableSelect
            label="Discount (%)"
            multiple
            options={verificationOptions}
            value={verificationFilter}
            onChange={setVerificationFilter}
            allLabel="All Discount Tiers"
          />
        </div>
      </div>

      {/* Main Orders Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <TableScrollContainer>
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead>
              {/* Group Banner Header */}
              <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider">
                <th
                  colSpan={3}
                  className="sticky left-0 z-30 bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] py-1.5 px-3 text-indigo-700"
                >
                  Key Order IDs
                </th>
                <th colSpan={10 + orderCustomFields.length} className="bg-slate-50 py-1.5 px-4 text-slate-600">
                  Order Booking Fields
                </th>
                {showFulfillmentCols && (
                  <th colSpan={8} className="bg-slate-100 border-l border-slate-200 py-1.5 px-4 text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3 w-3" />
                      Order Fulfillment (View Only)
                    </span>
                  </th>
                )}
                <th className="bg-slate-50 border-l border-slate-200 py-1.5 px-4 text-right text-slate-600">
                  Actions
                </th>
              </tr>

              {/* Column Headers */}
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="sticky left-0 z-30 w-[56px] min-w-[56px] max-w-[56px] bg-slate-50 py-2.5 px-3">Sr.</th>
                <th className="sticky left-[56px] z-30 w-[155px] min-w-[155px] max-w-[155px] bg-slate-50 py-2.5 px-3">PO Number</th>
                <th className="sticky left-[211px] z-30 w-[135px] min-w-[135px] max-w-[135px] bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] py-2.5 px-3">SO Number</th>
                <th className="py-2.5 px-3">Order Month</th>
                <th className="py-2.5 px-3">PO Date</th>
                <th className="py-2.5 px-3">ZIP Code</th>
                <th className="py-2.5 px-3">Portal Name</th>
                <th className="py-2.5 px-3">Internal SKU</th>
                <th className="py-2.5 px-3 text-right">Order Qty</th>
                <th className="py-2.5 px-3 text-right">Unit Price</th>
                <th className="py-2.5 px-3 text-right">Order Value</th>
                <th className="py-2.5 px-3 text-right">Expected Payment</th>
                <th className="py-2.5 px-3">Discount (%)</th>
                {orderCustomFields.map(cf => (
                  <th key={cf.id} className="py-2.5 px-3">{cf.label}</th>
                ))}

                {showFulfillmentCols && (
                  <>
                    <th className="py-2.5 px-3 border-l border-slate-200 bg-slate-100/60">Order Day</th>
                    <th className="py-2.5 px-3 bg-slate-100/60">Due Date</th>
                    <th className="py-2.5 px-3 bg-slate-100/60">Order Due Day</th>
                    <th className="py-2.5 px-3 bg-slate-100/60">Assigned to (WH)</th>
                    <th className="py-2.5 px-3 bg-slate-100/60">Processed by</th>
                    <th className="py-2.5 px-3 bg-slate-100/60">Order close date (FB & Chub)</th>
                    <th className="py-2.5 px-3 bg-slate-100/60 text-right">Close within Days</th>
                    <th className="py-2.5 px-3 bg-slate-100/60 text-right">Penalty</th>
                  </>
                )}

                <th className="py-2.5 px-3 border-l border-slate-200 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {viewMode === 'grouped' ? (
                filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={20 + orderCustomFields.length} className="py-12 text-center text-slate-400">
                      No booked orders match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map(order => {
                    const hasMulti = Array.isArray(order.lineItems) && order.lineItems.length > 1;
                    const isExpanded = Boolean(expandedPOs[order.id]);

                    const stickyBg = 'bg-white group-hover:bg-slate-50';

                    return (
                      <React.Fragment key={order.id}>
                        <tr className="group bg-white hover:bg-slate-50 transition-colors">
                          <td className={`sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] py-2.5 px-3 font-medium text-slate-500 ${stickyBg}`}>
                            <div className="flex items-center gap-1">
                              {hasMulti && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(order.id)}
                                  className="rounded p-0.5 hover:bg-slate-200"
                                >
                                  {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                </button>
                              )}
                              <span>{order.srNo}</span>
                            </div>
                          </td>
                          <td className={`sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate py-2.5 px-3 font-mono font-semibold text-indigo-700 ${stickyBg}`} title={order.poNumber}>
                            {order.poNumber}
                          </td>
                          <td className={`sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-700 ${stickyBg}`} title={order.soNumber || ''}>{order.soNumber || '—'}</td>
                          <td className="py-2.5 px-3 text-slate-700">{order.orderMonth || '—'}</td>
                          <td className="py-2.5 px-3 text-slate-700">{order.poDate || '—'}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">{order.zipCode || '—'}</td>
                          <td className="py-2.5 px-3 text-slate-700">{order.portalName || '—'}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-800">
                            {hasMulti ? (
                              <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                                <Layers className="h-3 w-3" />
                                {order.lineItems.length} SKUs
                              </span>
                            ) : (
                              order.lineItems?.[0]?.internalSku || order.internalSku || '—'
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-800">{order.orderQty}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                            {hasMulti ? 'Multiple' : (order.unitPrice !== '' && order.unitPrice !== undefined ? order.unitPrice : '—')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                            {order.orderValue !== '' && order.orderValue !== undefined ? order.orderValue : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                            {order.expectedPayment !== '' && order.expectedPayment !== undefined ? order.expectedPayment : '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            {renderDiscountCell(
                              order.discount,
                              hasMulti ? null : order.variation?.lineResults?.[0]?.masterUnitPrice,
                              hasMulti ? null : order.variation?.lineResults?.[0]?.orderUnitPrice
                            )}
                          </td>
                          {orderCustomFields.map(cf => (
                            <td key={cf.id} className="py-2.5 px-3 text-slate-600">
                              {order.customFieldValues?.[cf.key] || '—'}
                            </td>
                          ))}

                          {showFulfillmentCols && (
                            <>
                              <td className="py-2.5 px-3 border-l border-slate-200 bg-slate-50/50 text-slate-600">{order.orderDay || '—'}</td>
                              <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.dueDate || '—'}</td>
                              <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.orderDueDay || '—'}</td>
                              <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.assignedToWh || '—'}</td>
                              <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.processedBy || '—'}</td>
                              <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.orderCloseDate || '—'}</td>
                              <td className="py-2.5 px-3 bg-slate-50/50 text-right font-mono text-slate-700">
                                {order.closeWithinDays !== '' && order.closeWithinDays !== undefined ? order.closeWithinDays : '—'}
                              </td>
                              <td className="py-2.5 px-3 bg-slate-50/50 text-right font-mono text-slate-700">
                                {order.penalty !== '' && order.penalty !== undefined ? order.penalty : '—'}
                              </td>
                            </>
                          )}

                          <td className="py-2.5 px-3 border-l border-slate-200 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => onEditOrder(order)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                                title={perms.update ? 'Edit Order' : 'View Order'}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              {perms.delete && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteOrder(order.id)}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                                  title="Delete Order"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {/* Expanded SKU Breakdown */}
                        {hasMulti && isExpanded && order.lineItems.map((li, idx) => {
                          const lineVar = order.variation.lineResults[idx];
                          return (
                            <tr key={li.id} className="bg-slate-50 text-[11px]">
                              <td className="sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] bg-slate-50 py-2 px-3 pl-7 text-slate-400">{order.srNo}.{idx + 1}</td>
                              <td className="sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate bg-slate-50 py-2 px-3 font-mono text-slate-400">{order.poNumber}</td>
                              <td className="sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2 px-3 font-mono text-slate-400">{order.soNumber || '—'}</td>
                              <td colSpan={4} className="py-2 px-3 text-slate-400">Line item detail</td>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-800">{li.internalSku}</td>
                              <td className="py-2 px-3 text-right font-semibold">{li.orderQty}</td>
                              <td className="py-2 px-3 text-right font-mono">{li.unitPrice}</td>
                              <td className="py-2 px-3 text-right font-mono">{li.orderValue !== '' ? li.orderValue : '—'}</td>
                              <td className="py-2 px-3 text-right font-mono">{li.expectedPayment !== '' ? li.expectedPayment : '—'}</td>
                              <td className="py-2 px-3" colSpan={showFulfillmentCols ? 10 + orderCustomFields.length : 2 + orderCustomFields.length}>
                                {renderDiscountCell(
                                  lineVar?.discount,
                                  lineVar?.masterUnitPrice,
                                  lineVar?.orderUnitPrice
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })
                )
              ) : flatRows.length === 0 ? (
                <tr>
                  <td colSpan={20 + orderCustomFields.length} className="py-12 text-center text-slate-400">
                    No line items match your filters.
                  </td>
                </tr>
              ) : (
                flatRows.map(({ rowId, srNo, order, li, lineVar }) => {
                  const stickyFlatBg = 'bg-white group-hover:bg-slate-50';
                  return (
                  <tr key={rowId} className="group bg-white hover:bg-slate-50">
                    <td className={`sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] py-2.5 px-3 text-slate-500 ${stickyFlatBg}`}>{srNo}</td>
                    <td className={`sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate py-2.5 px-3 font-mono font-semibold text-indigo-700 ${stickyFlatBg}`} title={order.poNumber}>{order.poNumber}</td>
                    <td className={`sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-700 ${stickyFlatBg}`} title={order.soNumber || ''}>{order.soNumber || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-700">{order.orderMonth || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-700">{order.poDate || '—'}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{order.zipCode || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-700">{order.portalName || '—'}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">{li.internalSku}</td>
                    <td className="py-2.5 px-3 text-right font-semibold">{li.orderQty}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{li.unitPrice}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{li.orderValue !== '' ? li.orderValue : '—'}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{li.expectedPayment !== '' ? li.expectedPayment : '—'}</td>
                    <td className="py-2.5 px-3">
                      {renderDiscountCell(
                        lineVar?.discount,
                        lineVar?.masterUnitPrice,
                        lineVar?.orderUnitPrice
                      )}
                    </td>
                    {orderCustomFields.map(cf => (
                      <td key={cf.id} className="py-2.5 px-3 text-slate-600">
                        {order.customFieldValues?.[cf.key] || '—'}
                      </td>
                    ))}
                    {showFulfillmentCols && (
                      <>
                        <td className="py-2.5 px-3 border-l border-slate-200 bg-slate-50/50 text-slate-600">{order.orderDay || '—'}</td>
                        <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.dueDate || '—'}</td>
                        <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.orderDueDay || '—'}</td>
                        <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.assignedToWh || '—'}</td>
                        <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.processedBy || '—'}</td>
                        <td className="py-2.5 px-3 bg-slate-50/50 text-slate-600">{order.orderCloseDate || '—'}</td>
                        <td className="py-2.5 px-3 bg-slate-50/50 text-right font-mono">{order.closeWithinDays !== '' ? order.closeWithinDays : '—'}</td>
                        <td className="py-2.5 px-3 bg-slate-50/50 text-right font-mono">{order.penalty !== '' ? order.penalty : '—'}</td>
                      </>
                    )}
                    <td className="py-2.5 px-3 border-l border-slate-200 text-right">
                      <button
                        type="button"
                        onClick={() => onEditOrder(order)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </TableScrollContainer>
      </div>
    </div>
  );
}
