import React, { useState, useMemo } from 'react';
import {
  Warehouse,
  Upload,
  Download,
  Edit3,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Search
} from 'lucide-react';
import SearchableSelect from '../components/SearchableSelect';
import TableScrollContainer from '../components/TableScrollContainer';
import { getEffectivePermissions } from '../utils/permissions';
import { CLAIM_STATUS_OPTIONS, PHYSICAL_STATUS_OPTIONS } from '../utils/returnsCalc';
import { dedupeCaseInsensitive, matchesFilter } from '../utils/filterMatch';

export default function PhysicalReturnsView({
  returns = [],
  dropdowns = {},
  currentUser,
  roles,
  onInspectPhysicalReturn,
  onQuickUpdateClaimStatus,
  onOpenPhysicalUpload,
  onDownloadSampleCsv,
  onExportPhysicalReturns
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'physical_returns');

  // 'pending_qc', 'all_physical', 'claim_eligible', 'cancelled_log'
  const [subTab, setSubTab] = useState('all_physical');
  const [portalFilter, setPortalFilter] = useState([]);
  const [whFilter, setWhFilter] = useState([]);
  const [physStatusFilter, setPhysStatusFilter] = useState([]);
  const [claimStatusFilter, setClaimStatusFilter] = useState([]);
  const [searchText, setSearchText] = useState('');

  const portalOptions = useMemo(() => {
    const base = dropdowns?.portalName?.options || [];
    const fromRet = returns.map(r => r.portalName);
    return dedupeCaseInsensitive([...base, ...fromRet]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, returns]);

  const whOptions = useMemo(() => {
    const base = dropdowns?.assignedToWh?.options || ['CA', 'NJ', 'TX', 'FL'];
    const fromRet = returns.map(r => r.receivedWh);
    return dedupeCaseInsensitive([...base, ...fromRet]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, returns]);

  const filteredRows = useMemo(() => {
    return returns.filter(r => {
      if (subTab === 'all_physical' && r.returned !== 'Yes') return false;
      if (subTab === 'pending_qc') {
        if (r.returned !== 'Yes') return false;
        if (r.physicalStatus !== 'Awaiting Receipt' && r.physicalStatus !== 'Received - Pending QC') return false;
      }
      if (subTab === 'claim_eligible' && !r.claimEligible) return false;
      if (subTab === 'cancelled_log' && r.returned !== 'Cancelled') return false;

      if (!matchesFilter(portalFilter, r.portalName)) return false;
      if (!matchesFilter(whFilter, r.receivedWh)) return false;
      if (!matchesFilter(physStatusFilter, r.physicalStatus)) return false;
      if (!matchesFilter(claimStatusFilter, r.claimStatus)) return false;

      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const hay = [
          r.poNumber,
          r.rtvNumber,
          r.internalSku,
          r.physicalTrackingId,
          r.qcNotes,
          r.portalName
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [returns, subTab, portalFilter, whFilter, physStatusFilter, claimStatusFilter, searchText]);

  const stats = useMemo(() => {
    const physicalOnly = returns.filter(r => r.returned === 'Yes');
    const pendingUnits = physicalOnly
      .filter(r => r.physicalStatus === 'Awaiting Receipt' || r.physicalStatus === 'Received - Pending QC')
      .reduce((s, r) => s + (Number(r.returnQty) || 0), 0);
    const pendingCount = physicalOnly.filter(
      r => r.physicalStatus === 'Awaiting Receipt' || r.physicalStatus === 'Received - Pending QC'
    ).length;
    const totalGood = physicalOnly.reduce((s, r) => s + (Number(r.goodQty) || 0), 0);
    const totalBad = physicalOnly.reduce((s, r) => s + (Number(r.badQty) || 0), 0);
    const totalShort = physicalOnly.reduce((s, r) => s + (Number(r.shortQty) || 0), 0);
    const claimEligibleCount = returns.filter(r => r.claimEligible).length;
    const cancelledCount = returns.filter(r => r.returned === 'Cancelled').length;
    return { pendingUnits, pendingCount, totalGood, totalBad, totalShort, claimEligibleCount, cancelledCount };
  }, [returns]);

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Awaiting WH Verification
            </span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-700">{stats.pendingUnits}</span>
            <span className="text-xs text-slate-500">units ({stats.pendingCount} returns)</span>
          </div>
          <p className="text-[11px] text-slate-400">Hold claims until WH confirms receipt</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Verified Good Qty (Restocked)
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-700">{stats.totalGood}</div>
          <p className="text-[11px] text-slate-500">Sellable units — no claim required when 100% Good</p>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
              Bad / Damaged Qty
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-700">{stats.totalBad}</span>
            <span className="text-xs font-semibold text-rose-600">+ {stats.totalShort} short/missing</span>
          </div>
          <p className="text-[11px] text-rose-700">Routed automatically to Claim cycle</p>
        </div>

        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
              Claim-Eligible Returns
            </span>
            <ShieldCheck className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-900">{stats.claimEligibleCount}</span>
            <span className="text-xs text-slate-500">({stats.cancelledCount} cancelled skipped)</span>
          </div>
          <p className="text-[11px] text-indigo-700">Bad Qty, Short Receipt, or Regular Merch.</p>
        </div>
      </div>

      {/* Action Toolbar, Sub-tabs & Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('all_physical')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'all_physical' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All Physical Returns
            </button>
            <button
              type="button"
              onClick={() => setSubTab('pending_qc')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'pending_qc'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
              }`}
            >
              Awaiting WH QC ({stats.pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('claim_eligible')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'claim_eligible'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
              }`}
            >
              Bad / Short — Claim Eligible ({stats.claimEligibleCount})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('cancelled_log')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'cancelled_log' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Cancelled Log ({stats.cancelledCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDownloadSampleCsv}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Sample WH QC CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onExportPhysicalReturns(filteredRows)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Export Excel</span>
            </button>
            {perms.update && (
              <button
                type="button"
                onClick={onOpenPhysicalUpload}
                className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload WH QC Sheet</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative flex flex-col justify-end">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Search PO / RTV / Tracking
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="PO #, RTV #, SKU, Tracking..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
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
            label="Received WH"
            multiple
            options={whOptions}
            value={whFilter}
            onChange={setWhFilter}
            allLabel="All Warehouses"
          />
          <SearchableSelect
            label="Physical QC Status"
            multiple
            options={PHYSICAL_STATUS_OPTIONS}
            value={physStatusFilter}
            onChange={setPhysStatusFilter}
            allLabel="All QC Statuses"
          />
          <SearchableSelect
            label="Claim Status"
            multiple
            options={CLAIM_STATUS_OPTIONS}
            value={claimStatusFilter}
            onChange={setClaimStatusFilter}
            allLabel="All Claim Statuses"
          />
        </div>
      </div>

      {/* Physical Returns Table with Horizontal Slidebar */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <TableScrollContainer>
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="sticky left-0 z-30 w-[56px] min-w-[56px] max-w-[56px] bg-slate-50 py-3 px-3">Sr.</th>
                <th className="sticky left-[56px] z-30 w-[155px] min-w-[155px] max-w-[155px] bg-slate-50 py-3 px-3">PO Number</th>
                <th className="sticky left-[211px] z-30 w-[135px] min-w-[135px] max-w-[135px] bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] py-3 px-3">SO #</th>
                <th className="py-3 px-3">Portal</th>
                <th className="py-3 px-3">RTV / Source</th>
                <th className="py-3 px-3">SKU</th>
                <th className="py-3 px-3 text-right">RTV Qty</th>
                <th className="py-3 px-3">Physical QC Status</th>
                <th className="py-3 px-3">WH / Recv Date</th>
                <th className="py-3 px-3">Reverse Tracking #</th>
                <th className="py-3 px-3 text-right">Good Qty</th>
                <th className="py-3 px-3 text-right">Bad Qty</th>
                <th className="py-3 px-3 text-right">Short Qty</th>
                <th className="py-3 px-3">Claim Assessment</th>
                <th className="py-3 px-3 min-w-[175px]">Claim Status</th>
                <th className="py-3 px-3">QC Notes</th>
                <th className="py-3 px-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={17} className="py-12 text-center text-slate-400">
                    No physical return records match your current view or filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r, idx) => {
                  const rowTone =
                    r.badQty > 0 || r.shortQty > 0
                      ? 'bg-rose-50'
                      : r.physicalStatus === 'Inspected - All Good'
                      ? 'bg-emerald-50/40'
                      : 'bg-white';
                  const stickyCellBg =
                    r.badQty > 0 || r.shortQty > 0
                      ? 'bg-rose-50 group-hover:bg-rose-100'
                      : 'bg-white group-hover:bg-slate-50';
                  return (
                  <tr
                    key={r.id}
                    className={`group transition-colors ${rowTone} hover:bg-slate-50`}
                  >
                    <td className={`sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] py-2.5 px-3 text-slate-500 ${stickyCellBg}`}>{idx + 1}</td>
                    <td className={`sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate py-2.5 px-3 font-mono font-semibold text-indigo-700 ${stickyCellBg}`} title={r.poNumber || ''}>
                      <div className="truncate">{r.poNumber || '—'}</div>
                      {r.entryType === 'Regular Merchandise' && (
                        <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                          Regular Merch.
                        </span>
                      )}
                    </td>
                    <td className={`sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-700 ${stickyCellBg}`} title={r.soNumber || ''}>{r.soNumber || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-700">{r.portalName || '—'}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">
                      {r.rtvNumber || <span className="font-sans text-[11px] text-slate-400">{r.sourceChannel}</span>}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-800">{r.internalSku || '—'}</td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-800">{r.returnQty || 0}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          r.physicalStatus === 'Inspected - All Good'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.physicalStatus === 'Inspected - Bad Qty Found' || r.physicalStatus === 'Not Received (Carrier Loss)'
                            ? 'bg-rose-100 text-rose-800'
                            : r.physicalStatus === 'Inspected - Short / Missing'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {r.physicalStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      <div>{r.receivedWh || '—'}</div>
                      <div className="text-[10px] text-slate-400">{r.physicalReceivedDate || ''}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{r.physicalTrackingId || '—'}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{r.goodQty ?? 0}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-rose-700">{r.badQty ?? 0}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-amber-700">{r.shortQty ?? 0}</td>
                    <td className="py-2.5 px-3" title={r.claimReason}>
                      <span
                        className={`inline-flex rounded px-2 py-0.5 text-[10px] font-semibold ${
                          r.claimEligible
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : r.claimEligibilityLabel === 'No Claim Needed'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {r.claimEligibilityLabel}
                      </span>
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
                    <td className="py-2.5 px-3 max-w-[200px] truncate text-slate-600" title={r.qcNotes || ''}>
                      {r.qcNotes || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectPhysicalReturn(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>{perms.update ? 'Inspect QC' : 'View'}</span>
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
