import React, { useState, useEffect } from 'react';
import { X, Save, AlertTriangle } from 'lucide-react';
import SearchableSelect from './SearchableSelect';

const DISPUTE_STATUSES = [
  'Pending Review',
  'Matched',
  'Dispute Raised',
  'Waived / Credited',
  'Accepted'
];

export default function PenaltyDrawerModal({
  isOpen,
  onClose,
  onSave,
  initialOrder,
  canEdit = true
}) {
  const [platformPenaltyAmount, setPlatformPenaltyAmount] = useState('');
  const [platformPenaltyRef, setPlatformPenaltyRef] = useState('');
  const [penaltyDisputeStatus, setPenaltyDisputeStatus] = useState('Pending Review');
  const [penaltyNotes, setPenaltyNotes] = useState('');

  useEffect(() => {
    if (!isOpen || !initialOrder) return;
    setPlatformPenaltyAmount(
      initialOrder.platformPenaltyAmount !== undefined && initialOrder.platformPenaltyAmount !== ''
        ? initialOrder.platformPenaltyAmount
        : ''
    );
    setPlatformPenaltyRef(initialOrder.platformPenaltyRef || '');
    setPenaltyDisputeStatus(initialOrder.penaltyDisputeStatus || 'Pending Review');
    setPenaltyNotes(initialOrder.penaltyNotes || '');
  }, [isOpen, initialOrder]);

  if (!isOpen || !initialOrder) return null;

  const calcNum = initialOrder.penalty === '' || initialOrder.penalty === undefined ? 0 : Number(initialOrder.penalty) || 0;
  const hasPlatform = platformPenaltyAmount !== '' && platformPenaltyAmount !== null;
  const liveVariance = hasPlatform ? Number(((Number(platformPenaltyAmount) || 0) - calcNum).toFixed(2)) : '';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canEdit) return;
    onSave(initialOrder.id, {
      platformPenaltyAmount: hasPlatform ? Number(platformPenaltyAmount) : '',
      platformPenaltyRef: platformPenaltyRef.trim(),
      penaltyDisputeStatus,
      penaltyNotes: penaltyNotes.trim()
    });
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl border-l border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Penalty Audit: PO #{initialOrder.poNumber}
              </h2>
              <p className="text-[11px] text-slate-500">
                {initialOrder.portalName} • WH: {initialOrder.assignedToWh || '—'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Read-only System Calculation Comparison */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Due Date</div>
              <div className="mt-0.5 font-semibold text-slate-800">{initialOrder.dueDate || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Close Date</div>
              <div className="mt-0.5 font-semibold text-slate-800">{initialOrder.orderCloseDate || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">Days Late</div>
              <div className="mt-0.5 font-bold text-rose-600">{initialOrder.daysLate || 0} d</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">
                Calc Penalty ({initialOrder.portalPenaltyPercent || 0}%)
              </div>
              <div className="mt-0.5 font-mono font-bold text-slate-900">{calcNum}</div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Platform Charged Penalty Amount
                </label>
                <input
                  type="number"
                  step="any"
                  disabled={!canEdit}
                  value={platformPenaltyAmount}
                  onChange={(e) => setPlatformPenaltyAmount(e.target.value)}
                  placeholder="Enter amount from portal report"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Variance (Platform − Calculated)
                </label>
                <input
                  type="text"
                  disabled
                  value={
                    liveVariance === ''
                      ? '—'
                      : liveVariance > 0
                      ? `+${liveVariance} (Overcharged)`
                      : liveVariance < 0
                      ? `${liveVariance} (Lower)`
                      : '0 (Matched)'
                  }
                  className={`${inputCls} font-mono font-semibold`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Chargeback / Deduction Ref #
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={platformPenaltyRef}
                  onChange={(e) => setPlatformPenaltyRef(e.target.value)}
                  placeholder="e.g. CB-99201"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Dispute / Review Status
                </label>
                <SearchableSelect
                  disabled={!canEdit}
                  multiple={false}
                  allowAll={false}
                  allLabel="Select Status..."
                  options={DISPUTE_STATUSES}
                  value={penaltyDisputeStatus}
                  onChange={setPenaltyDisputeStatus}
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Penalty Notes / Dispute Reason
              </label>
              <textarea
                rows={3}
                disabled={!canEdit}
                value={penaltyNotes}
                onChange={(e) => setPenaltyNotes(e.target.value)}
                placeholder="Add carrier pickup delay note, dispute ticket ID, etc."
                className={inputCls}
              />
            </div>
          </div>
        </form>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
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
              <span>Save Penalty Audit</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
