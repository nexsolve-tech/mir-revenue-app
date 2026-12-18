import React, { useState, useMemo } from 'react';
import {
  Upload,
  Download,
  Edit3,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Minus,
  RotateCcw
} from 'lucide-react';
import SearchableSelect from '../components/SearchableSelect';
import TableScrollContainer from '../components/TableScrollContainer';
import { getEffectivePermissions } from '../utils/permissions';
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

function buildMoMDelta(currentVal, prevVal, prevMonthLabel, currMonthLabel, invertGood = true) {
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

export default function PenaltyCalculationView({
  orders,
  dropdowns = {},
  currentUser,
  roles,
  onEditPenalty,
  onOpenPenaltyUpload,
  onExportPenalties
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'penalty_calc');

  // 8 Requested Filters + Variance/Status Filter
  const [monthFilter, setMonthFilter] = useState([]);
  const [skuFilter, setSkuFilter] = useState([]);
  const [whFilter, setWhFilter] = useState([]);
  const [portalFilter, setPortalFilter] = useState([]);
  const [orderValMin, setOrderValMin] = useState('');
  const [orderValMax, setOrderValMax] = useState('');
  const [penaltyMin, setPenaltyMin] = useState('');
  const [penaltyMax, setPenaltyMax] = useState('');
  const [poDateFrom, setPoDateFrom] = useState('');
  const [poDateTo, setPoDateTo] = useState('');
  const [closeDateFrom, setCloseDateFrom] = useState('');
  const [closeDateTo, setCloseDateTo] = useState('');
  const [disputeFilter, setDisputeFilter] = useState([]);

  // Only orders that have an internal calculated penalty > 0 OR platform charged penalty > 0
  const penaltyOrders = useMemo(() => {
    return orders.filter(o => {
      const calcP = Number(o.penalty) || 0;
      const platP = Number(o.platformPenaltyAmount) || 0;
      return calcP > 0 || platP > 0;
    });
  }, [orders]);

  // Unique dropdown option pools
  const monthOptions = useMemo(() => {
    const raw = Array.from(new Set(penaltyOrders.map(o => o.orderMonth).filter(Boolean)));
    return raw.sort((a, b) => {
      const ia = parseMmmYyIndex(a);
      const ib = parseMmmYyIndex(b);
      if (ia === null || ib === null) return a.localeCompare(b);
      return ib - ia;
    });
  }, [penaltyOrders]);

  const skuOptions = useMemo(() => {
    const raw = [];
    penaltyOrders.forEach(o => {
      if (Array.isArray(o.lineItems) && o.lineItems.length > 0) {
        o.lineItems.forEach(li => li.internalSku && raw.push(li.internalSku));
      } else if (o.internalSku) {
        raw.push(o.internalSku);
      }
    });
    return dedupeCaseInsensitive(raw).sort((a, b) => a.localeCompare(b));
  }, [penaltyOrders]);

  const whOptions = useMemo(() => {
    const base = dropdowns?.assignedToWh?.options || ['CA', 'NJ', 'TX', 'FL'];
    const fromOrders = penaltyOrders.map(o => o.assignedToWh);
    return dedupeCaseInsensitive([...base, ...fromOrders]);
  }, [dropdowns, penaltyOrders]);

  const portalOptions = useMemo(() => {
    const base = dropdowns?.portalName?.options || [];
    const fromOrders = penaltyOrders.map(o => o.portalName);
    return dedupeCaseInsensitive([...base, ...fromOrders]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, penaltyOrders]);

  const disputeOptions = useMemo(() => {
    const fromOrders = penaltyOrders.map(o => o.penaltyDisputeStatus || 'Pending Review');
    return dedupeCaseInsensitive(['Pending Review', 'Matched', 'Dispute Raised', 'Waived / Credited', 'Accepted', ...fromOrders]);
  }, [penaltyOrders]);

  const getOrderSkuList = (o) => {
    if (Array.isArray(o.lineItems) && o.lineItems.length > 0) {
      return o.lineItems.map(li => li.internalSku).filter(Boolean);
    }
    return o.internalSku ? [o.internalSku] : [];
  };

  const applyNonMonthFilters = (list) => {
    return list.filter(o => {
      if (!matchesFilter(portalFilter, o.portalName)) return false;
      if (!matchesFilter(whFilter, o.assignedToWh)) return false;
      if (skuFilter.length > 0) {
        const orderSkus = getOrderSkuList(o);
        if (!orderSkus.some(s => matchesFilter(skuFilter, s))) return false;
      }
      if (!matchesFilter(disputeFilter, o.penaltyDisputeStatus || 'Pending Review')) {
        return false;
      }

      const ov = Number(o.orderValue) || 0;
      if (orderValMin !== '' && ov < Number(orderValMin)) return false;
      if (orderValMax !== '' && ov > Number(orderValMax)) return false;

      const pv = Math.max(Number(o.penalty) || 0, Number(o.platformPenaltyAmount) || 0);
      if (penaltyMin !== '' && pv < Number(penaltyMin)) return false;
      if (penaltyMax !== '' && pv > Number(penaltyMax)) return false;

      if (poDateFrom && (!o.poDate || o.poDate < poDateFrom)) return false;
      if (poDateTo && (!o.poDate || o.poDate > poDateTo)) return false;

      if (closeDateFrom && (!o.orderCloseDate || o.orderCloseDate < closeDateFrom)) return false;
      if (closeDateTo && (!o.orderCloseDate || o.orderCloseDate > closeDateTo)) return false;

      return true;
    });
  };

  const filteredOrders = useMemo(() => {
    return applyNonMonthFilters(penaltyOrders).filter(o => {
      if (monthFilter.length > 0 && !monthFilter.includes(o.orderMonth)) return false;
      return true;
    });
  }, [
    penaltyOrders,
    monthFilter,
    portalFilter,
    whFilter,
    skuFilter,
    disputeFilter,
    orderValMin,
    orderValMax,
    penaltyMin,
    penaltyMax,
    poDateFrom,
    poDateTo,
    closeDateFrom,
    closeDateTo
  ]);

  // Dynamic KPI Stats + Last Month (+/- %) comparison
  const stats = useMemo(() => {
    const calcMetrics = (list) => ({
      count: list.length,
      calcTotal: Number(list.reduce((s, o) => s + (Number(o.penalty) || 0), 0).toFixed(2)),
      platformTotal: Number(list.reduce((s, o) => s + (Number(o.platformPenaltyAmount) || 0), 0).toFixed(2)),
      varianceTotal: Number(
        list.reduce((s, o) => s + (o.penaltyVariance !== '' && o.penaltyVariance !== undefined ? Number(o.penaltyVariance) || 0 : 0), 0).toFixed(2)
      ),
      orderValueTotal: Number(list.reduce((s, o) => s + (Number(o.orderValue) || 0), 0).toFixed(2))
    });

    const current = calcMetrics(filteredOrders);
    const nonMonthList = applyNonMonthFilters(penaltyOrders);

    const candidateMonths = (monthFilter.length > 0 ? monthFilter : filteredOrders.map(o => o.orderMonth))
      .map(m => ({ label: m, idx: parseMmmYyIndex(m) }))
      .filter(x => x.idx !== null)
      .sort((a, b) => b.idx - a.idx);

    const latest = candidateMonths[0];
    if (!latest) {
      return {
        ...current,
        deltas: {
          count: buildMoMDelta(0, 0, null),
          calcTotal: buildMoMDelta(0, 0, null),
          platformTotal: buildMoMDelta(0, 0, null),
          varianceTotal: buildMoMDelta(0, 0, null),
          orderValueTotal: buildMoMDelta(0, 0, null)
        }
      };
    }

    const prevLabel = indexToMmmYy(latest.idx - 1);
    const currM = calcMetrics(nonMonthList.filter(o => o.orderMonth === latest.label));
    const prevM = calcMetrics(nonMonthList.filter(o => o.orderMonth === prevLabel));

    return {
      ...current,
      deltas: {
        count: buildMoMDelta(currM.count, prevM.count, prevLabel, latest.label, true),
        calcTotal: buildMoMDelta(currM.calcTotal, prevM.calcTotal, prevLabel, latest.label, true),
        platformTotal: buildMoMDelta(currM.platformTotal, prevM.platformTotal, prevLabel, latest.label, true),
        varianceTotal: buildMoMDelta(currM.varianceTotal, prevM.varianceTotal, prevLabel, latest.label, true),
        orderValueTotal: buildMoMDelta(currM.orderValueTotal, prevM.orderValueTotal, prevLabel, latest.label, true)
      }
    };
  }, [filteredOrders, penaltyOrders, monthFilter, portalFilter, whFilter, skuFilter, disputeFilter, orderValMin, orderValMax, penaltyMin, penaltyMax, poDateFrom, poDateTo, closeDateFrom, closeDateTo]);

  const handleResetFilters = () => {
    setMonthFilter([]);
    setSkuFilter([]);
    setWhFilter([]);
    setPortalFilter([]);
    setDisputeFilter([]);
    setOrderValMin('');
    setOrderValMax('');
    setPenaltyMin('');
    setPenaltyMax('');
    setPoDateFrom('');
    setPoDateTo('');
    setCloseDateFrom('');
    setCloseDateTo('');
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

  return (
    <div className="space-y-5">
      {/* Dynamic Responsive KPI Cards with MoM (+/-) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Penalized Orders</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.count}</div>
          {renderDeltaBadge(stats.deltas.count)}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Calculated Penalty</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">{stats.calcTotal}</div>
          {renderDeltaBadge(stats.deltas.calcTotal)}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Platform Charged</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.platformTotal}</div>
          {renderDeltaBadge(stats.deltas.platformTotal)}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Penalty Variance</div>
          <div className={`mt-1 text-2xl font-bold ${stats.varianceTotal > 0 ? 'text-rose-600' : stats.varianceTotal < 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {stats.varianceTotal > 0 ? `+${stats.varianceTotal}` : stats.varianceTotal}
          </div>
          {renderDeltaBadge(stats.deltas.varianceTotal)}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Affected Order Value</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.orderValueTotal}</div>
          {renderDeltaBadge(stats.deltas.orderValueTotal)}
        </div>
      </div>

      {/* Actions & Full 8-Filter Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            Showing only orders with calculated or platform-charged penalty • Upload platform penalty reports to spot chargeback variances
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(perms.create || perms.update) && (
              <button
                type="button"
                onClick={onOpenPenaltyUpload}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Platform Penalty Excel</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleResetFilters}
              className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Filters</span>
            </button>
            <button
              type="button"
              onClick={() => onExportPenalties(filteredOrders)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Export</span>
            </button>
          </div>
        </div>

        {/* Row 1: Multi-select dropdown filters (Month, SKU, Warehouse, Portal Name, Dispute Status) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <SearchableSelect
            label="Order Month"
            multiple
            options={monthOptions}
            value={monthFilter}
            onChange={setMonthFilter}
            allLabel="All Months"
          />
          <SearchableSelect
            label="Internal SKU"
            multiple
            options={skuOptions}
            value={skuFilter}
            onChange={setSkuFilter}
            allLabel="All SKUs"
          />
          <SearchableSelect
            label="Warehouse"
            multiple
            options={whOptions}
            value={whFilter}
            onChange={setWhFilter}
            allLabel="All Warehouses"
          />
          <SearchableSelect
            label="Portal Name"
            multiple
            options={portalOptions}
            value={portalFilter}
            onChange={setPortalFilter}
            allLabel="All Portals"
          />
          <SearchableSelect
            label="Dispute / Audit Status"
            multiple
            options={disputeOptions}
            value={disputeFilter}
            onChange={setDisputeFilter}
            allLabel="All Audit Statuses"
          />
        </div>

        {/* Row 2: Value Ranges (Order Value, Penalty Value) & Date Ranges (PO Date, Close Date) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Order Value Range
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                step="any"
                value={orderValMin}
                onChange={(e) => setOrderValMin(e.target.value)}
                placeholder="Min"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <input
                type="number"
                step="any"
                value={orderValMax}
                onChange={(e) => setOrderValMax(e.target.value)}
                placeholder="Max"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Penalty Value Range
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                step="any"
                value={penaltyMin}
                onChange={(e) => setPenaltyMin(e.target.value)}
                placeholder="Min"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <input
                type="number"
                step="any"
                value={penaltyMax}
                onChange={(e) => setPenaltyMax(e.target.value)}
                placeholder="Max"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              PO Date (From – To)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                value={poDateFrom}
                onChange={(e) => setPoDateFrom(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <input
                type="date"
                value={poDateTo}
                onChange={(e) => setPoDateTo(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Close Date (From – To)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                value={closeDateFrom}
                onChange={(e) => setCloseDateFrom(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <input
                type="date"
                value={closeDateTo}
                onChange={(e) => setCloseDateTo(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Penalty Orders Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <TableScrollContainer>
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="sticky left-0 z-30 w-[56px] min-w-[56px] max-w-[56px] bg-slate-50 py-3 px-3">Sr.</th>
                <th className="sticky left-[56px] z-30 w-[155px] min-w-[155px] max-w-[155px] bg-slate-50 py-3 px-3">PO Number</th>
                <th className="sticky left-[211px] z-30 w-[135px] min-w-[135px] max-w-[135px] bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] py-3 px-3">SO #</th>
                <th className="py-3 px-3">Month</th>
                <th className="py-3 px-3">Portal Name</th>
                <th className="py-3 px-3">Internal SKU</th>
                <th className="py-3 px-3">WH</th>
                <th className="py-3 px-3">PO Date</th>
                <th className="py-3 px-3">Due Date</th>
                <th className="py-3 px-3">Close Date</th>
                <th className="py-3 px-3 text-right">Days Late</th>
                <th className="py-3 px-3 text-right">Order Value</th>
                <th className="py-3 px-3 text-right">Rate %</th>
                <th className="py-3 px-3 text-right">Calculated Penalty</th>
                <th className="py-3 px-3 text-right">Platform Penalty</th>
                <th className="py-3 px-3 text-right">Variance</th>
                <th className="py-3 px-3">Audit Status</th>
                <th className="py-3 px-3">Ref / Notes</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={19} className="py-12 text-center text-slate-400">
                    No penalized orders match your active filters.
                  </td>
                </tr>
              ) : (
                filteredOrders.map(o => {
                  const hasPlat = o.platformPenaltyAmount !== '' && o.platformPenaltyAmount !== undefined;
                  const variance = o.penaltyVariance;
                  return (
                    <tr key={o.id} className="group hover:bg-slate-50 transition-colors">
                      <td className="sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] bg-white group-hover:bg-slate-50 py-2.5 px-3 text-slate-500">{o.srNo}</td>
                      <td className="sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate bg-white group-hover:bg-slate-50 py-2.5 px-3 font-mono font-semibold text-indigo-700" title={o.poNumber}>{o.poNumber}</td>
                      <td className="sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate bg-white group-hover:bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-700" title={o.soNumber || ''}>{o.soNumber || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">{o.orderMonth || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">{o.portalName}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-800">{o.internalSku || '—'}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{o.assignedToWh || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">{o.poDate || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">{o.dueDate || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">{o.orderCloseDate || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-rose-600">{o.daysLate || 0} d</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-800">{o.orderValue ?? '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">{o.portalPenaltyPercent ?? 0}%</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">{o.penalty ?? 0}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        {hasPlat ? o.platformPenaltyAmount : '—'}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${
                        variance === '' || variance === undefined
                          ? 'text-slate-400'
                          : variance > 0
                          ? 'text-rose-600'
                          : variance < 0
                          ? 'text-amber-600'
                          : 'text-emerald-700'
                      }`}>
                        {variance === '' || variance === undefined ? '—' : variance > 0 ? `+${variance}` : variance}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          o.penaltyDisputeStatus === 'Matched' || o.penaltyDisputeStatus === 'Waived / Credited'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : o.penaltyDisputeStatus === 'Dispute Raised'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {o.penaltyDisputeStatus || 'Pending Review'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 max-w-[200px] truncate text-slate-600" title={o.penaltyNotes || ''}>
                        {o.platformPenaltyRef ? `${o.platformPenaltyRef} ` : ''}{o.penaltyNotes || (o.platformPenaltyRef ? '' : '—')}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onEditPenalty(o)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                          title={perms.update ? 'Audit Penalty / Notes' : 'View Penalty'}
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
