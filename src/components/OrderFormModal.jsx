import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Lock,
  ClipboardList
} from 'lucide-react';
import {
  evaluateLineVariation,
  computeCloseWithinDays,
  formatMonthMmmYy
} from '../utils/skuComparison';
import {
  computeOrderFinancials,
  getPortalProcessingFee
} from '../utils/fulfillmentCalc';
import SearchableSelect from './SearchableSelect';

export default function OrderFormModal({
  isOpen,
  onClose,
  onSave,
  initialOrder,
  skus = [],
  dropdowns = {},
  portalSettings = {},
  customFields = [],
  canEdit = true
}) {
  const portalOptions = dropdowns?.portalName?.options || ['The Home Depot (THD)'];

  const [formData, setFormData] = useState({});
  const [lineItems, setLineItems] = useState([]);

  useEffect(() => {
    if (!isOpen) return;

    if (initialOrder) {
      setFormData({
        ...initialOrder,
        customFieldValues: initialOrder.customFieldValues || {}
      });
      if (Array.isArray(initialOrder.lineItems) && initialOrder.lineItems.length > 0) {
        setLineItems(initialOrder.lineItems.map(li => ({ ...li })));
      } else {
        setLineItems([
          {
            id: `li-${Date.now()}`,
            internalSku: initialOrder.internalSku || '',
            orderQty: initialOrder.orderQty ?? '',
            unitPrice: initialOrder.unitPrice ?? '',
            orderValue: initialOrder.orderValue ?? '',
            expectedPayment: initialOrder.expectedPayment ?? ''
          }
        ]);
      }
    } else {
      const today = new Date().toISOString().slice(0, 10);
      setFormData({
        poNumber: '',
        soNumber: '',
        poDate: today,
        orderMonth: formatMonthMmmYy(today),
        zipCode: '',
        portalName: portalOptions[0] || '',
        orderDay: '',
        orderDueDay: '',
        assignedToWh: '',
        processedBy: '',
        orderCloseDate: '',
        closeWithinDays: '',
        penalty: '',
        customFieldValues: {}
      });
      setLineItems([
        {
          id: `li-${Date.now()}`,
          internalSku: '',
          orderQty: '',
          unitPrice: '',
          orderValue: '',
          expectedPayment: ''
        }
      ]);
    }
  }, [isOpen, initialOrder]);

  const orderCustomFields = customFields.filter(f => f.section === 'order_booking');

  const lineEvaluations = useMemo(() => {
    return lineItems.map(li => evaluateLineVariation(li, formData.portalName, skus));
  }, [lineItems, formData.portalName, skus]);

  const internalSkuOptions = useMemo(() => {
    const selectedPortal = String(formData.portalName || '').trim().toLowerCase();
    const scoped = selectedPortal
      ? skus.filter(s => String(s.portalName || '').trim().toLowerCase() === selectedPortal)
      : skus;

    const byCode = new Map();
    scoped.forEach(s => {
      const code = String(s.internalSkuCode || '').trim();
      if (!code) return;
      const key = code.toLowerCase();
      if (byCode.has(key)) return;
      const meta = [s.mirSkuCode, s.type || s.skuType].filter(Boolean).join(' • ');
      byCode.set(key, { value: code, label: meta ? `${code} (${meta})` : code });
    });
    return Array.from(byCode.values());
  }, [skus, formData.portalName]);

  const hasAnyVariation = lineEvaluations.some(ev => ev.hasVariation);

  if (!isOpen) return null;

  const handleFieldChange = (key, val) => {
    setFormData(prev => {
      const next = { ...prev, [key]: val };
      if (key === 'poDate' && !prev.orderMonthManual) {
        next.orderMonth = formatMonthMmmYy(val);
      }
      if (key === 'orderMonth') {
        next.orderMonthManual = true;
      }
      return next;
    });
    if (key === 'portalName') {
      setLineItems(prev => computeOrderFinancials({ portalName: val, lineItems: prev }, portalSettings).lineItems);
    }
  };

  const handleLineChange = (idx, key, val) => {
    setLineItems(prev => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], [key]: val };
      if (key === 'orderQty' || key === 'unitPrice') {
        return computeOrderFinancials({ portalName: formData.portalName, lineItems: copy }, portalSettings).lineItems;
      }
      return copy;
    });
  };

  const addLineItem = () => {
    setLineItems(prev => {
      const next = [
        ...prev,
        {
          id: `li-${Date.now()}-${prev.length + 1}`,
          internalSku: '',
          orderQty: '',
          unitPrice: '',
          orderValue: '',
          expectedPayment: ''
        }
      ];
      return computeOrderFinancials({ portalName: formData.portalName, lineItems: next }, portalSettings).lineItems;
    });
  };

  const removeLineItem = (idx) => {
    if (lineItems.length <= 1) return;
    setLineItems(prev => {
      const next = prev.filter((_, i) => i !== idx);
      return computeOrderFinancials({ portalName: formData.portalName, lineItems: next }, portalSettings).lineItems;
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canEdit) return;

    const totalQty = lineItems.reduce((sum, li) => sum + (Number(li.orderQty) || 0), 0);
    const financials = computeOrderFinancials(
      { portalName: formData.portalName, lineItems },
      portalSettings
    );

    const payload = {
      ...formData,
      internalSku: lineItems.map(l => l.internalSku).filter(Boolean).join(', '),
      orderQty: totalQty,
      unitPrice: lineItems[0]?.unitPrice ?? '',
      orderValue: financials.orderValue,
      expectedPayment: financials.expectedPayment,
      platformProcessingFee: financials.platformProcessingFee,
      lineItems: financials.lineItems,
      closeWithinDays: computeCloseWithinDays(formData.poDate, formData.orderCloseDate)
    };

    onSave(payload);
  };

  const processingFee = getPortalProcessingFee(portalSettings, formData.portalName);
  const liveFinancials = computeOrderFinancials({ portalName: formData.portalName, lineItems }, portalSettings);

  const inputCls =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500';
  const labelCls = 'block text-[11px] font-semibold text-slate-600 mb-1';

  const closeWithinDaysDisplay = computeCloseWithinDays(formData.poDate, formData.orderCloseDate);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-4xl flex-col bg-white shadow-2xl border-l border-slate-200">
        {/* Clean Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  {initialOrder ? `Order Booking: #${formData.poNumber}` : 'New Order Booking'}
                </h2>
                {hasAnyVariation ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                    <AlertTriangle className="h-3 w-3" />
                    SKU Master Variation Flagged
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" />
                    Matches SKU Master
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Module 1 • Book PO & line items (no assumed auto-calculations)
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
          {/* 1. Order Booking Header Fields */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Order Booking Header
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
              <div>
                <label className={labelCls}>PO Number *</label>
                <input
                  type="text"
                  required
                  disabled={!canEdit}
                  value={formData.poNumber || ''}
                  onChange={(e) => handleFieldChange('poNumber', e.target.value)}
                  placeholder="e.g. THD-8947219"
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>SO Number</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={formData.soNumber || ''}
                  onChange={(e) => handleFieldChange('soNumber', e.target.value)}
                  placeholder="e.g. SO-2026-9041"
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>PO Date *</label>
                <input
                  type="date"
                  required
                  disabled={!canEdit}
                  value={formData.poDate || ''}
                  onChange={(e) => handleFieldChange('poDate', e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Order Month (mmm-yy)</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={formData.orderMonth || ''}
                  onChange={(e) => handleFieldChange('orderMonth', e.target.value)}
                  placeholder="Nov-26"
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>ZIP Code</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={formData.zipCode || ''}
                  onChange={(e) => handleFieldChange('zipCode', e.target.value)}
                  placeholder="e.g. 30301"
                  className={inputCls}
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
                  value={formData.portalName || ''}
                  onChange={(val) => handleFieldChange('portalName', val)}
                />
              </div>
            </div>
          </section>

          {/* 2. Line Items + SKU Master Variation Check */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Order Line Items ({lineItems.length})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Showing {internalSkuOptions.length} SKU(s) for <span className="font-semibold text-slate-600">{formData.portalName || 'All Portals'}</span> • Every SKU & Unit Price is automatically compared against SKU Master
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={addLineItem}
                  className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add SKU Line</span>
                </button>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 w-8">#</th>
                    <th className="py-2.5 px-3 min-w-[180px]">Internal SKU *</th>
                    <th className="py-2.5 px-3 w-24">Order Qty *</th>
                    <th className="py-2.5 px-3 w-28">Unit Price *</th>
                    <th className="py-2.5 px-3 w-28">Order Value</th>
                    <th className="py-2.5 px-3 w-32">Expected Payment</th>
                    <th className="py-2.5 px-3">SKU Master Check</th>
                    {canEdit && <th className="py-2.5 px-2 w-10"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lineItems.map((li, idx) => {
                    const ev = lineEvaluations[idx];
                    return (
                      <tr key={li.id} className={ev?.hasVariation ? 'bg-rose-50/40' : 'bg-white'}>
                        <td className="py-2.5 px-3 text-slate-400 font-medium">{idx + 1}</td>
                        <td className="py-2.5 px-3 min-w-[210px]">
                          <SearchableSelect
                            compact
                            allowCustom
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            allLabel="Select Internal SKU..."
                            options={internalSkuOptions}
                            value={li.internalSku || ''}
                            onChange={(val) => handleLineChange(idx, 'internalSku', val)}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            step="any"
                            required
                            disabled={!canEdit}
                            value={li.orderQty ?? ''}
                            onChange={(e) => handleLineChange(idx, 'orderQty', e.target.value)}
                            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            step="any"
                            required
                            disabled={!canEdit}
                            value={li.unitPrice ?? ''}
                            onChange={(e) => handleLineChange(idx, 'unitPrice', e.target.value)}
                            className={`w-full rounded-md border px-2.5 py-1.5 text-xs focus:outline-none disabled:bg-slate-100 ${
                              ev?.priceDiff !== null && ev?.priceDiff !== undefined
                                ? 'border-rose-300 bg-rose-50 text-rose-900 font-semibold'
                                : 'border-slate-200 bg-white text-slate-900 focus:border-indigo-500'
                            }`}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            value={li.orderValue ?? ''}
                            onChange={(e) => handleLineChange(idx, 'orderValue', e.target.value)}
                            placeholder="Qty × Price"
                            className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            value={li.expectedPayment ?? ''}
                            onChange={(e) => handleLineChange(idx, 'expectedPayment', e.target.value)}
                            placeholder={`Value − $${processingFee.toFixed(2)}`}
                            className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          {!String(li.internalSku || '').trim() ? (
                            <span className="text-[11px] text-slate-400">Select SKU to verify</span>
                          ) : ev?.hasVariation ? (
                            <div className="space-y-0.5">
                              {ev.reasons.map((r, rIdx) => (
                                <div key={rIdx} className="flex items-start gap-1 text-[11px] font-medium text-rose-700">
                                  <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                                  <span>{r}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Matched ({ev?.matchedSku?.unitPrice})</span>
                            </span>
                          )}
                        </td>
                        {canEdit && (
                          <td className="py-2.5 px-2 text-center">
                            {lineItems.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeLineItem(idx)}
                                className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-700"
                                title="Remove line"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs">
              <div className="text-slate-600">
                <span className="font-semibold text-slate-800">Auto Calculation:</span> Order Value = Qty × Unit Price • Expected Payment = Order Value − Platform Processing Fee (
                <span className="font-mono font-semibold text-indigo-700">${processingFee.toFixed(2)}</span> for {formData.portalName || 'Portal'})
              </div>
              <div className="flex items-center gap-4 font-mono">
                <span className="text-slate-700">
                  Order Value: <strong>{liveFinancials.orderValue !== '' ? `$${Number(liveFinancials.orderValue).toFixed(2)}` : '—'}</strong>
                </span>
                <span className="text-emerald-700">
                  Expected Amount: <strong>{liveFinancials.expectedPayment !== '' ? `$${Number(liveFinancials.expectedPayment).toFixed(2)}` : '—'}</strong>
                </span>
              </div>
            </div>
          </section>

          {/* 3. Order Fulfillment Tag (STRICTLY VIEW-ONLY inside Order Tab) */}
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Order Fulfillment (View Only)
                </h3>
              </div>
              <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                Updated via Order Fulfillment & Penalty Modules
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className={labelCls}>Order Day</label>
                <input type="text" disabled value={formData.orderDay || '—'} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Due Date</label>
                <input type="text" disabled value={formData.dueDate || '—'} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Order Due Day</label>
                <input type="text" disabled value={formData.orderDueDay || '—'} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Assigned to (WH)</label>
                <input type="text" disabled value={formData.assignedToWh || '—'} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Processed by</label>
                <input type="text" disabled value={formData.processedBy || '—'} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Order close date (FB & Chub)</label>
                <input type="text" disabled value={formData.orderCloseDate || '—'} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Close within Days</label>
                <input
                  type="text"
                  disabled
                  value={closeWithinDaysDisplay !== '' ? `${closeWithinDaysDisplay} days` : '—'}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Penalty</label>
                <input
                  type="text"
                  disabled
                  value={formData.penalty !== '' && formData.penalty !== undefined ? formData.penalty : '—'}
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* 4. Dynamic Custom Fields for Order Booking */}
          {orderCustomFields.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-1.5">
                Custom Order Booking Fields
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {orderCustomFields.map(cf => (
                  <div key={cf.id}>
                    <label className={labelCls}>{cf.label}</label>
                    <input
                      type={cf.type === 'number' ? 'number' : cf.type === 'date' ? 'date' : 'text'}
                      disabled={!canEdit}
                      value={formData.customFieldValues?.[cf.key] ?? ''}
                      onChange={(e) =>
                        setFormData(prev => ({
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
              <span>{initialOrder ? 'Save Changes' : 'Book Order'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
