import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  PackageCheck,
  Clock,
  AlertTriangle,
  Split,
  CheckCircle2
} from 'lucide-react';
import {
  getWeekdayShort,
  computeDueDate,
  computeOrderDueDay,
  parseSoNumberMeta,
  computeCloseWithinDaysValue,
  computeOrderPenalty
} from '../utils/fulfillmentCalc';
import SearchableSelect from './SearchableSelect';

export default function FulfillmentDrawerModal({
  isOpen,
  onClose,
  onSave,
  initialOrder,
  dropdowns = {},
  portalSettings = {},
  canEdit = true
}) {
  const whOptions = dropdowns?.assignedToWh?.options || ['CA', 'NJ', 'TX', 'FL'];
  const processorOptions = dropdowns?.processedBy?.options || [];

  const [splitMode, setSplitMode] = useState(false);
  const [poBacklog, setPoBacklog] = useState(false);
  const [soNumber, setSoNumber] = useState('');
  const [assignedToWh, setAssignedToWh] = useState('');
  const [soOrderTag, setSoOrderTag] = useState('');
  const [processedBy, setProcessedBy] = useState('');
  const [orderCloseDate, setOrderCloseDate] = useState('');
  const [lineItems, setLineItems] = useState([]);

  useEffect(() => {
    if (!isOpen || !initialOrder) return;
    setSplitMode(Boolean(initialOrder.fulfillmentSplitMode));
    setPoBacklog(Boolean(initialOrder.poBacklog || initialOrder.hasBacklog));
    setSoNumber(initialOrder.soNumber || '');
    setAssignedToWh(initialOrder.assignedToWh || '');
    setSoOrderTag(initialOrder.soOrderTag || '');
    setProcessedBy(initialOrder.processedBy || '');
    setOrderCloseDate(initialOrder.orderCloseDate || '');

    const rawLines = Array.isArray(initialOrder.lineItems) && initialOrder.lineItems.length > 0
      ? initialOrder.lineItems
      : [{
          id: 'li-1',
          internalSku: initialOrder.internalSku || '',
          orderQty: initialOrder.orderQty || 0,
          unitPrice: initialOrder.unitPrice || 0,
          orderValue: initialOrder.orderValue || 0
        }];

    setLineItems(
      rawLines.map(li => ({
        ...li,
        soNumber: li.soNumber || initialOrder.soNumber || '',
        assignedToWh: li.assignedToWh || initialOrder.assignedToWh || '',
        soOrderTag: li.soOrderTag || initialOrder.soOrderTag || '',
        processedBy: li.processedBy || initialOrder.processedBy || '',
        orderCloseDate: li.orderCloseDate || initialOrder.orderCloseDate || '',
        backlog: Boolean(li.backlog)
      }))
    );
  }, [isOpen, initialOrder]);

  const orderDay = useMemo(() => getWeekdayShort(initialOrder?.poDate), [initialOrder?.poDate]);
  const dueDate = useMemo(() => computeDueDate(initialOrder?.poDate), [initialOrder?.poDate]);
  const orderDueDay = useMemo(() => computeOrderDueDay(initialOrder?.poDate), [initialOrder?.poDate]);

  const effectiveCloseForPreview = useMemo(() => {
    if (!splitMode) return orderCloseDate;
    const closedDates = lineItems.map(l => l.orderCloseDate).filter(Boolean).sort();
    return lineItems.every(l => Boolean(l.orderCloseDate)) && closedDates.length > 0
      ? closedDates[closedDates.length - 1]
      : '';
  }, [splitMode, orderCloseDate, lineItems]);

  const closeWithinDays = useMemo(
    () => computeCloseWithinDaysValue(initialOrder?.poDate, effectiveCloseForPreview),
    [initialOrder?.poDate, effectiveCloseForPreview]
  );

  const previewPenalty = useMemo(() => {
    let checkClose = effectiveCloseForPreview;
    if (splitMode && !checkClose) {
      const anyDates = lineItems.map(l => l.orderCloseDate).filter(Boolean).sort();
      if (anyDates.length > 0) checkClose = anyDates[anyDates.length - 1];
    }
    return computeOrderPenalty({
      poDate: initialOrder?.poDate,
      orderCloseDate: checkClose,
      orderValue: initialOrder?.orderValue,
      portalName: initialOrder?.portalName,
      portalSettings
    });
  }, [initialOrder, effectiveCloseForPreview, splitMode, lineItems, portalSettings]);

  if (!isOpen || !initialOrder) return null;

  const portalRule = portalSettings?.[initialOrder.portalName] || {};
  const penaltyEnabledForPortal = Boolean(portalRule.penaltyApplicable);
  const portalPenaltyPct = portalRule.penaltyPercent ?? 0;

  const handlePoSoChange = (val) => {
    setSoNumber(val);
    const parsed = parseSoNumberMeta(val);
    if (parsed.warehouse) setAssignedToWh(parsed.warehouse);
    if (parsed.soTag) setSoOrderTag(parsed.soTag);
  };

  const handleLineChange = (idx, key, val) => {
    setLineItems(prev => {
      const next = [...prev];
      const updated = { ...next[idx], [key]: val };
      if (key === 'soNumber') {
        const parsed = parseSoNumberMeta(val);
        if (parsed.warehouse) updated.assignedToWh = parsed.warehouse;
        if (parsed.soTag) updated.soOrderTag = parsed.soTag;
      }
      next[idx] = updated;
      return next;
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canEdit) return;

    const patch = splitMode
      ? {
          fulfillmentSplitMode: true,
          poBacklog: lineItems.every(li => Boolean(li.backlog)),
          lineItems
        }
      : {
          fulfillmentSplitMode: false,
          poBacklog: Boolean(poBacklog),
          soNumber,
          assignedToWh,
          soOrderTag,
          processedBy,
          orderCloseDate,
          lineItems: lineItems.map(li => ({
            ...li,
            soNumber,
            assignedToWh,
            soOrderTag,
            processedBy,
            orderCloseDate,
            backlog: Boolean(poBacklog)
          }))
        };

    onSave(initialOrder.id, patch);
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100';
  const labelCls = 'block text-[11px] font-semibold text-slate-600 mb-1';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-4xl flex-col bg-white shadow-2xl border-l border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Fulfillment: PO #{initialOrder.poNumber}
                </h2>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  {initialOrder.portalName}
                </span>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    penaltyEnabledForPortal ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  Late Penalty: {penaltyEnabledForPortal ? `${portalPenaltyPct}%` : 'Exempt'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Process PO-wise or switch to Item-Wise Split for Backlog items
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Auto-Calculated Schedule Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">PO Date</div>
              <div className="mt-0.5 font-semibold text-slate-900">{initialOrder.poDate || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Order Day</div>
              <div className="mt-0.5 font-semibold text-slate-900">{orderDay || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Due Date (+2 WD)</div>
              <div className="mt-0.5 font-semibold text-indigo-700">{dueDate || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Order Due Day</div>
              <div className="mt-0.5 font-semibold text-slate-900">{orderDueDay || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Close within Days</div>
              <div className="mt-0.5 font-mono font-bold text-slate-900">
                {closeWithinDays !== '' ? `${closeWithinDays} d` : 'Open'}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">
                Penalty {penaltyEnabledForPortal ? `(${portalPenaltyPct}%)` : ''}
              </div>
              <div className={`mt-0.5 font-mono font-bold ${Number(previewPenalty) > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                {previewPenalty !== '' ? previewPenalty : '—'}
              </div>
            </div>
          </div>

          {/* Mode Toggle: PO-Wise vs Item-Wise Backlog Split (available for 1 or more SKUs) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2 text-xs">
              <Split className="h-4 w-4 text-indigo-600" />
              <div>
                <div className="font-semibold text-slate-900">
                  Processing Mode ({lineItems.length} {lineItems.length === 1 ? 'SKU' : 'SKUs'} in PO)
                </div>
                <div className="text-[11px] text-slate-500">
                  Mark the entire PO on Backlog below, or switch to Item-Wise mode to put individual SKUs on Backlog.
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setSplitMode(!splitMode)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                splitMode
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {splitMode ? 'Item-Wise / SKU Backlog Active' : 'Switch to Item-Wise / SKU Backlog'}
            </button>
          </div>

          {/* PO-WISE FORM */}
          {!splitMode ? (
            <div className="rounded-xl border border-slate-200 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  PO-Wise Fulfillment Details
                </h3>
                <label className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={Boolean(poBacklog)}
                    onChange={(e) => setPoBacklog(e.target.checked)}
                    className="rounded border-amber-400 text-amber-600"
                  />
                  <span className="text-xs font-semibold text-amber-900">
                    Put Entire Order (PO) on Backlog
                  </span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>SO # (Auto-extracts WH & Tag)</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={soNumber}
                    onChange={(e) => handlePoSoChange(e.target.value)}
                    placeholder="e.g. 202686159-S-NJ or 202686195"
                    className={inputCls}
                  />
                  {soOrderTag && (
                    <p className="mt-1 text-[10px] font-medium text-indigo-600">
                      Detected from SO#: Warehouse = {assignedToWh} • Tag = {soOrderTag}
                    </p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Assigned to (WH)</label>
                  <SearchableSelect
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Warehouse..."
                    options={whOptions}
                    value={assignedToWh}
                    onChange={setAssignedToWh}
                  />
                </div>

                <div>
                  <label className={labelCls}>Processed by</label>
                  <SearchableSelect
                    allowCustom
                    disabled={!canEdit}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select or type name..."
                    options={processorOptions}
                    value={processedBy}
                    onChange={setProcessedBy}
                  />
                </div>

                <div>
                  <label className={labelCls}>Order close date (FB & Chub)</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={orderCloseDate}
                    onChange={(e) => setOrderCloseDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          ) : (
            /* ITEM-WISE SPLIT / BACKLOG TABLE */
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-amber-50/70 border-b border-amber-200 px-4 py-2.5 text-xs font-semibold text-amber-900 flex items-center gap-2">
                <Clock className="h-3.5 w-3.5" />
                <span>Item-Wise Split Mode: Mark remaining items as Backlog or assign separate WH / Processor / Close Date</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3">Internal SKU</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3">Backlog?</th>
                      <th className="py-2.5 px-3 min-w-[150px]">SO #</th>
                      <th className="py-2.5 px-3">Assigned to (WH)</th>
                      <th className="py-2.5 px-3 min-w-[140px]">Processed by</th>
                      <th className="py-2.5 px-3">Order Close Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lineItems.map((li, idx) => (
                      <tr key={li.id || idx} className={li.backlog ? 'bg-amber-50/40' : ''}>
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{li.internalSku}</td>
                        <td className="py-2.5 px-3 text-right font-semibold">{li.orderQty}</td>
                        <td className="py-2.5 px-3">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={!canEdit}
                              checked={Boolean(li.backlog)}
                              onChange={(e) => handleLineChange(idx, 'backlog', e.target.checked)}
                              className="rounded border-slate-300 text-amber-600"
                            />
                            <span className="text-[11px] font-medium text-slate-700">Backlog</span>
                          </label>
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={li.soNumber || ''}
                            onChange={(e) => handleLineChange(idx, 'soNumber', e.target.value)}
                            className="w-full rounded border border-slate-200 px-2 py-1 font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3 min-w-[130px]">
                          <SearchableSelect
                            compact
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            allLabel="Select WH..."
                            options={whOptions}
                            value={li.assignedToWh || ''}
                            onChange={(val) => handleLineChange(idx, 'assignedToWh', val)}
                          />
                        </td>
                        <td className="py-2.5 px-3 min-w-[160px]">
                          <SearchableSelect
                            compact
                            allowCustom
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            allLabel="Select Processor..."
                            options={processorOptions}
                            value={li.processedBy || ''}
                            onChange={(val) => handleLineChange(idx, 'processedBy', val)}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="date"
                            disabled={!canEdit}
                            value={li.orderCloseDate || ''}
                            onChange={(e) => handleLineChange(idx, 'orderCloseDate', e.target.value)}
                            className="rounded border border-slate-200 px-2 py-1 text-xs"
                          />
                        </td>
                      </tr>
                    ))}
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
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save Fulfillment</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
