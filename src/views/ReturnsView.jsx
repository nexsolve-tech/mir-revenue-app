import React, { useState, useMemo } from 'react';
import {
  RotateCcw,
  Plus,
  Upload,
  Download,
  Edit3,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Layers,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Minus,
  Search
} from 'lucide-react';
import SearchableSelect from '../components/SearchableSelect';
import TableScrollContainer from '../components/TableScrollContainer';
import { getEffectivePermissions } from '../utils/permissions';
import { CLAIM_STATUS_OPTIONS } from '../utils/returnsCalc';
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

function buildMoMDelta(currentVal, prevVal, prevMonthLabel, invertGood = true) {
  if (!prevMonthLabel) return { text: 'No month baseline', tone: 'neutral', dir: 'flat' };
  if (prevVal === 0) return { text: `No data in ${prevMonthLabel}`, tone: 'neutral', dir: 'flat' };
  const pct = Math.round(((currentVal - prevVal) / prevVal) * 100);
  if (pct === 0) return { text: `Same as ${prevMonthLabel}`, tone: 'neutral', dir: 'flat' };
  const isHigher = pct > 0;
  const text = `${Math.abs(pct)}% ${isHigher ? 'higher' : 'lower'} than ${prevMonthLabel}`;
  const isPositive = invertGood ? !isHigher : isHigher;
  return { text, tone: isPositive ? 'positive' : 'negative', dir: isHigher ? 'up' : 'down' };
}

