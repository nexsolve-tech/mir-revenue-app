import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Layers,
  Link2
} from 'lucide-react';
import SearchableSelect from './SearchableSelect';
import {
  RETURNED_OPTIONS,
  FULL_OR_PARTIAL_OPTIONS,
  RETURN_SOURCE_OPTIONS,
  CLAIM_STATUS_OPTIONS,
  resolveReferencePoQty,
  normalizeFullOrPartial
} from '../utils/returnsCalc';

function makeEmptyLine(portalName = '', existingPo = '') {
  return {
    tempId: `rl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    poNumber: existingPo,
    internalSku: '',
    returned: 'Yes',
    rtvDate: '',
    rtvNumber: '',
    returnQty: '',
    fullOrPartial: 'Partial',
    fullOrPartialManual: false,
    extendedReturnCost: '',
    comments: '',
    portalName,
    sourceChannel: 'Portal RTV File',
    claimStatus: '',
    claimRef: ''
  };
}

function getOrderSkuOptions(order, fallbackOptions = []) {
  if (!order) return fallbackOptions;
  const lines =
    Array.isArray(order.lineItems) && order.lineItems.length > 0
      ? order.lineItems
      : order.internalSku
      ? [{ internalSku: order.internalSku, orderQty: order.orderQty || 0 }]
      : [];
  const opts = lines
    .filter(li => li.internalSku)
    .map(li => ({
      value: li.internalSku,
      label: `${li.internalSku} (PO Qty: ${li.orderQty || 0})`
    }));
  return opts.length > 0 ? opts : fallbackOptions;
}

function buildLinesFromOrder(order) {
  if (!order) return [makeEmptyLine()];
  const lines =
    Array.isArray(order.lineItems) && order.lineItems.length > 0
      ? order.lineItems
      : [{ internalSku: order.internalSku || '', orderQty: order.orderQty || 0 }];

  return lines.map(li => ({
    ...makeEmptyLine(order.portalName, order.poNumber),
    internalSku: li.internalSku || '',
    refPoQty: Number(li.orderQty) || 0,
    fullOrPartial: 'Full',
    fullOrPartialManual: false
  }));
}

export default function ReturnsDrawerModal({
  isOpen,
  onClose,
  onSaveEntries,
  onUpdateEntry,
  initialEntry = null,
  initialPoOrder = null,
  orders = [],
  skus = [],
  dropdowns = {},
  existingReturns = [],
  canEdit = true
}) {
  // 'edit' (existing single entry), 'by_po' (add 1..N RTV lines for 1 PO), 'by_rtv' (1 RTV/Email batch -> multiple POs/SKUs or Regular Merchandise)
  const [entryMode, setEntryMode] = useState('by_po');

  // Edit single entry state
  const [singleForm, setSingleForm] = useState({});

  // By-PO state (1 PO -> multiple RTVs / Cancellations)
  const [selectedPoId, setSelectedPoId] = useState('');
  const [poLines, setPoLines] = useState([makeEmptyLine()]);

  // By-RTV / Batch / Regular Merchandise state (1 RTV or Email -> multiple POs/items)
  const [batchPortal, setBatchPortal] = useState('');
  const [batchSource, setBatchSource] = useState('Portal RTV File');
  const [batchRtvNumber, setBatchRtvNumber] = useState('');
  const [batchRtvDate, setBatchRtvDate] = useState('');
  const [batchLines, setBatchLines] = useState([makeEmptyLine()]);

  const portalOptions = useMemo(() => {
    const base = dropdowns?.portalName?.options || ['The Home Depot (THD)', "Lowe's", 'Wayfair'];
    const fromOrders = orders.map(o => o.portalName).filter(Boolean);
    return Array.from(new Set([...base, ...fromOrders]));
  }, [dropdowns, orders]);

  const poSelectOptions = useMemo(() => {
    return orders.map(o => ({
      value: o.id,
      label: `${o.poNumber} • ${o.portalName} • Qty: ${o.orderQty || 0}${o.internalSku ? ` (${o.internalSku})` : ''}`
    }));
  }, [orders]);

  const poNumberSuggestions = useMemo(() => {
    return orders.map(o => ({
      value: o.poNumber,
      label: `${o.poNumber} (${o.portalName} • Qty: ${o.orderQty || 0})`
    }));
  }, [orders]);

  const skuOptions = useMemo(() => {
    const byCode = new Map();
    skus.forEach(s => {
      const code = String(s.internalSkuCode || '').trim();
      if (!code || byCode.has(code)) return;
      const meta = [s.mirSkuCode, s.skuType].filter(Boolean).join(' • ');
      byCode.set(code, meta ? `${code} (${meta})` : code);
    });
    return Array.from(byCode.entries()).map(([value, label]) => ({ value, label }));
  }, [skus]);

  useEffect(() => {
    if (!isOpen) return;

    if (initialEntry) {
      setEntryMode('edit');
      setSingleForm({
        ...initialEntry,
        fullOrPartialManual: true
      });
    } else if (initialPoOrder) {
      setEntryMode('by_po');
      setSelectedPoId(initialPoOrder.id);
      setPoLines(buildLinesFromOrder(initialPoOrder));
    } else {
      setEntryMode('by_po');
      const firstOrder = orders[0] || null;
      setSelectedPoId(firstOrder?.id || '');
      setPoLines(firstOrder ? buildLinesFromOrder(firstOrder) : [makeEmptyLine('', '')]);
      setBatchPortal(portalOptions[0] || '');
      setBatchSource('Portal RTV File');
      setBatchRtvNumber('');
      setBatchRtvDate('');
      setBatchLines([makeEmptyLine(portalOptions[0] || '', '')]);
    }
  }, [isOpen, initialEntry, initialPoOrder]);

  const selectedOrder = useMemo(
    () => orders.find(o => o.id === selectedPoId) || null,
    [orders, selectedPoId]
  );

  const selectedPoExistingReturnQty = useMemo(() => {
    if (!selectedOrder) return 0;
    return existingReturns
      .filter(r => r.matchedOrderId === selectedOrder.id)
      .reduce((sum, r) => sum + (Number(r.returnQty) || 0), 0);
  }, [existingReturns, selectedOrder]);

  const selectedPoDraftReturnQty = useMemo(() => {
    return poLines.reduce((sum, l) => sum + (Number(l.returnQty) || 0), 0);
  }, [poLines]);

  const selectedPoSkuOptions = useMemo(() => {
    return getOrderSkuOptions(selectedOrder, skuOptions);
  }, [selectedOrder, skuOptions]);

  if (!isOpen) return null;

  const inputCls =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100';
  const labelCls = 'block text-[11px] font-semibold text-slate-600 mb-1';

  const handlePoLineChange = (idx, key, val) => {
    setPoLines(prev =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [key]: val };
        if (key === 'fullOrPartial') {
          next.fullOrPartialManual = true;
        }
        if ((key === 'returnQty' || key === 'internalSku') && !next.fullOrPartialManual && selectedOrder) {
          const refQty = resolveReferencePoQty(selectedOrder, next.internalSku);
          next.fullOrPartial = normalizeFullOrPartial('', next.returnQty, refQty);
        }
        return next;
      })
    );
  };

  const handleBatchLineChange = (idx, key, val) => {
    setBatchLines(prev =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [key]: val };
        if (key === 'fullOrPartial') {
          next.fullOrPartialManual = true;
        }
        if (key === 'poNumber' || key === 'returnQty' || key === 'internalSku') {
          const matched = orders.find(
            o => String(o.poNumber || '').trim().toLowerCase() === String(next.poNumber || '').trim().toLowerCase()
          );
          if (key === 'poNumber' && matched && !next.internalSku) {
            const firstSku =
              Array.isArray(matched.lineItems) && matched.lineItems.length === 1
                ? matched.lineItems[0].internalSku
                : '';
            if (firstSku) next.internalSku = firstSku;
          }
          if (!next.fullOrPartialManual) {
            const refQty = matched ? resolveReferencePoQty(matched, next.internalSku) : 0;
            next.fullOrPartial = normalizeFullOrPartial('', next.returnQty, refQty);
          }
        }
        return next;
      })
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canEdit) return;

    if (entryMode === 'edit' && initialEntry) {
      onUpdateEntry(initialEntry.id, {
        ...singleForm,
        matchedOrderId: singleForm.manualReLinkOrderId !== undefined ? singleForm.manualReLinkOrderId : singleForm.matchedOrderId
      });
      return;
    }

    if (entryMode === 'by_po') {
      if (!selectedOrder) {
        alert('Please select a PO Number first (or switch to RTV Batch / Regular Merchandise mode for unmatched POs).');
        return;
      }
      const valid = poLines.filter(
        l =>
          Number(l.returnQty) > 0 ||
          Number(l.extendedReturnCost) > 0 ||
          Boolean(l.rtvNumber) ||
          Boolean(l.comments)
      );
      if (valid.length === 0) {
        alert('Please enter Return Qty (or cost/RTV) for at least one SKU row.');
        return;
      }
      const prepared = valid.map(l => ({
        matchedOrderId: selectedOrder.id,
        poNumber: selectedOrder.poNumber,
        soNumber: selectedOrder.soNumber || '',
        portalName: selectedOrder.portalName,
        sourceChannel: l.sourceChannel || (l.rtvNumber ? 'Portal RTV File' : 'Email Notification'),
        returned: l.returned || 'Yes',
        rtvDate: l.rtvDate || '',
        rtvNumber: l.rtvNumber || '',
        internalSku: l.internalSku || selectedOrder.internalSku || '',
        returnQty: Number(l.returnQty) || 0,
        fullOrPartial: l.fullOrPartial || 'Partial',
        extendedReturnCost: l.extendedReturnCost === '' ? 0 : Number(l.extendedReturnCost) || 0,
        comments: l.comments || '',
        claimStatus: ''
      }));
      onSaveEntries(prepared);
      return;
    }

    // by_rtv batch mode (multiple POs/SKUs under 1 RTV, or Regular Merchandise)
    const validBatch = batchLines.filter(
      l => l.poNumber || l.internalSku || Number(l.returnQty) > 0 || Number(l.extendedReturnCost) > 0
    );
    if (validBatch.length === 0) {
      alert('Please enter at least one item row.');
      return;
    }
    const preparedBatch = validBatch.map(l => {
      const matched = orders.find(
        o => String(o.poNumber || '').trim().toLowerCase() === String(l.poNumber || '').trim().toLowerCase()
      );
      return {
        matchedOrderId: matched ? matched.id : '',
        poNumber: l.poNumber || '',
        soNumber: matched?.soNumber || '',
        portalName: batchPortal || matched?.portalName || '',
        sourceChannel: batchSource || (batchRtvNumber ? 'Portal RTV File' : 'Email Notification'),
        returned: l.returned || 'Yes',
        rtvDate: batchRtvDate || '',
        rtvNumber: batchRtvNumber || '',
        internalSku: l.internalSku || matched?.internalSku || '',
        returnQty: Number(l.returnQty) || 0,
        fullOrPartial: l.fullOrPartial || 'Full',
        extendedReturnCost: l.extendedReturnCost === '' ? 0 : Number(l.extendedReturnCost) || 0,
        comments: l.comments || '',
        claimStatus: ''
      };
    });
    onSaveEntries(preparedBatch);
  };

  // Evaluate single edit PO match live
  const singleMatchedOrder =
    entryMode === 'edit'
      ? orders.find(
          o =>
            (singleForm.matchedOrderId && o.id === singleForm.matchedOrderId) ||
            (singleForm.poNumber &&
              String(o.poNumber || '').trim().toLowerCase() === String(singleForm.poNumber || '').trim().toLowerCase())
        )
      : null;

  const singleRefPoQty = singleMatchedOrder
    ? resolveReferencePoQty(singleMatchedOrder, singleForm.internalSku)
    : 0;
  const singleIsOverReturn =
    singleMatchedOrder && singleRefPoQty > 0 && Number(singleForm.returnQty || 0) > singleRefPoQty;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/50 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-5xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <RotateCcw className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {entryMode === 'edit'
                  ? `Edit Return / Cancellation — ${initialEntry?.poNumber || initialEntry?.rtvNumber || 'Regular Merchandise'}`
                  : 'Log Order Return, Cancellation or RTV'}
              </h2>
              <p className="text-xs text-slate-500">
                Supports multiple RTVs per PO, 1 RTV covering multiple POs/SKUs, email-only cancellations, & Regular Merchandise
              </p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher when creating new */}
        {entryMode !== 'edit' && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3">
            <button
              type="button"
              onClick={() => setEntryMode('by_po')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                entryMode === 'by_po'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>By Booked PO (1 PO → 1 or Multiple RTVs)</span>
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('by_rtv')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                entryMode === 'by_rtv'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>By RTV / Email Batch (Multiple POs / Regular Merchandise)</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* MODE 1: EDIT EXISTING SINGLE ENTRY */}
          {entryMode === 'edit' && (
            <div className="space-y-5">
              {/* Match & Classification Banner */}
              <div
                className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                  singleMatchedOrder
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-amber-200 bg-amber-50/80'
                }`}
              >
                <div className="flex items-start gap-2.5 text-xs">
                  {singleMatchedOrder ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <FileWarning className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-bold text-slate-900">
                      {singleMatchedOrder
                        ? `Matched PO: ${singleMatchedOrder.poNumber} (${singleMatchedOrder.portalName}) • PO Qty: ${singleRefPoQty}`
                        : 'Unmatched PO — Booked under "Regular Merchandise"'}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {singleMatchedOrder
                        ? `SO#: ${singleMatchedOrder.soNumber || 'Pending'} • Month: ${singleMatchedOrder.orderMonth || '—'}`
                        : 'PO # does not match booked orders. Track qty, SKU, and extended cost here and link to a Claim in Module 7 (or link to a PO below).'}
                    </div>
                  </div>
                </div>
                <div className="w-64">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Re-Link to Booked PO (Optional)
                  </label>
                  <SearchableSelect
                    compact
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="-- Keep Unmatched (Regular Merchandise) --"
                    options={poSelectOptions}
                    value={singleForm.matchedOrderId || ''}
                    onChange={(val) => {
                      const found = orders.find(o => o.id === val);
                      setSingleForm(p => ({
                        ...p,
                        matchedOrderId: val,
                        poNumber: found ? found.poNumber : p.poNumber,
                        soNumber: found ? found.soNumber : '',
                        portalName: found ? found.portalName : p.portalName,
                        claimStatus: found ? '' : 'Ready for Claim',
                        claimStatusManual: false
                      }));
                    }}
                  />
                </div>
              </div>

              {singleIsOverReturn && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">
                      Over-Return Exception ({Number(singleForm.returnQty) - singleRefPoQty} excess units):
                    </span>{' '}
                    Return Qty ({singleForm.returnQty}) is greater than Reference PO Qty ({singleRefPoQty}). You can still save this entry for cost tracking and raise an Over-Return dispute in Claims (Module 7).
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Portal Name</label>
                  <SearchableSelect
                    allowCustom
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Portal..."
                    options={portalOptions}
                    value={singleForm.portalName || ''}
                    onChange={(val) => setSingleForm(p => ({ ...p, portalName: val }))}
                  />
                </div>
                <div>
                  <label className={labelCls}>PO Number (Cited on RTV / Email)</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={singleForm.poNumber || ''}
                    onChange={(e) => setSingleForm(p => ({ ...p, poNumber: e.target.value, matchedOrderId: '' }))}
                    placeholder="e.g. THD-8947219"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Source Channel</label>
                  <SearchableSelect
                    allowCustom
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Source..."
                    options={RETURN_SOURCE_OPTIONS}
                    value={singleForm.sourceChannel || ''}
                    onChange={(val) => setSingleForm(p => ({ ...p, sourceChannel: val }))}
                  />
                </div>

                <div>
                  <label className={labelCls}>Returned? *</label>
                  <SearchableSelect
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Status..."
                    options={RETURNED_OPTIONS}
                    value={singleForm.returned || 'Yes'}
                    onChange={(val) => setSingleForm(p => ({ ...p, returned: val }))}
                  />
                </div>
                <div>
                  <label className={labelCls}>RTV Date (Optional for Email)</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={singleForm.rtvDate || ''}
                    onChange={(e) => setSingleForm(p => ({ ...p, rtvDate: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>RTV Number (Optional for Email)</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={singleForm.rtvNumber || ''}
                    onChange={(e) => setSingleForm(p => ({ ...p, rtvNumber: e.target.value }))}
                    placeholder="Leave blank if email notification"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelCls}>
                    {singleMatchedOrder ? 'PO SKU (From Booked PO)' : 'Internal / Portal SKU'}
                  </label>
                  <SearchableSelect
                    allowCustom
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select SKU..."
                    options={singleMatchedOrder ? getOrderSkuOptions(singleMatchedOrder, skuOptions) : skuOptions}
                    value={singleForm.internalSku || ''}
                    onChange={(val) => setSingleForm(p => ({ ...p, internalSku: val }))}
                  />
                </div>
                <div>
                  <label className={labelCls}>Return Qty *</label>
                  <input
                    type="number"
                    step="any"
                    disabled={!canEdit}
                    value={singleForm.returnQty ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSingleForm(p => ({
                        ...p,
                        returnQty: val,
                        fullOrPartial: singleMatchedOrder
                          ? normalizeFullOrPartial('', val, singleRefPoQty)
                          : p.fullOrPartial
                      }));
                    }}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>F or P (Full / Partial)</label>
                  <SearchableSelect
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select..."
                    options={FULL_OR_PARTIAL_OPTIONS}
                    value={singleForm.fullOrPartial || 'Partial'}
                    onChange={(val) => setSingleForm(p => ({ ...p, fullOrPartial: val }))}
                  />
                </div>

                <div>
                  <label className={labelCls}>EXTENDED RETURN COST ($)</label>
                  <input
                    type="number"
                    step="any"
                    disabled={!canEdit}
                    value={singleForm.extendedReturnCost ?? ''}
                    onChange={(e) => setSingleForm(p => ({ ...p, extendedReturnCost: e.target.value }))}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Claim Process Link (Module 7 Prep)</label>
                  <SearchableSelect
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Claim Status..."
                    options={CLAIM_STATUS_OPTIONS}
                    value={singleForm.claimStatus || 'Awaiting WH QC'}
                    onChange={(val) => setSingleForm(p => ({ ...p, claimStatus: val, claimStatusManual: true }))}
                  />
                </div>
                <div>
                  <label className={labelCls}>Claim Reference # (Optional)</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={singleForm.claimRef || ''}
                    onChange={(e) => setSingleForm(p => ({ ...p, claimRef: e.target.value }))}
                    placeholder="e.g. CLM-1042"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Comments</label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={singleForm.comments || ''}
                  onChange={(e) => setSingleForm(p => ({ ...p, comments: e.target.value }))}
                  placeholder="Email details, damage notes, UOM / Over-Return audit notes..."
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {/* MODE 2: BY PO (1 PO -> MULTIPLE RTVs / CANCELLATIONS) */}
          {entryMode === 'by_po' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <label className={labelCls}>Select Booked PO Number *</label>
                  <SearchableSelect
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Search PO #..."
                    options={poSelectOptions}
                    value={selectedPoId}
                    onChange={(val) => {
                      setSelectedPoId(val);
                      const found = orders.find(o => o.id === val);
                      if (found) {
                        setPoLines(buildLinesFromOrder(found));
                      }
                    }}
                  />
                </div>

                {selectedOrder && (
                  <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{selectedOrder.portalName}</span>
                      <span className="font-mono text-[11px] text-indigo-700">
                        PO Qty: {selectedOrder.orderQty || 0}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      SO#: {selectedOrder.soNumber || 'Pending'} • SKUs: {selectedOrder.internalSku || '—'}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Already Returned/Cancelled: <span className="font-bold">{selectedPoExistingReturnQty}</span> + Draft:{' '}
                      <span className="font-bold">{selectedPoDraftReturnQty}</span>
                    </div>
                  </div>
                )}
              </div>

              {selectedOrder &&
                selectedPoExistingReturnQty + selectedPoDraftReturnQty > (Number(selectedOrder.orderQty) || 0) && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Cumulative Over-Return Detected:</span> Total returned/cancelled units (
                      {selectedPoExistingReturnQty + selectedPoDraftReturnQty}) exceed PO Qty ({selectedOrder.orderQty}). This will still save and auto-flag as an Over-Return exception for Claims review.
                    </div>
                  </div>
                )}

              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  RTV / Cancellation Lines for {selectedOrder?.poNumber || 'PO'} ({poLines.length})
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      setPoLines(prev => [
                        ...prev,
                        makeEmptyLine(selectedOrder?.portalName || '', selectedOrder?.poNumber || '')
                      ])
                    }
                    className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Another RTV / Item</span>
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 px-2.5">Returned?</th>
                      <th className="py-2.5 px-2.5">Source</th>
                      <th className="py-2.5 px-2.5 min-w-[130px]">RTV Date</th>
                      <th className="py-2.5 px-2.5 min-w-[135px]">RTV #</th>
                      <th className="py-2.5 px-2.5 min-w-[175px]">SKU (PO Items Auto-Loaded)</th>
                      <th className="py-2.5 px-2.5 text-right">PO Qty</th>
                      <th className="py-2.5 px-2.5 min-w-[95px]">Return Qty</th>
                      <th className="py-2.5 px-2.5 min-w-[110px]">F or P</th>
                      <th className="py-2.5 px-2.5 min-w-[115px]">Ext. Return Cost</th>
                      <th className="py-2.5 px-2.5 min-w-[170px]">Comments</th>
                      <th className="py-2.5 px-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {poLines.map((row, idx) => (
                      <tr key={row.tempId}>
                        <td className="py-2 px-2.5 min-w-[125px]">
                          <SearchableSelect
                            compact
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            options={RETURNED_OPTIONS}
                            value={row.returned}
                            onChange={(val) => handlePoLineChange(idx, 'returned', val)}
                          />
                        </td>
                        <td className="py-2 px-2.5 min-w-[155px]">
                          <SearchableSelect
                            compact
                            allowCustom
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            options={RETURN_SOURCE_OPTIONS}
                            value={row.sourceChannel}
                            onChange={(val) => handlePoLineChange(idx, 'sourceChannel', val)}
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <input
                            type="date"
                            disabled={!canEdit}
                            value={row.rtvDate}
                            onChange={(e) => handlePoLineChange(idx, 'rtvDate', e.target.value)}
                            className="rounded-md border border-slate-200 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={row.rtvNumber}
                            onChange={(e) => handlePoLineChange(idx, 'rtvNumber', e.target.value)}
                            placeholder="Optional if email"
                            className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs"
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <SearchableSelect
                            compact
                            allowCustom
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            allLabel="Select PO SKU..."
                            options={selectedPoSkuOptions}
                            value={row.internalSku}
                            onChange={(val) => handlePoLineChange(idx, 'internalSku', val)}
                          />
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono text-slate-500">
                          {selectedOrder ? resolveReferencePoQty(selectedOrder, row.internalSku) : (row.refPoQty ?? '—')}
                        </td>
                        <td className="py-2 px-2.5">
                          <input
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            value={row.returnQty}
                            onChange={(e) => handlePoLineChange(idx, 'returnQty', e.target.value)}
                            placeholder="0"
                            className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <SearchableSelect
                            compact
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            options={FULL_OR_PARTIAL_OPTIONS}
                            value={row.fullOrPartial}
                            onChange={(val) => handlePoLineChange(idx, 'fullOrPartial', val)}
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <input
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            value={row.extendedReturnCost}
                            onChange={(e) => handlePoLineChange(idx, 'extendedReturnCost', e.target.value)}
                            placeholder="0.00"
                            className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={row.comments}
                            onChange={(e) => handlePoLineChange(idx, 'comments', e.target.value)}
                            placeholder="Comments..."
                            className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          {poLines.length > 1 && canEdit && (
                            <button
                              type="button"
                              onClick={() => setPoLines(prev => prev.filter((_, i) => i !== idx))}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MODE 3: BY RTV BATCH / EMAIL / REGULAR MERCHANDISE */}
          {entryMode === 'by_rtv' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <label className={labelCls}>Portal Name</label>
                  <SearchableSelect
                    allowCustom
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Portal..."
                    options={portalOptions}
                    value={batchPortal}
                    onChange={setBatchPortal}
                  />
                </div>
                <div>
                  <label className={labelCls}>Source Channel</label>
                  <SearchableSelect
                    allowCustom
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    options={RETURN_SOURCE_OPTIONS}
                    value={batchSource}
                    onChange={setBatchSource}
                  />
                </div>
                <div>
                  <label className={labelCls}>RTV # (Optional for Email)</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={batchRtvNumber}
                    onChange={(e) => setBatchRtvNumber(e.target.value)}
                    placeholder="e.g. RTV-2026-5001"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelCls}>RTV Date (Optional)</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={batchRtvDate}
                    onChange={(e) => setBatchRtvDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-900">
                Type or search any PO # per line below. If a PO # does not match our Order Booking records (or is left blank), it is automatically booked under <span className="font-bold">Regular Merchandise</span> with SKU, Return Qty & Extended Return Cost so you can connect it for Claims later.
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  PO & Item Lines Under This RTV / Email ({batchLines.length})
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setBatchLines(prev => [...prev, makeEmptyLine(batchPortal, '')])}
                    className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add PO / Item Line</span>
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 px-2.5 min-w-[185px]">PO Number (or Custom/Unmatched)</th>
                      <th className="py-2.5 px-2.5">Match Type</th>
                      <th className="py-2.5 px-2.5 min-w-[175px]">SKU</th>
                      <th className="py-2.5 px-2.5 min-w-[125px]">Returned?</th>
                      <th className="py-2.5 px-2.5 min-w-[95px]">Return Qty</th>
                      <th className="py-2.5 px-2.5 min-w-[110px]">F or P</th>
                      <th className="py-2.5 px-2.5 min-w-[115px]">Ext. Return Cost</th>
                      <th className="py-2.5 px-2.5 min-w-[160px]">Comments</th>
                      <th className="py-2.5 px-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batchLines.map((row, idx) => {
                      const matched = orders.find(
                        o => String(o.poNumber || '').trim().toLowerCase() === String(row.poNumber || '').trim().toLowerCase()
                      );
                      const refQty = matched ? resolveReferencePoQty(matched, row.internalSku) : 0;
                      const isOver = matched && refQty > 0 && Number(row.returnQty || 0) > refQty;

                      return (
                        <tr key={row.tempId}>
                          <td className="py-2 px-2.5">
                            <SearchableSelect
                              compact
                              allowCustom
                              disabled={!canEdit}
                              multiple={false}
                              allowAll={false}
                              allLabel="Search or type PO #..."
                              options={poNumberSuggestions}
                              value={row.poNumber}
                              onChange={(val) => handleBatchLineChange(idx, 'poNumber', val)}
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            {matched ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Matched (PO Qty: {refQty})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                Regular Merchandise
                              </span>
                            )}
                            {isOver && (
                              <div className="text-[10px] font-bold text-rose-600 mt-0.5">
                                Over-Return (+{Number(row.returnQty) - refQty})
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2.5">
                            <SearchableSelect
                              compact
                              allowCustom
                              disabled={!canEdit}
                              multiple={false}
                              allowAll={false}
                              allLabel={matched ? 'Select PO SKU...' : 'Select or type SKU...'}
                              options={matched ? getOrderSkuOptions(matched, skuOptions) : skuOptions}
                              value={row.internalSku}
                              onChange={(val) => handleBatchLineChange(idx, 'internalSku', val)}
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <SearchableSelect
                              compact
                              disabled={!canEdit}
                              multiple={false}
                              allowAll={false}
                              options={RETURNED_OPTIONS}
                              value={row.returned}
                              onChange={(val) => handleBatchLineChange(idx, 'returned', val)}
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="number"
                              step="any"
                              disabled={!canEdit}
                              value={row.returnQty}
                              onChange={(e) => handleBatchLineChange(idx, 'returnQty', e.target.value)}
                              placeholder="0"
                              className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <SearchableSelect
                              compact
                              disabled={!canEdit}
                              multiple={false}
                              allowAll={false}
                              options={FULL_OR_PARTIAL_OPTIONS}
                              value={row.fullOrPartial}
                              onChange={(val) => handleBatchLineChange(idx, 'fullOrPartial', val)}
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="number"
                              step="any"
                              disabled={!canEdit}
                              value={row.extendedReturnCost}
                              onChange={(e) => handleBatchLineChange(idx, 'extendedReturnCost', e.target.value)}
                              placeholder="0.00"
                              className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              disabled={!canEdit}
                              value={row.comments}
                              onChange={(e) => handleBatchLineChange(idx, 'comments', e.target.value)}
                              placeholder="Comments..."
                              className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            {batchLines.length > 1 && canEdit && (
                              <button
                                type="button"
                                onClick={() => setBatchLines(prev => prev.filter((_, i) => i !== idx))}
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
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
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{entryMode === 'edit' ? 'Save Return Update' : 'Save Return / Cancellation'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
