import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  Warehouse,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck
} from 'lucide-react';
import SearchableSelect from './SearchableSelect';
import {
  PHYSICAL_STATUS_OPTIONS,
  CLAIM_STATUS_OPTIONS,
  derivePhysicalStatusFromQuantities,
  assessClaimEligibility
} from '../utils/returnsCalc';

export default function PhysicalReturnModal({
  isOpen,
  onClose,
  onSaveQc,
  initialEntry = null,
  dropdowns = {},
  canEdit = true
}) {
  const [physicalStatus, setPhysicalStatus] = useState('Awaiting Receipt');
  const [receivedWh, setReceivedWh] = useState('');
  const [physicalReceivedDate, setPhysicalReceivedDate] = useState('');
  const [physicalTrackingId, setPhysicalTrackingId] = useState('');
  const [goodQty, setGoodQty] = useState('');
  const [badQty, setBadQty] = useState('');
  const [qcInspectedBy, setQcInspectedBy] = useState('');
  const [qcNotes, setQcNotes] = useState('');
  const [claimStatus, setClaimStatus] = useState('');
  const [claimStatusManual, setClaimStatusManual] = useState(false);
  const [claimRef, setClaimRef] = useState('');

  const whOptions = dropdowns?.assignedToWh?.options || ['CA', 'NJ', 'TX', 'FL'];
  const processorOptions = dropdowns?.processedBy?.options || [];

  useEffect(() => {
    if (!isOpen || !initialEntry) return;
    setPhysicalStatus(initialEntry.physicalStatus || 'Awaiting Receipt');
    setReceivedWh(initialEntry.receivedWh || '');
    setPhysicalReceivedDate(initialEntry.physicalReceivedDate || new Date().toISOString().slice(0, 10));
    setPhysicalTrackingId(initialEntry.physicalTrackingId || '');
    setGoodQty(initialEntry.goodQty ?? 0);
    setBadQty(initialEntry.badQty ?? 0);
    setQcInspectedBy(initialEntry.qcInspectedBy || '');
    setQcNotes(initialEntry.qcNotes || '');
    setClaimStatus(initialEntry.claimStatus || 'Awaiting WH QC');
    setClaimStatusManual(Boolean(initialEntry.claimStatusManual));
    setClaimRef(initialEntry.claimRef || '');
  }, [isOpen, initialEntry]);

  const liveAssessment = useMemo(() => {
    if (!initialEntry) return null;
    const g = goodQty === '' ? 0 : Number(goodQty) || 0;
    const b = badQty === '' ? 0 : Number(badQty) || 0;
    const derivedPhysStatus = derivePhysicalStatusFromQuantities({
      returned: initialEntry.returned,
      physicalStatus,
      returnQty: initialEntry.returnQty,
      goodQty: g,
      badQty: b
    });
    return {
      derivedPhysStatus,
      ...assessClaimEligibility({
        ...initialEntry,
        goodQty: g,
        badQty: b,
        physicalStatus: derivedPhysStatus
      })
    };
  }, [initialEntry, goodQty, badQty, physicalStatus]);

  if (!isOpen || !initialEntry) return null;

  const inputCls =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100';
  const labelCls = 'block text-[11px] font-semibold text-slate-600 mb-1';

  const handleQtyChange = (type, val) => {
    const nextG = type === 'good' ? val : goodQty;
    const nextB = type === 'bad' ? val : badQty;
    if (type === 'good') setGoodQty(val);
    if (type === 'bad') setBadQty(val);

    const gNum = nextG === '' ? 0 : Number(nextG) || 0;
    const bNum = nextB === '' ? 0 : Number(nextB) || 0;
    const nextPhys = derivePhysicalStatusFromQuantities({
      returned: initialEntry.returned,
      physicalStatus: physicalStatus === 'Not Received (Carrier Loss)' ? 'Not Received (Carrier Loss)' : 'Received - Pending QC',
      returnQty: initialEntry.returnQty,
      goodQty: gNum,
      badQty: bNum
    });
    setPhysicalStatus(nextPhys);
    if (!claimStatusManual) {
      const nextAssess = assessClaimEligibility({
        ...initialEntry,
        goodQty: gNum,
        badQty: bNum,
        physicalStatus: nextPhys
      });
      setClaimStatus(nextAssess.recommendedClaimStatus);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canEdit) return;
    onSaveQc(initialEntry.id, {
      physicalStatus,
      receivedWh,
      physicalReceivedDate,
      physicalTrackingId,
      goodQty: goodQty === '' ? 0 : Number(goodQty) || 0,
      badQty: badQty === '' ? 0 : Number(badQty) || 0,
      qcInspectedBy,
      qcNotes,
      claimStatus,
      claimStatusManual,
      claimRef
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/50 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Warehouse className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                WH Physical Return Inspection — {initialEntry.poNumber || 'Regular Merchandise'}
              </h2>
              <p className="text-xs text-slate-500">
                Verify physical receipt vs RTV/Email Qty, split Good vs Bad Qty, & determine Claim eligibility
              </p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Reference Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">RTV / Source</div>
              <div className="font-mono font-bold text-slate-800">{initialEntry.rtvNumber || initialEntry.sourceChannel}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Internal SKU</div>
              <div className="font-mono font-semibold text-slate-800">{initialEntry.internalSku || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Expected RTV Qty</div>
              <div className="font-bold text-indigo-700">{initialEntry.returnQty || 0} units</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Ext. Return Cost</div>
              <div className="font-bold text-rose-700">${Number(initialEntry.extendedReturnCost || 0).toFixed(2)}</div>
            </div>
          </div>

          {/* Live Auto Claim Assessment Banner */}
          {liveAssessment && (
            <div
              className={`rounded-xl border p-4 text-xs flex items-start gap-2.5 ${
                liveAssessment.claimEligible
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : liveAssessment.claimEligibilityLabel === 'No Claim Needed'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              {liveAssessment.claimEligible ? (
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              ) : liveAssessment.claimEligibilityLabel === 'No Claim Needed' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-bold">
                  Claim Routing Assessment: {liveAssessment.claimEligibilityLabel}
                </div>
                <div className="text-[11px]">{liveAssessment.claimReason}</div>
                <div className="text-[11px] font-medium">
                  Physically Received: <b>{liveAssessment.totalPhysicalQty}</b> / {initialEntry.returnQty || 0} expected
                  {liveAssessment.shortQty > 0 && (
                    <span className="ml-2 font-bold text-rose-700">• Short / Missing: {liveAssessment.shortQty}</span>
                  )}
                  {liveAssessment.overReceivedQty > 0 && (
                    <span className="ml-2 font-bold text-amber-700">• Over-Received: +{liveAssessment.overReceivedQty}</span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Physical Quantities (Good vs Bad) */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-900">
              Warehouse Physical Count & Condition Split
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls}>Good Qty (Restockable) *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  disabled={!canEdit}
                  value={goodQty}
                  onChange={(e) => handleQtyChange('good', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Bad Qty (Damaged → Claim) *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  disabled={!canEdit}
                  value={badQty}
                  onChange={(e) => handleQtyChange('bad', e.target.value)}
                  className={`${inputCls} ${Number(badQty) > 0 ? 'border-rose-300 bg-rose-50 font-bold text-rose-800' : ''}`}
                />
              </div>
              <div>
                <label className={labelCls}>Physical Verification Status</label>
                <SearchableSelect
                  disabled={!canEdit}
                  multiple={false}
                  allowAll={false}
                  options={PHYSICAL_STATUS_OPTIONS}
                  value={physicalStatus}
                  onChange={(val) => {
                    setPhysicalStatus(val);
                    if (!claimStatusManual) {
                      const nextAssess = assessClaimEligibility({
                        ...initialEntry,
                        goodQty: goodQty === '' ? 0 : Number(goodQty) || 0,
                        badQty: badQty === '' ? 0 : Number(badQty) || 0,
                        physicalStatus: val
                      });
                      setClaimStatus(nextAssess.recommendedClaimStatus);
                    }
                  }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Received Warehouse (WH)</label>
              <SearchableSelect
                allowCustom
                disabled={!canEdit}
                multiple={false}
                allowAll={false}
                allLabel="Select WH..."
                options={whOptions}
                value={receivedWh}
                onChange={setReceivedWh}
              />
            </div>
            <div>
              <label className={labelCls}>Physical Received Date</label>
              <input
                type="date"
                disabled={!canEdit}
                value={physicalReceivedDate}
                onChange={(e) => setPhysicalReceivedDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Reverse / Return Tracking #</label>
              <input
                type="text"
                disabled={!canEdit}
                value={physicalTrackingId}
                onChange={(e) => setPhysicalTrackingId(e.target.value)}
                placeholder="Inbound carrier tracking #"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>QC Inspected By</label>
              <SearchableSelect
                allowCustom
                disabled={!canEdit}
                multiple={false}
                allowAll={false}
                allLabel="Select or type inspector..."
                options={processorOptions}
                value={qcInspectedBy}
                onChange={setQcInspectedBy}
              />
            </div>
            <div>
              <label className={labelCls}>Claim Cycle Status</label>
              <SearchableSelect
                disabled={!canEdit}
                multiple={false}
                allowAll={false}
                options={CLAIM_STATUS_OPTIONS}
                value={claimStatus}
                onChange={(val) => {
                  setClaimStatus(val);
                  setClaimStatusManual(true);
                }}
              />
            </div>
            <div>
              <label className={labelCls}>Claim Reference # (If Filed)</label>
              <input
                type="text"
                disabled={!canEdit}
                value={claimRef}
                onChange={(e) => setClaimRef(e.target.value)}
                placeholder="e.g. CLM-2026-881"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>WH QC Inspection Notes / Photo Findings</label>
            <textarea
              rows={3}
              disabled={!canEdit}
              value={qcNotes}
              onChange={(e) => setQcNotes(e.target.value)}
              placeholder="Note broken tiles, crushed packaging, missing pieces, carrier claim photos..."
              className={inputCls}
            />
          </div>
        </form>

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
              <span>Save WH Physical QC</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