export default function ReturnsView({
  returns = [],
  orders = [],
  dropdowns = {},
  currentUser,
  roles,
  onAddReturn,
  onAddReturnForPo,
  onEditReturn,
  onDeleteReturn,
  onQuickUpdateClaimStatus,
  onOpenPhysicalQc,
  onOpenReturnsUpload,
  onDownloadSampleCsv,
  onExportReturns,
  onReconcileUnmatched
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'order_returns');

  // 'ledger' (all RTV/email lines), 'po_grouped' (multi-RTV grouped per PO), 'regular_merchandise' (unmatched POs)
  const [subTab, setSubTab] = useState('ledger');
  const [expandedPOs, setExpandedPOs] = useState({});

  const [portalFilter, setPortalFilter] = useState([]);
  const [returnedFilter, setReturnedFilter] = useState([]);
  const [fpFilter, setFpFilter] = useState([]);
  const [classFilter, setClassFilter] = useState([]);
  const [exceptionFilter, setExceptionFilter] = useState([]);
  const [monthFilter, setMonthFilter] = useState([]);
  const [rtvFilter, setRtvFilter] = useState([]);
  const [searchText, setSearchText] = useState('');

  const portalOptions = useMemo(() => {
    const base = dropdowns?.portalName?.options || [];
    const fromRet = returns.map(r => r.portalName);
    return dedupeCaseInsensitive([...base, ...fromRet]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, returns]);

  const monthOptions = useMemo(() => {
    const raw = dedupeCaseInsensitive(returns.map(r => r.orderMonth));
    return raw.sort((a, b) => {
      const ia = parseMmmYyIndex(a);
      const ib = parseMmmYyIndex(b);
      if (ia === null || ib === null) return a.localeCompare(b);
      return ib - ia;
    });
  }, [returns]);

  const rtvOptions = useMemo(() => {
    return dedupeCaseInsensitive(returns.map(r => r.rtvNumber)).sort((a, b) => a.localeCompare(b));
  }, [returns]);

  const applyNonMonthFilters = (list) => {
    return list.filter(r => {
      if (!matchesFilter(portalFilter, r.portalName)) return false;
      if (!matchesFilter(returnedFilter, r.returned)) return false;
      if (!matchesFilter(fpFilter, r.fullOrPartial)) return false;
      if (!matchesFilter(classFilter, r.entryType)) return false;
      if (!matchesFilter(rtvFilter, r.rtvNumber)) return false;
      if (exceptionFilter.length > 0) {
        const matchesExc = exceptionFilter.some(flag => {
          if (flag === 'Over-Return (> PO Qty)') return Boolean(r.isOverReturn);
          if (flag === 'Regular Merchandise') return r.entryType === 'Regular Merchandise';
          if (flag === 'No RTV Doc (Email)') return !r.rtvNumber;
          if (flag === 'Claim Eligible (Bad / Short)') return Boolean(r.claimEligible);
          return false;
        });
        if (!matchesExc) return false;
      }
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const hay = [
          r.poNumber,
          r.soNumber,
          r.rtvNumber,
          r.internalSku,
          r.comments,
          r.portalName,
          r.claimRef
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  };

  const filteredReturns = useMemo(() => {
    return applyNonMonthFilters(returns).filter(r => {
      if (monthFilter.length > 0 && !monthFilter.includes(r.orderMonth)) return false;
      if (subTab === 'regular_merchandise' && r.entryType !== 'Regular Merchandise') return false;
      return true;
    });
  }, [
    returns,
    portalFilter,
    returnedFilter,
    fpFilter,
    classFilter,
    exceptionFilter,
    rtvFilter,
    searchText,
    monthFilter,
    subTab
  ]);

  const kpiStats = useMemo(() => {
    const basePool = applyNonMonthFilters(returns);
    const activeMonths =
      monthFilter.length > 0
        ? [...monthFilter].sort((a, b) => (parseMmmYyIndex(b) || 0) - (parseMmmYyIndex(a) || 0))
        : monthOptions;

    const currentMonth = activeMonths[0] || '';
    let prevMonth = '';
    if (currentMonth) {
      const idx = parseMmmYyIndex(currentMonth);
      if (idx !== null) prevMonth = indexToMmmYy(idx - 1);
    }

    const currList = monthFilter.length > 0 ? filteredReturns : currentMonth ? basePool.filter(r => r.orderMonth === currentMonth) : filteredReturns;
    const prevList = prevMonth ? basePool.filter(r => r.orderMonth === prevMonth) : [];

    const summarize = (arr) => {
      const totalEntries = arr.length;
      const totalUnits = arr.reduce((s, r) => s + (Number(r.returnQty) || 0), 0);
      const cancelledEntries = arr.filter(r => r.returned === 'Cancelled').length;
      const cancelledUnits = arr.filter(r => r.returned === 'Cancelled').reduce((s, r) => s + (Number(r.returnQty) || 0), 0);
      const totalCost = arr.reduce((s, r) => s + (Number(r.extendedReturnCost) || 0), 0);
      const regMerchCount = arr.filter(r => r.entryType === 'Regular Merchandise').length;
      const regMerchCost = arr
        .filter(r => r.entryType === 'Regular Merchandise')
        .reduce((s, r) => s + (Number(r.extendedReturnCost) || 0), 0);
      const overReturnCount = arr.filter(r => r.isOverReturn).length;
      return {
        totalEntries,
        totalUnits,
        cancelledEntries,
        cancelledUnits,
        totalCost,
        regMerchCount,
        regMerchCost,
        overReturnCount
      };
    };

    const allAgg = summarize(filteredReturns);
    const currAgg = summarize(currList);
    const prevAgg = summarize(prevList);

    return {
      ...allAgg,
      currLabel: monthFilter.length === 1 ? currentMonth : 'Current Month',
      prevLabel: prevMonth,
      deltaUnits: buildMoMDelta(currAgg.totalUnits, prevAgg.totalUnits, prevMonth, true),
      deltaCancelled: buildMoMDelta(currAgg.cancelledUnits, prevAgg.cancelledUnits, prevMonth, true),
      deltaCost: buildMoMDelta(currAgg.totalCost, prevAgg.totalCost, prevMonth, true),
      deltaRegMerch: buildMoMDelta(currAgg.regMerchCost, prevAgg.regMerchCost, prevMonth, true)
    };
  }, [returns, filteredReturns, monthFilter, monthOptions, portalFilter, returnedFilter, fpFilter, classFilter, exceptionFilter, rtvFilter, searchText]);

  const poGroupedRows = useMemo(() => {
    const groups = new Map();
    const orderLookup = new Map(orders.map(o => [o.id, o]));

    filteredReturns.forEach(r => {
      const key = r.matchedOrderId || `UNMATCHED::${r.poNumber || r.id}`;
      if (!groups.has(key)) {
        const ord = r.matchedOrderId ? orderLookup.get(r.matchedOrderId) : null;
        groups.set(key, {
          key,
          matchedOrder: ord,
          entryType: r.entryType,
          poNumber: r.poNumber || '—',
          soNumber: r.soNumber || ord?.soNumber || '',
          portalName: r.portalName || ord?.portalName || '',
          poQty: ord ? Number(ord.orderQty) || 0 : 0,
          entries: []
        });
      }
      groups.get(key).entries.push(r);
    });

    return Array.from(groups.values()).map(g => {
      const totalReturnQty = g.entries.reduce((s, e) => s + (Number(e.returnQty) || 0), 0);
      const totalExtCost = g.entries.reduce((s, e) => s + (Number(e.extendedReturnCost) || 0), 0);
      const uniqueRtvs = Array.from(new Set(g.entries.map(e => e.rtvNumber).filter(Boolean)));
      const hasOverReturn = g.entries.some(e => e.isOverReturn) || (g.poQty > 0 && totalReturnQty > g.poQty);
      const excessQty = g.poQty > 0 && totalReturnQty > g.poQty ? totalReturnQty - g.poQty : 0;
      const returnedStatuses = Array.from(new Set(g.entries.map(e => e.returned).filter(Boolean)));
      return {
        ...g,
        totalReturnQty,
        totalExtCost,
        uniqueRtvs,
        hasOverReturn,
        excessQty,
        returnedSummary: returnedStatuses.join(' / ') || 'Yes'
      };
    });
  }, [filteredReturns, orders]);

  const regularMerchandiseTotalCount = useMemo(
    () => returns.filter(r => r.entryType === 'Regular Merchandise').length,
    [returns]
  );

  const renderDeltaBadge = (delta) => {
    const toneCls =
      delta.tone === 'positive'
        ? 'text-emerald-700 bg-emerald-50'
        : delta.tone === 'negative'
        ? 'text-rose-700 bg-rose-50'
        : 'text-slate-500 bg-slate-100';
    return (
      <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${toneCls}`}>
        {delta.dir === 'up' && <TrendingUp className="h-3 w-3" />}
        {delta.dir === 'down' && <TrendingDown className="h-3 w-3" />}
        {delta.dir === 'flat' && <Minus className="h-3 w-3" />}
        <span>{delta.text}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards with MoM Comparison */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Returns & Cancellations
            </span>
            <RotateCcw className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">{kpiStats.totalUnits}</span>
            <span className="text-xs font-medium text-slate-500">units ({kpiStats.totalEntries} lines)</span>
          </div>
          <div>{renderDeltaBadge(kpiStats.deltaUnits)}</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Cancelled Orders
            </span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-700">{kpiStats.cancelledUnits}</span>
            <span className="text-xs font-medium text-slate-500">units ({kpiStats.cancelledEntries} lines)</span>
          </div>
          <div>{renderDeltaBadge(kpiStats.deltaCancelled)}</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Extended Return Cost
            </span>
            <span className="text-xs font-bold text-rose-600">$</span>
          </div>
          <div className="text-2xl font-bold text-rose-700">
            ${kpiStats.totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div>{renderDeltaBadge(kpiStats.deltaCost)}</div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
              Regular Merch. & Over-Return
            </span>
            <FileWarning className="h-4 w-4 text-amber-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-900">{kpiStats.regMerchCount}</span>
            <span className="text-xs font-semibold text-amber-700">
              Unmatched (${kpiStats.regMerchCost.toFixed(2)}) • {kpiStats.overReturnCount} Over-Ret
            </span>
          </div>
          <div>{renderDeltaBadge(kpiStats.deltaRegMerch)}</div>
        </div>
      </div>

      {/* Toolbar (No Duplicate Title Header), Sub-Tabs & Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('ledger')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'ledger' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All Entries ({returns.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('po_grouped')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'po_grouped' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>PO Summary (Multi-RTV)</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('regular_merchandise')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'regular_merchandise'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
              }`}
            >
              <FileWarning className="h-3.5 w-3.5" />
              <span>Regular Merchandise / Claim Queue ({regularMerchandiseTotalCount})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDownloadSampleCsv}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Sample CSV</span>
            </button>

            <button
              type="button"
              onClick={() => onExportReturns(filteredReturns)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Export</span>
            </button>

            {perms.update && (
              <button
                type="button"
                onClick={onReconcileUnmatched}
                className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                title="Re-scan unmatched Regular Merchandise rows against newly booked POs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-Match POs</span>
              </button>
            )}

            {perms.create && (
              <>
                <button
                  type="button"
                  onClick={onOpenReturnsUpload}
                  className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload RTV / Email</span>
                </button>

                <button
                  type="button"
                  onClick={onAddReturn}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Return / Cancel</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          <div className="col-span-2 sm:col-span-2 lg:col-span-1 flex flex-col justify-end">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Search
            </label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="PO, RTV, SKU..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          <SearchableSelect
            label="Portal Name"
            multiple
            options={portalOptions}
            value={portalFilter}
            onChange={setPortalFilter}
            allLabel="All Portals"
          />
          <SearchableSelect
            label="Returned?"
            multiple
            options={['Yes', 'Cancelled']}
            value={returnedFilter}
            onChange={setReturnedFilter}
            allLabel="All"
          />
          <SearchableSelect
            label="F or P"
            multiple
            options={['Full', 'Partial']}
            value={fpFilter}
            onChange={setFpFilter}
            allLabel="Full & Partial"
          />
          <SearchableSelect
            label="Classification"
            multiple
            options={['Matched PO', 'Regular Merchandise']}
            value={classFilter}
            onChange={setClassFilter}
            allLabel="All Entries"
          />
          <SearchableSelect
            label="Audit Flag"
            multiple
            options={[
              'Over-Return (> PO Qty)',
              'Regular Merchandise',
              'No RTV Doc (Email)',
              'Claim Eligible (Bad / Short)'
            ]}
            value={exceptionFilter}
            onChange={setExceptionFilter}
            allLabel="All Flags"
          />
          <SearchableSelect
            label="Month"
            multiple
            options={monthOptions}
            value={monthFilter}
            onChange={setMonthFilter}
            allLabel="All Months"
          />
          <SearchableSelect
            label="RTV #"
            multiple
            options={rtvOptions}
            value={rtvFilter}
            onChange={setRtvFilter}
            allLabel="All RTVs"
          />
        </div>
      </div>

      {/* Main Data Table with Prominent Top & Bottom Horizontal Slidebar */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <TableScrollContainer>
          {subTab === 'po_grouped' ? (
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="sticky left-0 z-30 w-[170px] min-w-[170px] max-w-[170px] bg-slate-50 py-3 px-3">PO Number</th>
                  <th className="sticky left-[170px] z-30 w-[135px] min-w-[135px] max-w-[135px] bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] py-3 px-3">SO #</th>
                  <th className="py-3 px-3">Classification</th>
                  <th className="py-3 px-3">Portal Name</th>
                  <th className="py-3 px-3">Returned?</th>
                  <th className="py-3 px-3">RTV Documents</th>
                  <th className="py-3 px-3 text-right">PO Qty</th>
                  <th className="py-3 px-3 text-right">Total Ret. Qty</th>
                  <th className="py-3 px-3">Audit Check</th>
                  <th className="py-3 px-3 text-right">Total Ext. Cost</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {poGroupedRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-12 text-center text-slate-400">
                      No PO return groups match your filters.
                    </td>
                  </tr>
                ) : (
                  poGroupedRows.map(g => {
                    const isExpanded = Boolean(expandedPOs[g.key]);
                    const stickyGrpBg = g.hasOverReturn ? 'bg-rose-50 group-hover:bg-rose-100' : 'bg-white group-hover:bg-slate-50';
                    return (
                      <React.Fragment key={g.key}>
                        <tr className={`group ${g.hasOverReturn ? 'bg-rose-50 hover:bg-rose-100' : 'bg-white hover:bg-slate-50'}`}>
                          <td className={`sticky left-0 z-10 w-[170px] min-w-[170px] max-w-[170px] truncate py-2.5 px-3 font-mono font-bold text-indigo-700 ${stickyGrpBg}`} title={g.poNumber}>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setExpandedPOs(p => ({ ...p, [g.key]: !p[g.key] }))}
                                className="rounded p-0.5 hover:bg-slate-200 text-slate-500 shrink-0"
                              >
                                {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              </button>
                              <span className="truncate">{g.poNumber}</span>
                            </div>
                          </td>
                          <td className={`sticky left-[170px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-700 ${stickyGrpBg}`} title={g.soNumber || ''}>
                            {g.soNumber || '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                g.entryType === 'Matched PO'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {g.entryType}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{g.portalName || '—'}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800">{g.returnedSummary}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {g.uniqueRtvs.length > 0 ? (
                              <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                {g.entries.length} line(s) • {g.uniqueRtvs.join(', ')}
                              </span>
                            ) : (
                              <span className="text-slate-400">No RTV (Email / Manual)</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600">{g.poQty || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900">{g.totalReturnQty}</td>
                          <td className="py-2.5 px-3">
                            {g.hasOverReturn ? (
                              <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                <AlertTriangle className="h-3 w-3" />
                                Over-Return (+{g.excessQty})
                              </span>
                            ) : g.entryType === 'Regular Merchandise' ? (
                              <span className="text-[11px] font-semibold text-amber-700">Needs Claim / PO Link</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" /> Within PO Qty
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-rose-700">
                            ${g.totalExtCost.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {perms.create && g.matchedOrder && (
                              <button
                                type="button"
                                onClick={() => onAddReturnForPo(g.matchedOrder)}
                                className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                              >
                                + Add RTV
                              </button>
                            )}
                          </td>
                        </tr>

                        {isExpanded &&
                          g.entries.map((e, idx) => (
                            <tr key={e.id} className="bg-slate-50 text-[11px]">
                              <td className="sticky left-0 z-10 w-[170px] min-w-[170px] max-w-[170px] bg-slate-50 py-2 px-3 pl-9 font-mono text-slate-500">#{idx + 1} • {g.poNumber}</td>
                              <td className="sticky left-[170px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2 px-3 font-mono text-slate-400">{e.soNumber || '—'}</td>
                              <td className="py-2 px-3 text-slate-500">{e.sourceChannel}</td>
                              <td className="py-2 px-3 font-mono text-slate-800">{e.internalSku || '—'}</td>
                              <td className="py-2 px-3 font-semibold">{e.returned}</td>
                              <td className="py-2 px-3 font-mono text-slate-700">
                                {e.rtvNumber || '—'} {e.rtvDate ? `(${e.rtvDate})` : ''}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-400">{e.poQty || '—'}</td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-800">{e.returnQty}</td>
                              <td className="py-2 px-3">{e.fullOrPartial}</td>
                              <td className="py-2 px-3 text-right font-semibold">${Number(e.extendedReturnCost || 0).toFixed(2)}</td>
                              <td className="py-2 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => onEditReturn(e)}
                                  className="rounded p-1 text-slate-500 hover:bg-indigo-100 hover:text-indigo-700"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="sticky left-0 z-30 w-[56px] min-w-[56px] max-w-[56px] bg-slate-50 py-3 px-3">Sr.</th>
                  <th className="sticky left-[56px] z-30 w-[155px] min-w-[155px] max-w-[155px] bg-slate-50 py-3 px-3">PO Number</th>
                  <th className="sticky left-[211px] z-30 w-[135px] min-w-[135px] max-w-[135px] bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] py-3 px-3">SO #</th>
                  <th className="py-3 px-3">Classification</th>
                  <th className="py-3 px-3">Portal Name</th>
                  <th className="py-3 px-3">Returned?</th>
                  <th className="py-3 px-3">RTV Date</th>
                  <th className="py-3 px-3">RTV</th>
                  <th className="py-3 px-3">SKU</th>
                  <th className="py-3 px-3 text-right">PO Qty</th>
                  <th className="py-3 px-3 text-right">Return Qty</th>
                  <th className="py-3 px-3">F or P</th>
                  <th className="py-3 px-3 text-right">EXTENDED RETURN COST</th>
                  <th className="py-3 px-3">WH Physical QC (Good / Bad)</th>
                  <th className="py-3 px-3 min-w-[180px]">Claim Status</th>
                  <th className="py-3 px-3">Comments</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReturns.length === 0 ? (
                  <tr>
                    <td colSpan={17} className="py-12 text-center text-slate-400">
                      {subTab === 'regular_merchandise'
                        ? 'No unmatched Regular Merchandise entries right now.'
                        : 'No returns or cancellations match your filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredReturns.map((r, idx) => {
                    const stickyRowBg = r.isOverReturn
                      ? 'bg-rose-50 group-hover:bg-rose-100'
                      : r.entryType === 'Regular Merchandise'
                      ? 'bg-amber-50 group-hover:bg-amber-100'
                      : 'bg-white group-hover:bg-slate-50';
                    return (
                    <tr
                      key={r.id}
                      className={`group ${
                        r.isOverReturn
                          ? 'bg-rose-50 hover:bg-rose-100'
                          : r.entryType === 'Regular Merchandise'
                          ? 'bg-amber-50/40 hover:bg-amber-50'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <td className={`sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] py-2.5 px-3 text-slate-500 ${stickyRowBg}`}>{idx + 1}</td>
                      <td className={`sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate py-2.5 px-3 font-mono font-semibold text-indigo-700 ${stickyRowBg}`} title={r.poNumber || ''}>
                        {r.poNumber || '—'}
                      </td>
                      <td className={`sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-700 ${stickyRowBg}`} title={r.soNumber || ''}>
                        {r.soNumber || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                            r.entryType === 'Matched PO'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {r.entryType}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{r.portalName || '—'}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            r.returned === 'Cancelled'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-rose-200 bg-rose-50 text-rose-700'
                          }`}
                        >
                          {r.returned}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{r.rtvDate || '—'}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-800">
                        {r.rtvNumber || <span className="text-[11px] text-slate-400">Email / No RTV</span>}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-800">{r.internalSku || '—'}</td>
                      <td className="py-2.5 px-3 text-right text-slate-500">{r.poQty || '—'}</td>
                      <td className="py-2.5 px-3 text-right">
                        <span className="font-bold text-slate-900">{r.returnQty}</span>
                        {r.isOverReturn && (
                          <div className="text-[10px] font-bold text-rose-600">
                            Over (+{r.excessQty})
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold ${
                            r.fullOrPartial === 'Full'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {r.fullOrPartial === 'Full' ? 'F (Full)' : 'P (Partial)'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                        ${Number(r.extendedReturnCost || 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3">
                        {r.returned === 'Cancelled' ? (
                          <span className="text-[11px] text-slate-400">N/A (Cancelled)</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenPhysicalQc && onOpenPhysicalQc(r)}
                            className="text-left group"
                            title={r.claimReason || 'Click to open WH Physical QC'}
                          >
                            <div className="text-[11px] font-semibold text-slate-700 group-hover:text-indigo-700 group-hover:underline">
                              {r.physicalStatus}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              <span className="text-emerald-700 font-semibold">Good: {r.goodQty ?? 0}</span>
                              {' • '}
                              <span className={r.badQty > 0 ? 'text-rose-700 font-bold' : 'text-slate-500'}>
                                Bad: {r.badQty ?? 0}
                              </span>
                              {r.shortQty > 0 && (
                                <span className="text-amber-700 font-bold"> • Short: {r.shortQty}</span>
                              )}
                            </div>
                          </button>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <SearchableSelect
                          compact
                          disabled={!perms.update}
                          multiple={false}
                          allowAll={false}
                          options={CLAIM_STATUS_OPTIONS}
                          value={r.claimStatus || 'Awaiting WH QC'}
                          onChange={(val) => onQuickUpdateClaimStatus(r.id, val)}
                        />
                      </td>
                      <td className="py-2.5 px-3 max-w-[200px] truncate text-slate-600" title={r.comments || ''}>
                        {r.comments || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditReturn(r)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                            title={perms.update ? 'Edit / Link to PO or Claim' : 'View Details'}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {perms.delete && (
                            <button
                              type="button"
                              onClick={() => onDeleteReturn(r.id)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Delete entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </TableScrollContainer>
      </div>
    </div>
  );
}
