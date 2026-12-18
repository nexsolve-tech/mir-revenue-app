import React, { useState, useMemo } from 'react';
import {
  Upload,
  Download,
  Edit3,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal
} from 'lucide-react';
import SearchableSelect from '../components/SearchableSelect';
import TableScrollContainer from '../components/TableScrollContainer';
import { getEffectivePermissions } from '../utils/permissions';
import { dedupeCaseInsensitive, matchesFilter, eqIgnoreCase } from '../utils/filterMatch';

export default function OrderFulfillmentView({
  orders,
  dropdowns = {},
  portalSettings = {},
  onSavePortalSettings,
  currentUser,
  roles,
  onEditFulfillment,
  onOpenUpload,
  onExportOrders
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'order_fulfillment');
  const isAdmin = currentUser?.role === 'admin';

  const [portalFilter, setPortalFilter] = useState([]);
  const [whFilter, setWhFilter] = useState([]);
  const [processorFilter, setProcessorFilter] = useState([]);
  const [monthFilter, setMonthFilter] = useState([]);
  const [statusFilter, setStatusFilter] = useState([]);
  const [expandedPOs, setExpandedPOs] = useState({});
  const [showPortalPenaltyPanel, setShowPortalPenaltyPanel] = useState(false);

  const isOrderBacklog = (o) => {
    const lines = Array.isArray(o.lineItems) ? o.lineItems : [];
    return Boolean(o.poBacklog) || Boolean(o.hasBacklog) || lines.some(l => Boolean(l.backlog));
  };

  const isMissingSoOrWh = (o) =>
    !String(o.soNumber || '').trim() || !String(o.assignedToWh || '').trim();

  const getFulfillmentStatus = (o) => {
    if (isOrderBacklog(o)) return 'Backlog';
    if (!o.orderCloseDate) return 'Pending Fulfillment';
    if (Number(o.penalty) > 0) return 'Late (Penalty Applied)';
    if (o.dueDate && o.orderCloseDate > o.dueDate) return 'Late (Penalty Exempt)';
    return 'Closed On Time';
  };

  const portalOptions = useMemo(() => {
    const base = dropdowns?.portalName?.options || [];
    const fromOrders = orders.map(o => o.portalName);
    return dedupeCaseInsensitive([...base, ...fromOrders]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, orders]);

  const whOptions = useMemo(() => {
    const base = dropdowns?.assignedToWh?.options || ['CA', 'NJ', 'TX', 'FL'];
    const fromOrders = orders.map(o => o.assignedToWh);
    return dedupeCaseInsensitive([...base, ...fromOrders]);
  }, [dropdowns, orders]);

  const processorOptions = useMemo(() => {
    const base = dropdowns?.processedBy?.options || [];
    const fromOrders = orders.map(o => o.processedBy);
    return dedupeCaseInsensitive([...base, ...fromOrders]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, orders]);

  const monthOptions = useMemo(() => {
    return dedupeCaseInsensitive(orders.map(o => o.orderMonth));
  }, [orders]);

  const statusOptions = useMemo(() => {
    const fromOrders = orders.map(getFulfillmentStatus);
    const hasMissingSo = orders.some(isMissingSoOrWh);
    return dedupeCaseInsensitive([
      'Pending Fulfillment',
      ...(hasMissingSo ? ['Missing SO# / WH'] : []),
      'Backlog',
      'Closed On Time',
      'Late (Penalty Exempt)',
      'Late (Penalty Applied)',
      ...fromOrders
    ]);
  }, [orders]);

  // First apply Portal / WH / Processor / Month filters so KPI cards always show complete, additive totals
  const baseOrders = useMemo(() => {
    return orders.filter(o => {
      if (!matchesFilter(portalFilter, o.portalName)) return false;
      if (!matchesFilter(whFilter, o.assignedToWh)) return false;
      if (!matchesFilter(processorFilter, o.processedBy)) return false;
      if (!matchesFilter(monthFilter, o.orderMonth)) return false;
      return true;
    });
  }, [orders, portalFilter, whFilter, processorFilter, monthFilter]);

  const filteredOrders = useMemo(() => {
    if (statusFilter.length === 0) return baseOrders;
    return baseOrders.filter(o => {
      if (statusFilter.includes('Missing SO# / WH') && isMissingSoOrWh(o)) return true;
      return matchesFilter(statusFilter, getFulfillmentStatus(o));
    });
  }, [baseOrders, statusFilter]);

  // Exact mutually-exclusive partition: pendingClose + backlogCount + closedOnTime + lateExempt + penaltyCount === total
  const stats = useMemo(() => {
    const total = baseOrders.length;
    let pendingClose = 0;
    let backlogCount = 0;
    let closedOnTime = 0;
    let lateExempt = 0;
    let penaltyCount = 0;
    let missingSoOrWh = 0;
    let totalPenaltyAmt = 0;

    baseOrders.forEach(o => {
      if (isMissingSoOrWh(o)) missingSoOrWh++;
      const st = getFulfillmentStatus(o);
      if (st === 'Backlog') backlogCount++;
      else if (st === 'Pending Fulfillment') pendingClose++;
      else if (st === 'Late (Penalty Applied)') {
        penaltyCount++;
        totalPenaltyAmt += Number(o.penalty) || 0;
      } else if (st === 'Late (Penalty Exempt)') lateExempt++;
      else closedOnTime++;
    });

    return {
      total,
      showingCount: filteredOrders.length,
      pendingClose,
      missingSoOrWh,
      backlogCount,
      closedOnTime,
      lateExempt,
      penaltyCount,
      totalPenaltyAmt: Number(totalPenaltyAmt.toFixed(2))
    };
  }, [baseOrders, filteredOrders]);

  const toggleStatusCard = (statusKey) => {
    setStatusFilter(prev =>
      prev.length === 1 && prev[0] === statusKey ? [] : [statusKey]
    );
  };

  const statusBadge = (status) => {
    if (status === 'Closed On Time') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'Late (Penalty Applied)') return 'bg-rose-50 text-rose-700 border-rose-200';
    if (status === 'Backlog') return 'bg-amber-50 text-amber-800 border-amber-200';
    if (status === 'Late (Penalty Exempt)') return 'bg-slate-100 text-slate-700 border-slate-200';
    return 'bg-sky-50 text-sky-700 border-sky-200';
  };

  return (
    <div className="space-y-5">
      {/* Dynamic Responsive 6-Card KPI Strip (all buckets sum strictly to Total POs) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter([])}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            statusFilter.length === 0
              ? 'border-slate-300 bg-white ring-1 ring-slate-200'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500">Total Booked POs</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            {statusFilter.length > 0 ? `Showing ${stats.showingCount} filtered • Show all` : 'Click any status card to filter'}
          </div>
        </button>

        <div
          className={`rounded-xl border px-4 py-3.5 transition-colors ${
            statusFilter.includes('Pending Fulfillment') || statusFilter.includes('Missing SO# / WH')
              ? 'border-sky-400 bg-sky-50/60'
              : 'border-slate-200 bg-white hover:border-sky-200'
          }`}
        >
          <button
            type="button"
            onClick={() => toggleStatusCard('Pending Fulfillment')}
            className="w-full text-left"
          >
            <div className="text-[11px] font-medium text-slate-500">Pending Close Date</div>
            <div className="mt-1 text-2xl font-bold text-sky-700">{stats.pendingClose}</div>
          </button>
          {stats.missingSoOrWh > 0 ? (
            <button
              type="button"
              onClick={() => toggleStatusCard('Missing SO# / WH')}
              className="mt-0.5 text-[10px] font-semibold text-amber-700 hover:underline text-left"
              title="Click to view POs missing Fishbowl SO# or WH"
            >
              {stats.missingSoOrWh} missing SO# / WH
            </button>
          ) : (
            <div className="mt-0.5 text-[10px] text-slate-400">All have Close Date &amp; SO#</div>
          )}
        </div>

        <button
          type="button"
          onClick={() => toggleStatusCard('Backlog')}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            statusFilter.includes('Backlog')
              ? 'border-amber-400 bg-amber-50/70'
              : 'border-slate-200 bg-white hover:border-amber-200'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500">Backlog POs</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{stats.backlogCount}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">Marked on Backlog</div>
        </button>

        <button
          type="button"
          onClick={() => toggleStatusCard('Closed On Time')}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            statusFilter.includes('Closed On Time')
              ? 'border-emerald-400 bg-emerald-50/70'
              : 'border-slate-200 bg-white hover:border-emerald-200'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500">Closed On Time</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{stats.closedOnTime}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">Close Date ≤ Due Date</div>
        </button>

        <button
          type="button"
          onClick={() => toggleStatusCard('Late (Penalty Exempt)')}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            statusFilter.includes('Late (Penalty Exempt)')
              ? 'border-slate-400 bg-slate-100/80'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500">Late (No Penalty)</div>
          <div className="mt-1 text-2xl font-bold text-slate-700">{stats.lateExempt}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">Late close • $0 penalty</div>
        </button>

        <button
          type="button"
          onClick={() => toggleStatusCard('Late (Penalty Applied)')}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            statusFilter.includes('Late (Penalty Applied)')
              ? 'border-rose-400 bg-rose-50/70'
              : 'border-slate-200 bg-white hover:border-rose-200'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500">Late Penalties</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">{stats.penaltyCount}</div>
          <div className="mt-0.5 text-[10px] text-rose-600 font-semibold">
            Total: ${stats.totalPenaltyAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </button>
      </div>

      {/* Controls & Multi-Select Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            Update POs manually or upload <span className="font-semibold text-slate-800">1 Fulfillment Excel/CSV</span> (or Fishbowl + Chub separately)
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(perms.create || perms.update) && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Fulfillment File</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowPortalPenaltyPanel(!showPortalPenaltyPanel)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  showPortalPenaltyPanel
                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Portal Penalty Rules (%)</span>
              </button>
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

        {/* Inline Admin Portal Penalty Switcher + % */}
        {isAdmin && showPortalPenaltyPanel && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Portal Master — Late Penalty Applicable (Yes / No), Penalty % & Effective Date
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {portalOptions.map(portal => {
                const entry = portalSettings?.[portal]
                  ? [portal, portalSettings[portal]]
                  : Object.entries(portalSettings || {}).find(([k]) => eqIgnoreCase(k, portal));
                const settingKey = entry ? entry[0] : portal;
                const curr = entry ? entry[1] : {};
                const enabled = Boolean(curr.penaltyApplicable);
                const pct = curr.penaltyPercent ?? (enabled ? 10 : 0);
                const effDate = curr.penaltyEffectiveDate || '';
                return (
                  <div
                    key={portal}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                      enabled ? 'border-rose-200 bg-rose-50/70' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <span className="font-medium text-slate-800 truncate">{portal}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onSavePortalSettings({
                            ...portalSettings,
                            [settingKey]: {
                              ...curr,
                              penaltyApplicable: !enabled,
                              penaltyPercent: !enabled ? (Number(pct) || 10) : 0,
                              penaltyEffectiveDate: !enabled ? effDate : ''
                            }
                          })
                        }
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          enabled ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {enabled ? 'Yes' : 'No'}
                      </button>
                      {enabled && (
                        <>
                          <div className="flex items-center rounded border border-rose-200 bg-white px-1.5 py-0.5">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.5"
                              value={pct}
                              onChange={(e) => {
                                const val = e.target.value === '' ? 0 : Number(e.target.value);
                                onSavePortalSettings({
                                  ...portalSettings,
                                  [settingKey]: { ...curr, penaltyApplicable: true, penaltyPercent: val }
                                });
                              }}
                              className="w-10 text-right text-[11px] font-semibold text-rose-700 focus:outline-none"
                            />
                            <span className="text-[10px] font-semibold text-rose-600 ml-0.5">%</span>
                          </div>
                          <input
                            type="date"
                            value={effDate}
                            onChange={(e) => {
                              onSavePortalSettings({
                                ...portalSettings,
                                [settingKey]: { ...curr, penaltyApplicable: true, penaltyEffectiveDate: e.target.value }
                              });
                            }}
                            title="Penalty Effective Date"
                            className="rounded border border-rose-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 focus:outline-none"
                          />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 5 Multi-Select Searchable Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          <SearchableSelect
            label="Portal Name"
            multiple
            options={portalOptions}
            value={portalFilter}
            onChange={setPortalFilter}
            allLabel="All Portals"
          />
          <SearchableSelect
            label="Assigned to (WH)"
            multiple
            options={whOptions}
            value={whFilter}
            onChange={setWhFilter}
            allLabel="All Warehouses"
          />
          <SearchableSelect
            label="Processed by"
            multiple
            options={processorOptions}
            value={processorFilter}
            onChange={setProcessorFilter}
            allLabel="All Processors"
          />
          <SearchableSelect
            label="Order Month"
            multiple
            options={monthOptions}
            value={monthFilter}
            onChange={setMonthFilter}
            allLabel="All Months"
          />
          <SearchableSelect
            label="Fulfillment Status"
            multiple
            options={statusOptions}
            value={statusFilter}
            onChange={setStatusFilter}
            allLabel="All Statuses"
          />
        </div>
      </div>

      {/* PO-Wise Fulfillment Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <TableScrollContainer>
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="sticky left-0 z-30 w-[56px] min-w-[56px] max-w-[56px] bg-slate-50 py-3 px-3">Sr.</th>
                <th className="sticky left-[56px] z-30 w-[155px] min-w-[155px] max-w-[155px] bg-slate-50 py-3 px-3">PO Number</th>
                <th className="sticky left-[211px] z-30 w-[135px] min-w-[135px] max-w-[135px] bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] py-3 px-3">SO #</th>
                <th className="py-3 px-3">Portal Name</th>
                <th className="py-3 px-3">PO Date</th>
                <th className="py-3 px-3">Due Date (+2 WD)</th>
                <th className="py-3 px-3">Order Close Date</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Assigned to (WH)</th>
                <th className="py-3 px-3">SO Tag</th>
                <th className="py-3 px-3">Processed by</th>
                <th className="py-3 px-3">Order Day</th>
                <th className="py-3 px-3">Order Due Day</th>
                <th className="py-3 px-3 text-right">Close within Days</th>
                <th className="py-3 px-3 text-right">Order Value</th>
                <th className="py-3 px-3 text-right">Penalty</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={17} className="py-12 text-center text-slate-400">
                    No POs match your fulfillment filters.
                  </td>
                </tr>
              ) : (
                filteredOrders.map(order => {
                  const status = getFulfillmentStatus(order);
                  const hasMulti = Array.isArray(order.lineItems) && order.lineItems.length > 1;
                  const isExpanded = Boolean(expandedPOs[order.id]);

                  return (
                    <React.Fragment key={order.id}>
                      <tr className="group hover:bg-slate-50 transition-colors">
                        <td className="sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] bg-white group-hover:bg-slate-50 py-2.5 px-3 text-slate-500">
                          <div className="flex items-center gap-1">
                            {hasMulti && (
                              <button
                                type="button"
                                onClick={() => setExpandedPOs(p => ({ ...p, [order.id]: !p[order.id] }))}
                                className="rounded p-0.5 hover:bg-slate-200"
                              >
                                {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              </button>
                            )}
                            <span>{order.srNo}</span>
                          </div>
                        </td>
                        <td className="sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate bg-white group-hover:bg-slate-50 py-2.5 px-3 font-mono font-semibold text-indigo-700" title={order.poNumber}>{order.poNumber}</td>
                        <td className="sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate bg-white group-hover:bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-800" title={order.soNumber || ''}>{order.soNumber || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-700">{order.portalName}</td>
                        <td className="py-2.5 px-3 text-slate-700">{order.poDate || '—'}</td>
                        <td className="py-2.5 px-3 font-medium text-indigo-700">{order.dueDate || '—'}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">{order.orderCloseDate || '—'}</td>
                        <td className="py-2.5 px-3">
                          <div className="inline-flex items-center gap-1.5">
                            <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadge(status)}`}>
                              {status}
                            </span>
                            {isMissingSoOrWh(order) && order.orderCloseDate && (
                              <span
                                className="inline-flex rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                                title="Order Close Date is recorded, but Fishbowl SO# or WH is still missing"
                              >
                                No SO#
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{order.assignedToWh || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-600">{order.soOrderTag || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-700">{order.processedBy || '—'}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">{order.orderDay || '—'}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">{order.orderDueDay || '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-800">
                          {order.closeWithinDays !== '' && order.closeWithinDays !== undefined ? order.closeWithinDays : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-800">
                          {order.orderValue !== '' && order.orderValue !== undefined ? order.orderValue : '—'}
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono font-bold ${Number(order.penalty) > 0 ? 'text-rose-600' : 'text-slate-600'}`}>
                          {order.penalty !== '' && order.penalty !== undefined ? order.penalty : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => onEditFulfillment(order)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                            title={perms.update ? 'Update Fulfillment / Split Backlog' : 'View Fulfillment'}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>

                      {hasMulti && isExpanded && order.lineItems.map((li, idx) => (
                        <tr key={li.id || idx} className="bg-slate-50 text-[11px]">
                          <td className="sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] bg-slate-50 py-2 px-3 pl-7 text-slate-400">{order.srNo}.{idx + 1}</td>
                          <td className="sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate bg-slate-50 py-2 px-3 font-mono text-slate-500">{order.poNumber}</td>
                          <td className="sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2 px-3 font-mono text-slate-700">{li.soNumber || order.soNumber || '—'}</td>
                          <td colSpan={3} className="py-2 px-3 font-mono font-semibold text-slate-800">
                            SKU: {li.internalSku} (Qty: {li.orderQty})
                            {li.backlog && (
                              <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                BACKLOG
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-700">{li.orderCloseDate || order.orderCloseDate || '—'}</td>
                          <td className="py-2 px-3" />
                          <td className="py-2 px-3 font-semibold text-slate-800">{li.assignedToWh || order.assignedToWh || '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{li.soOrderTag || order.soOrderTag || '—'}</td>
                          <td className="py-2 px-3 text-slate-700">{li.processedBy || order.processedBy || '—'}</td>
                          <td colSpan={6} />
                        </tr>
                      ))}
                    </React.Fragment>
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
