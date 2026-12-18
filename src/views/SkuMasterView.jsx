import React, { useState, useMemo } from 'react';
import {
  Plus,
  Upload,
  Download,
  Edit3,
  Trash2,
  Search,
  ChevronDown,
  ChevronRight,
  FileDown,
  Layers
} from 'lucide-react';
import SearchableSelect from '../components/SearchableSelect';
import TableScrollContainer from '../components/TableScrollContainer';
import { getEffectivePermissions } from '../utils/permissions';
import { dedupeCaseInsensitive, matchesFilter, eqIgnoreCase } from '../utils/filterMatch';

export default function SkuMasterView({
  mirSkus = [],
  portalListings = [],
  joinedSkus = [],
  dropdowns,
  customFields = [],
  currentUser,
  roles,
  onAddMirSku,
  onEditMirSku,
  onDeleteMirSku,
  onAddListing,
  onEditListing,
  onDeleteListing,
  onOpenBulkUpload,
  onDownloadSampleCsv,
  onExportSkus
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'sku_master');

  const [viewMode, setViewMode] = useState('grouped'); // 'grouped' (by MIR SKU) | 'flat' (all Portal Apollo listings)
  const [expandedMirIds, setExpandedMirIds] = useState({ 'MIR-1001': true, 'MIR-1002': true });

  const [portalFilter, setPortalFilter] = useState([]);
  const [typeFilter, setTypeFilter] = useState([]);
  const [statusFilter, setStatusFilter] = useState([]);
  const [uomFilter, setUomFilter] = useState([]);
  const [baseProductFilter, setBaseProductFilter] = useState([]);
  const [skuSearch, setSkuSearch] = useState('');

  const skuCustomFields = customFields.filter(f => f.section === 'sku_master');

  const portalOptions = useMemo(() => {
    return dedupeCaseInsensitive([
      ...(dropdowns?.portalName?.options || []),
      ...portalListings.map(l => l.portalName)
    ]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, portalListings]);

  const typeOptions = useMemo(() => {
    return dedupeCaseInsensitive([
      ...(dropdowns?.skuType?.options || []),
      ...mirSkus.map(s => s.type)
    ]);
  }, [dropdowns, mirSkus]);

  const statusOptions = useMemo(() => {
    return dedupeCaseInsensitive([
      ...(dropdowns?.skuStatus?.options || []),
      ...portalListings.map(l => l.skuStatus)
    ]);
  }, [dropdowns, portalListings]);

  const uomOptions = useMemo(() => {
    return dedupeCaseInsensitive([
      ...(dropdowns?.uom?.options || []),
      ...mirSkus.map(s => s.uom)
    ]);
  }, [dropdowns, mirSkus]);

  const baseProductOptions = useMemo(() => {
    return dedupeCaseInsensitive(
      mirSkus.map(m => m.baseProductCode || m.mirSkuCode)
    ).sort((a, b) => a.localeCompare(b));
  }, [mirSkus]);

  // Flat listings filtered
  const filteredJoined = useMemo(() => {
    return joinedSkus.filter(s => {
      if (!matchesFilter(portalFilter, s.portalName)) return false;
      if (!matchesFilter(typeFilter, s.type)) return false;
      if (!matchesFilter(statusFilter, s.skuStatus)) return false;
      if (!matchesFilter(uomFilter, s.uom)) return false;
      if (!matchesFilter(baseProductFilter, s.baseProductCode || s.mirSkuCode)) return false;
      if (skuSearch.trim()) {
        const q = skuSearch.toLowerCase();
        const hay = `${s.mirSkuCode} ${s.baseProductCode} ${s.apolloSkuCode} ${s.skuDescription} ${s.portalName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [joinedSkus, portalFilter, typeFilter, statusFilter, uomFilter, baseProductFilter, skuSearch]);

  // Grouped MIR SKUs with their filtered child Portal Apollo Listings
  const groupedMirRows = useMemo(() => {
    return mirSkus
      .map(mir => {
        const mirCodeLow = String(mir.mirSkuCode || '').trim().toLowerCase();
        const children = portalListings.filter(l => {
          if (String(l.mirSkuCode || '').trim().toLowerCase() !== mirCodeLow) return false;
          if (!matchesFilter(portalFilter, l.portalName)) return false;
          if (!matchesFilter(statusFilter, l.skuStatus)) return false;
          return true;
        });

        const baseCode = mir.baseProductCode || mir.mirSkuCode;
        if (!matchesFilter(typeFilter, mir.type)) return null;
        if (!matchesFilter(uomFilter, mir.uom)) return null;
        if (!matchesFilter(baseProductFilter, baseCode)) return null;

        if ((portalFilter.length > 0 || statusFilter.length > 0) && children.length === 0) return null;

        if (skuSearch.trim()) {
          const q = skuSearch.toLowerCase();
          const mirHay = `${mir.mirSkuCode} ${baseCode} ${mir.skuDescription}`.toLowerCase();
          const childMatches = children.some(c =>
            `${c.apolloSkuCode} ${c.portalName}`.toLowerCase().includes(q)
          );
          if (!mirHay.includes(q) && !childMatches) return null;
        }

        return { mir, children };
      })
      .filter(Boolean);
  }, [mirSkus, portalListings, portalFilter, typeFilter, statusFilter, uomFilter, baseProductFilter, skuSearch]);

  const counts = useMemo(() => ({
    mirCount: groupedMirRows.length,
    listingCount: filteredJoined.length,
    actual: groupedMirRows.filter(r => eqIgnoreCase(r.mir.type, 'Actual')).length,
    sample: groupedMirRows.filter(r => eqIgnoreCase(r.mir.type, 'Sample')).length,
    pallet: groupedMirRows.filter(r => eqIgnoreCase(r.mir.type, 'Pallet')).length
  }), [groupedMirRows, filteredJoined]);

  const statusBadge = (status) => {
    if (status === 'Live') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'Discontinued with Stock') return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-rose-50 text-rose-700 border-rose-200';
  };

  const typeBadge = (type) => {
    if (type === 'Sample') return 'bg-violet-50 text-violet-700 border-violet-200';
    if (type === 'Pallet') return 'bg-sky-50 text-sky-700 border-sky-200';
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  return (
    <div className="space-y-5">
      {/* Dynamic Responsive KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">MIR Master SKUs (Level 1)</div>
          <div className="mt-1 text-xl font-bold text-slate-900">{counts.mirCount}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">Physical products & variants</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Portal Apollo SKUs (Level 2)</div>
          <div className="mt-1 text-xl font-bold text-indigo-700">{counts.listingCount}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">Portal-specific mappings</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Actual MIR SKUs</div>
          <div className="mt-1 text-xl font-bold text-slate-900">{counts.actual}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">Standard sellable items</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Sample MIR SKUs</div>
          <div className="mt-1 text-xl font-bold text-violet-600">{counts.sample}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">Swatches & sample SKUs</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Pallet MIR SKUs</div>
          <div className="mt-1 text-xl font-bold text-sky-600">{counts.pallet}</div>
          <div className="mt-0.5 text-[10px] text-slate-400">Full pallet SKUs</div>
        </div>
      </div>

      {/* Action & Multi-Select Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* View Mode Toggle */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  viewMode === 'grouped' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Grouped by MIR SKU
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  viewMode === 'flat' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                All Portal / Apollo Listings
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Search MIR, Base, Apollo SKU..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {perms.create && (
              <>
                <button
                  type="button"
                  onClick={onAddMirSku}
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add MIR SKU</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddListing(null)}
                  className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Portal Apollo SKU</span>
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
              onClick={onDownloadSampleCsv}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
              title="Download standard CSV template for SKU Master uploads"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Download Sample CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onExportSkus(filteredJoined)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Export</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          <SearchableSelect
            label="Base Product Family"
            multiple
            options={baseProductOptions}
            value={baseProductFilter}
            onChange={setBaseProductFilter}
            allLabel="All Base Products"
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
            label="Type"
            multiple
            options={typeOptions}
            value={typeFilter}
            onChange={setTypeFilter}
            allLabel="All Types"
          />
          <SearchableSelect
            label="SKU Status"
            multiple
            options={statusOptions}
            value={statusFilter}
            onChange={setStatusFilter}
            allLabel="All Statuses"
          />
          <SearchableSelect
            label="UOM"
            multiple
            options={uomOptions}
            value={uomFilter}
            onChange={setUomFilter}
            allLabel="All UOMs"
          />
        </div>
      </div>

      {/* VIEW 1: GROUPED BY MIR SKU (Level 1 Parent -> Level 2 Portal Apollo Children) */}
      {viewMode === 'grouped' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <TableScrollContainer>
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4">MIR SKU Code</th>
                  <th className="py-3 px-4">Base Product</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">SKU Description</th>
                  <th className="py-3 px-4">Portal Listings</th>
                  <th className="py-3 px-4">Pack Size (Eff. Date)</th>
                  <th className="py-3 px-4">Dimension (L × H × W)</th>
                  <th className="py-3 px-4">UOM</th>
                  <th className="py-3 px-4 text-right">Weight</th>
                  {skuCustomFields.map(cf => <th key={cf.id} className="py-3 px-4">{cf.label}</th>)}
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedMirRows.length === 0 ? (
                  <tr>
                    <td colSpan={10 + skuCustomFields.length} className="py-12 text-center text-slate-400">
                      No MIR SKU records match your filters.
                    </td>
                  </tr>
                ) : (
                  groupedMirRows.map(({ mir, children }) => {
                    const isExpanded = Boolean(expandedMirIds[mir.id]);
                    return (
                      <React.Fragment key={mir.id}>
                        <tr className="hover:bg-slate-50/90 transition-colors">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setExpandedMirIds(p => ({ ...p, [mir.id]: !p[mir.id] }))}
                                className="rounded p-0.5 text-slate-500 hover:bg-slate-200"
                              >
                                {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              </button>
                              <span>{mir.mirSkuCode}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600">{mir.baseProductCode || mir.mirSkuCode}</td>
                          <td className="py-3 px-4">
                            <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${typeBadge(mir.type)}`}>
                              {mir.type}
                            </span>
                          </td>
                          <td className="py-3 px-4 max-w-[260px] truncate text-slate-700" title={mir.skuDescription}>
                            {mir.skuDescription}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => setExpandedMirIds(p => ({ ...p, [mir.id]: !p[mir.id] }))}
                              className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              <Layers className="h-3 w-3" />
                              <span>{children.length} Apollo {children.length === 1 ? 'SKU' : 'SKUs'}</span>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            <div>{mir.packSize || '—'}</div>
                            {mir.packSizeEffectiveDate && (
                              <div className="text-[10px] text-slate-400">Eff: {mir.packSizeEffectiveDate}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600">
                            {mir.length || mir.height || mir.width
                              ? `${mir.length || '-'} × ${mir.height || '-'} × ${mir.width || '-'}`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{mir.uom}</td>
                          <td className="py-3 px-4 text-right font-mono text-slate-700">{mir.weight ?? '—'}</td>
                          {skuCustomFields.map(cf => (
                            <td key={cf.id} className="py-3 px-4 text-slate-600">
                              {mir.customFieldValues?.[cf.key] || '—'}
                            </td>
                          ))}
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {perms.create && (
                                <button
                                  type="button"
                                  onClick={() => onAddListing(mir)}
                                  className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50"
                                  title="Add Portal Apollo SKU under this MIR SKU"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onEditMirSku(mir)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                                title={perms.update ? 'Edit MIR SKU & Apollo Listings' : 'View Details'}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              {perms.delete && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteMirSku(mir.id)}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                                  title="Delete MIR SKU"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {/* Expanded Child Portal / Apollo SKUs */}
                        {isExpanded && (
                          <tr>
                            <td colSpan={10 + skuCustomFields.length} className="bg-slate-50/70 px-8 py-3">
                              {children.length === 0 ? (
                                <div className="text-xs text-slate-400">
                                  No Portal Apollo SKUs linked yet.
                                </div>
                              ) : (
                                <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                                  <table className="w-full text-left text-[11px]">
                                    <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-500">
                                      <tr>
                                        <th className="py-2 px-3">Portal Name</th>
                                        <th className="py-2 px-3">Apollo SKU (Internal SKU)</th>
                                        <th className="py-2 px-3">SKU Status</th>
                                        <th className="py-2 px-3 text-right">MSRP (Eff. Date)</th>
                                        <th className="py-2 px-3 text-right">Unit Price (Eff. Date)</th>
                                        <th className="py-2 px-3">Batch No.</th>
                                        <th className="py-2 px-3">Launch Date</th>
                                        <th className="py-2 px-3 text-right">Actions</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {children.map(lst => (
                                        <tr key={lst.id} className="hover:bg-slate-50">
                                          <td className="py-2 px-3 font-medium text-slate-800">{lst.portalName}</td>
                                          <td className="py-2 px-3 font-mono font-semibold text-indigo-700">{lst.apolloSkuCode}</td>
                                          <td className="py-2 px-3">
                                            <span className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium ${statusBadge(lst.skuStatus)}`}>
                                              {lst.skuStatus}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono">
                                            {lst.msrp !== '' && lst.msrp !== undefined ? lst.msrp : '—'}
                                            {lst.msrpEffectiveDate && (
                                              <span className="ml-1 text-[10px] text-slate-400">({lst.msrpEffectiveDate})</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                            {lst.unitPrice !== '' && lst.unitPrice !== undefined ? lst.unitPrice : '—'}
                                            {lst.unitEffectiveDate && (
                                              <span className="ml-1 font-normal text-[10px] text-slate-400">({lst.unitEffectiveDate})</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 font-mono text-slate-700">{lst.batchNo || '—'}</td>
                                          <td className="py-2 px-3 text-slate-600">{lst.launchDate || '—'}</td>
                                          <td className="py-2 px-3 text-right">
                                            <div className="flex items-center justify-end gap-1">
                                              <button
                                                type="button"
                                                onClick={() => onEditListing(lst)}
                                                className="rounded p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-700"
                                                title={perms.update ? 'Edit Portal Listing' : 'View Portal Listing'}
                                              >
                                                <Edit3 className="h-3 w-3" />
                                              </button>
                                              {perms.delete && (
                                                <button
                                                  type="button"
                                                  onClick={() => onDeleteListing(lst.id)}
                                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                                  title="Delete Portal Listing"
                                                >
                                                  <Trash2 className="h-3 w-3" />
                                                </button>
                                              )}
                                            </div>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </TableScrollContainer>
        </div>
      ) : (
        /* VIEW 2: FLAT ALL PORTAL / APOLLO LISTINGS */
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <TableScrollContainer>
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4">Portal Name</th>
                  <th className="py-3 px-4">Apollo SKU (Internal)</th>
                  <th className="py-3 px-4">Linked MIR SKU</th>
                  <th className="py-3 px-4">Base Product</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">SKU Description</th>
                  <th className="py-3 px-4">SKU Status</th>
                  <th className="py-3 px-4">Pack Size (Eff. Date)</th>
                  <th className="py-3 px-4">Dimension (L × H × W)</th>
                  <th className="py-3 px-4">UOM</th>
                  <th className="py-3 px-4 text-right">Weight</th>
                  <th className="py-3 px-4 text-right">MSRP (Eff. Date)</th>
                  <th className="py-3 px-4 text-right">Unit Price (Eff. Date)</th>
                  <th className="py-3 px-4">Batch No.</th>
                  <th className="py-3 px-4">Launch Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredJoined.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="py-12 text-center text-slate-400">
                      No Portal / Apollo listings match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredJoined.map((sku) => (
                    <tr key={sku.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-800">{sku.portalName}</td>
                      <td className="py-3 px-4 font-mono font-semibold text-indigo-700">{sku.apolloSkuCode}</td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">{sku.mirSkuCode}</td>
                      <td className="py-3 px-4 font-mono text-slate-500">{sku.baseProductCode || sku.mirSkuCode}</td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${typeBadge(sku.type)}`}>
                          {sku.type}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-[240px] truncate text-slate-700" title={sku.skuDescription}>
                        {sku.skuDescription}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadge(sku.skuStatus)}`}>
                          {sku.skuStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <div>{sku.packSize || '—'}</div>
                        {sku.packSizeEffectiveDate && (
                          <div className="text-[10px] text-slate-400">Eff: {sku.packSizeEffectiveDate}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {sku.length || sku.height || sku.width
                          ? `${sku.length || '-'} × ${sku.height || '-'} × ${sku.width || '-'}`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{sku.uom}</td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700">{sku.weight ?? '—'}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="font-mono font-medium text-slate-800">{sku.msrp !== '' && sku.msrp !== undefined ? sku.msrp : '—'}</div>
                        {sku.msrpEffectiveDate && (
                          <div className="text-[10px] text-slate-400">Eff: {sku.msrpEffectiveDate}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="font-mono font-bold text-slate-900">
                          {sku.unitPrice !== '' && sku.unitPrice !== undefined ? sku.unitPrice : '—'}
                        </div>
                        {sku.unitEffectiveDate && (
                          <div className="text-[10px] text-slate-400">Eff: {sku.unitEffectiveDate}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{sku.batchNo || '—'}</td>
                      <td className="py-3 px-4 text-slate-600">{sku.launchDate || '—'}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onEditListing(sku)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                            title={perms.update ? 'Edit Listing' : 'View Listing'}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {perms.delete && (
                            <button
                              type="button"
                              onClick={() => onDeleteListing(sku.id)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                              title="Delete Listing"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableScrollContainer>
        </div>
      )}
    </div>
  );
}
