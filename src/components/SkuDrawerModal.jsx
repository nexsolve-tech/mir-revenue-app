import React, { useState, useEffect } from 'react';
import { X, Save, Boxes, AlertCircle, Plus, Trash2 } from 'lucide-react';
import SearchableSelect from './SearchableSelect';

export default function SkuDrawerModal({
  isOpen,
  mode = 'mir', // 'mir' | 'listing'
  onClose,
  onSaveMir,
  onSaveListing,
  initialMir,
  initialListing,
  mirSkus = [],
  portalListings = [],
  dropdowns = {},
  customFields = [],
  canEdit = true
}) {
  const typeOptions = dropdowns?.skuType?.options || ['Sample', 'Actual', 'Pallet'];
  const statusOptions = dropdowns?.skuStatus?.options || ['Live', 'Discontinued', 'Discontinued with Stock'];
  const uomOptions = dropdowns?.uom?.options || ['Sheet', 'Sq. ft'];
  const portalOptions = dropdowns?.portalName?.options || ['The Home Depot (THD)'];

  const [mirForm, setMirForm] = useState({});
  const [inlineListings, setInlineListings] = useState([]);
  const [listingForm, setListingForm] = useState({});

  useEffect(() => {
    if (!isOpen) return;

    if (mode === 'mir') {
      if (initialMir) {
        setMirForm({
          ...initialMir,
          customFieldValues: initialMir.customFieldValues || {}
        });
        const matched = portalListings.filter(
          l => String(l.mirSkuCode || '').trim().toLowerCase() === String(initialMir.mirSkuCode || '').trim().toLowerCase()
        );
        setInlineListings(matched.map(l => ({ ...l })));
      } else {
        setMirForm({
          mirSkuCode: '',
          baseProductCode: '',
          skuDescription: '',
          type: typeOptions[1] || typeOptions[0] || 'Actual',
          packSize: '',
          packSizeEffectiveDate: '',
          length: '',
          height: '',
          width: '',
          uom: uomOptions[0] || 'Sheet',
          weight: '',
          customFieldValues: {}
        });
        setInlineListings([]);
      }
    } else {
      if (initialListing) {
        setListingForm({ ...initialListing });
      } else {
        setListingForm({
          mirSkuCode: initialMir?.mirSkuCode || mirSkus[0]?.mirSkuCode || '',
          portalName: portalOptions[0] || '',
          apolloSkuCode: '',
          skuStatus: statusOptions[0] || 'Live',
          msrp: '',
          msrpEffectiveDate: '',
          unitPrice: '',
          unitEffectiveDate: '',
          batchNo: '',
          launchDate: '',
          packSizeOverride: ''
        });
      }
    }
  }, [isOpen, mode, initialMir, initialListing]);

  if (!isOpen) return null;

  const skuCustomFields = customFields.filter(f => f.section === 'sku_master');
  const inputCls =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500';
  const labelCls = 'block text-[11px] font-semibold text-slate-600 mb-1';

  const handleAddInlineListing = () => {
    setInlineListings(prev => [
      ...prev,
      {
        id: `LST-${Date.now()}-${prev.length + 1}`,
        mirSkuCode: mirForm.mirSkuCode || '',
        portalName: portalOptions[0] || '',
        apolloSkuCode: '',
        skuStatus: statusOptions[0] || 'Live',
        msrp: '',
        msrpEffectiveDate: '',
        unitPrice: '',
        unitEffectiveDate: '',
        batchNo: '',
        launchDate: '',
        packSizeOverride: ''
      }
    ]);
  };

  const handleInlineListingChange = (idx, key, val) => {
    setInlineListings(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [key]: val };
      return next;
    });
  };

  const handleRemoveInlineListing = (idx) => {
    setInlineListings(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canEdit) return;
    if (mode === 'mir') {
      onSaveMir(mirForm, inlineListings);
    } else {
      onSaveListing(listingForm);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-4xl flex-col bg-white shadow-2xl border-l border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {mode === 'mir'
                  ? initialMir
                    ? `MIR Master SKU: ${mirForm.mirSkuCode || ''}`
                    : 'Add New MIR Master SKU (Level 1)'
                  : initialListing
                  ? `Edit Portal / Apollo Listing: ${listingForm.apolloSkuCode || ''}`
                  : 'Add Portal / Apollo SKU Listing (Level 2)'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {mode === 'mir'
                  ? 'Manage physical dimensions, pack size & weight once, then link Portal Apollo SKUs below'
                  : 'Map a Portal + Apollo SKU code and its portal-specific price & status to a MIR SKU'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {!canEdit && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>You have Read-Only access to SKU Master. Editing is disabled.</span>
            </div>
          )}

          {mode === 'mir' ? (
            <>
              {/* Level 1: Physical MIR SKU Specs */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-1.5">
                  Level 1 — Physical Product Specs (Per MIR SKU)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className={labelCls}>MIR SKU Code *</label>
                    <input
                      type="text"
                      required
                      disabled={!canEdit}
                      value={mirForm.mirSkuCode || ''}
                      onChange={(e) => setMirForm(p => ({ ...p, mirSkuCode: e.target.value }))}
                      placeholder="e.g. A-012-1X1"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Base Product / Family Code</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={mirForm.baseProductCode || ''}
                      onChange={(e) => setMirForm(p => ({ ...p, baseProductCode: e.target.value }))}
                      placeholder="e.g. A-012-1X1 (links Sample/Pallet)"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Type *</label>
                    <SearchableSelect
                      disabled={!canEdit}
                      multiple={false}
                      allowAll={false}
                      allLabel="Select Type..."
                      options={typeOptions}
                      value={mirForm.type || 'Actual'}
                      onChange={(val) => setMirForm(p => ({ ...p, type: val }))}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className={labelCls}>SKU Description *</label>
                    <input
                      type="text"
                      required
                      disabled={!canEdit}
                      value={mirForm.skuDescription || ''}
                      onChange={(e) => setMirForm(p => ({ ...p, skuDescription: e.target.value }))}
                      placeholder="Product title / specification"
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1">
                  <div className="col-span-2">
                    <label className={labelCls}>Pack Size</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={mirForm.packSize || ''}
                      onChange={(e) => setMirForm(p => ({ ...p, packSize: e.target.value }))}
                      placeholder="e.g. 10 Sheets / Box"
                      className={inputCls}
                    />
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Pack Size Eff. Date</label>
                    <input
                      type="date"
                      disabled={!canEdit}
                      value={mirForm.packSizeEffectiveDate || ''}
                      onChange={(e) => setMirForm(p => ({ ...p, packSizeEffectiveDate: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>UOM *</label>
                    <SearchableSelect
                      disabled={!canEdit}
                      multiple={false}
                      allowAll={false}
                      allLabel="Select UOM..."
                      options={uomOptions}
                      value={mirForm.uom || 'Sheet'}
                      onChange={(val) => setMirForm(p => ({ ...p, uom: val }))}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Weight</label>
                    <input
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={mirForm.weight ?? ''}
                      onChange={(e) => setMirForm(p => ({ ...p, weight: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls}>Length (L)</label>
                    <input
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={mirForm.length ?? ''}
                      onChange={(e) => setMirForm(p => ({ ...p, length: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Height (H)</label>
                    <input
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={mirForm.height ?? ''}
                      onChange={(e) => setMirForm(p => ({ ...p, height: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Width (W)</label>
                    <input
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={mirForm.width ?? ''}
                      onChange={(e) => setMirForm(p => ({ ...p, width: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                </div>
              </section>

              {/* Custom Fields */}
              {skuCustomFields.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-1.5">
                    Custom Fields
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {skuCustomFields.map(cf => (
                      <div key={cf.id}>
                        <label className={labelCls}>{cf.label}</label>
                        <input
                          type={cf.type === 'number' ? 'number' : cf.type === 'date' ? 'date' : 'text'}
                          disabled={!canEdit}
                          value={mirForm.customFieldValues?.[cf.key] ?? ''}
                          onChange={(e) =>
                            setMirForm(prev => ({
                              ...prev,
                              customFieldValues: { ...(prev.customFieldValues || {}), [cf.key]: e.target.value }
                            }))
                          }
                          className={inputCls}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Embedded Level 2: Linked Portal / Apollo SKUs */}
              <section className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Level 2 — Linked Portal / Apollo SKUs ({inlineListings.length})
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Different portals can have unique or shared Apollo SKUs with separate Unit Price, MSRP & Status
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={handleAddInlineListing}
                      className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Portal Listing</span>
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-left text-xs whitespace-nowrap">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="py-2 px-3">Portal Name *</th>
                        <th className="py-2 px-3">Apollo SKU *</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">MSRP</th>
                        <th className="py-2 px-3">MSRP Eff. Date</th>
                        <th className="py-2 px-3">Unit Price *</th>
                        <th className="py-2 px-3">Unit Eff. Date</th>
                        <th className="py-2 px-3">Batch No.</th>
                        <th className="py-2 px-3">Launch Date</th>
                        {canEdit && <th className="py-2 px-2"></th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inlineListings.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-6 text-center text-slate-400">
                            No Portal / Apollo SKUs linked yet. Click "Add Portal Listing" to map a portal.
                          </td>
                        </tr>
                      ) : (
                        inlineListings.map((lst, idx) => (
                          <tr key={lst.id || idx}>
                            <td className="py-2 px-2 min-w-[160px]">
                              <SearchableSelect
                                compact
                                disabled={!canEdit}
                                multiple={false}
                                allowAll={false}
                                allLabel="Select Portal..."
                                options={portalOptions}
                                value={lst.portalName || ''}
                                onChange={(val) => handleInlineListingChange(idx, 'portalName', val)}
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                required
                                disabled={!canEdit}
                                value={lst.apolloSkuCode || ''}
                                onChange={(e) => handleInlineListingChange(idx, 'apolloSkuCode', e.target.value)}
                                placeholder="e.g. WFA88012 1X1A"
                                className="w-36 rounded border border-slate-200 px-2 py-1 font-mono text-xs"
                              />
                            </td>
                            <td className="py-2 px-2 min-w-[120px]">
                              <SearchableSelect
                                compact
                                disabled={!canEdit}
                                multiple={false}
                                allowAll={false}
                                allLabel="Status..."
                                options={statusOptions}
                                value={lst.skuStatus || 'Live'}
                                onChange={(val) => handleInlineListingChange(idx, 'skuStatus', val)}
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="any"
                                disabled={!canEdit}
                                value={lst.msrp ?? ''}
                                onChange={(e) => handleInlineListingChange(idx, 'msrp', e.target.value)}
                                className="w-20 rounded border border-slate-200 px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="date"
                                disabled={!canEdit}
                                value={lst.msrpEffectiveDate || ''}
                                onChange={(e) => handleInlineListingChange(idx, 'msrpEffectiveDate', e.target.value)}
                                className="rounded border border-slate-200 px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="any"
                                required
                                disabled={!canEdit}
                                value={lst.unitPrice ?? ''}
                                onChange={(e) => handleInlineListingChange(idx, 'unitPrice', e.target.value)}
                                className="w-20 rounded border border-slate-200 px-2 py-1 text-xs font-semibold"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="date"
                                disabled={!canEdit}
                                value={lst.unitEffectiveDate || ''}
                                onChange={(e) => handleInlineListingChange(idx, 'unitEffectiveDate', e.target.value)}
                                className="rounded border border-slate-200 px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                disabled={!canEdit}
                                value={lst.batchNo || ''}
                                onChange={(e) => handleInlineListingChange(idx, 'batchNo', e.target.value)}
                                placeholder="Batch #"
                                className="w-24 rounded border border-slate-200 px-2 py-1 font-mono text-xs"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="date"
                                disabled={!canEdit}
                                value={lst.launchDate || ''}
                                onChange={(e) => handleInlineListingChange(idx, 'launchDate', e.target.value)}
                                className="rounded border border-slate-200 px-2 py-1 text-xs"
                              />
                            </td>
                            {canEdit && (
                              <td className="py-2 px-2">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveInlineListing(idx)}
                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            /* Level 2 Standalone Listing Editor */
            <section className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-1.5">
                Portal & Apollo SKU Mapping
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Linked MIR SKU Code *</label>
                  <SearchableSelect
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select MIR SKU..."
                    options={mirSkus.map(m => ({
                      value: m.mirSkuCode,
                      label: `${m.mirSkuCode} (${m.type}) — ${m.skuDescription || ''}`
                    }))}
                    value={listingForm.mirSkuCode || ''}
                    onChange={(val) => setListingForm(p => ({ ...p, mirSkuCode: val }))}
                  />
                </div>

                <div>
                  <label className={labelCls}>Portal Name *</label>
                  <SearchableSelect
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Portal..."
                    options={portalOptions}
                    value={listingForm.portalName || ''}
                    onChange={(val) => setListingForm(p => ({ ...p, portalName: val }))}
                  />
                </div>

                <div>
                  <label className={labelCls}>Apollo SKU (Internal SKU) *</label>
                  <input
                    type="text"
                    required
                    disabled={!canEdit}
                    value={listingForm.apolloSkuCode || ''}
                    onChange={(e) => setListingForm(p => ({ ...p, apolloSkuCode: e.target.value }))}
                    placeholder="e.g. APLA88012 1X1A"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>SKU Status *</label>
                  <SearchableSelect
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Status..."
                    options={statusOptions}
                    value={listingForm.skuStatus || 'Live'}
                    onChange={(val) => setListingForm(p => ({ ...p, skuStatus: val }))}
                  />
                </div>

                <div>
                  <label className={labelCls}>MSRP</label>
                  <input
                    type="number"
                    step="any"
                    disabled={!canEdit}
                    value={listingForm.msrp ?? ''}
                    onChange={(e) => setListingForm(p => ({ ...p, msrp: e.target.value }))}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>MSRP Effective Date</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={listingForm.msrpEffectiveDate || ''}
                    onChange={(e) => setListingForm(p => ({ ...p, msrpEffectiveDate: e.target.value }))}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Unit Price *</label>
                  <input
                    type="number"
                    step="any"
                    required
                    disabled={!canEdit}
                    value={listingForm.unitPrice ?? ''}
                    onChange={(e) => setListingForm(p => ({ ...p, unitPrice: e.target.value }))}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Unit Effective Date</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={listingForm.unitEffectiveDate || ''}
                    onChange={(e) => setListingForm(p => ({ ...p, unitEffectiveDate: e.target.value }))}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Batch No.</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={listingForm.batchNo || ''}
                    onChange={(e) => setListingForm(p => ({ ...p, batchNo: e.target.value }))}
                    placeholder="e.g. BATCH-2026-01"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Launch Date</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={listingForm.launchDate || ''}
                    onChange={(e) => setListingForm(p => ({ ...p, launchDate: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>
            </section>
          )}
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={handleSubmit}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{mode === 'mir' ? 'Save MIR SKU & Listings' : 'Save Portal Listing'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
