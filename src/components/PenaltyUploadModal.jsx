import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight
} from 'lucide-react';
import SearchableSelect from './SearchableSelect';
import { normalizePoLookupKey } from '../utils/fulfillmentCalc';

function findHeaderRowIndex(matrix) {
  const keywords = ['po', 'order', 'penalty', 'amount', 'chargeback', 'deduction', 'reason', 'ref'];
  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const row = matrix[i] || [];
    const nonEmpty = row.map(c => String(c || '').trim()).filter(Boolean);
    if (nonEmpty.length < 2) continue;
    const joined = nonEmpty.join(' ').toLowerCase();
    if (keywords.filter(kw => joined.includes(kw)).length >= 2) return i;
  }
  return 0;
}

function guessCol(headers, aliases) {
  return (
    headers.find(h => {
      const c = h.toLowerCase().trim();
      return aliases.some(a => c === a || c.includes(a));
    }) || ''
  );
}

export default function PenaltyUploadModal({
  isOpen,
  onClose,
  orders = [],
  portals = [],
  onApplyPenaltyUpdates
}) {
  const [step, setStep] = useState(1);
  const [selectedPortal, setSelectedPortal] = useState(portals[0] || 'The Home Depot (THD)');
  const [fileData, setFileData] = useState(null);
  const [colMap, setColMap] = useState({
    poNumber: '',
    platformPenaltyAmount: '',
    platformPenaltyRef: '',
    penaltyNotes: ''
  });
  const [previewTab, setPreviewTab] = useState('matched');
  const [error, setError] = useState('');

  const portalChoices = useMemo(() => {
    const base = portals.length > 0 ? portals : ['The Home Depot (THD)', "Lowe's"];
    return ['All Portals (Match Any PO#)', ...base];
  }, [portals]);

  const effectivePortal = selectedPortal === 'All Portals (Match Any PO#)' ? 'ALL' : selectedPortal;

  const { orderByExactPoMap, orderByBasePoMap } = useMemo(() => {
    const exact = new Map();
    const base = new Map();
    orders.forEach(o => {
      if (effectivePortal !== 'ALL' && o.portalName !== effectivePortal) return;
      const key = String(o.poNumber || '').trim().toLowerCase();
      if (key) exact.set(key, o);
      const baseKey = normalizePoLookupKey(o.poNumber);
      if (baseKey && !base.has(baseKey)) base.set(baseKey, o);
    });
    return { orderByExactPoMap: exact, orderByBasePoMap: base };
  }, [orders, effectivePortal]);

  const previewRows = useMemo(() => {
    if (step !== 2 || !fileData || !colMap.poNumber || !colMap.platformPenaltyAmount) return [];

    // Aggregate in case a PO appears on multiple penalty rows in the platform sheet
    const grouped = new Map();
    fileData.rows.forEach(row => {
      const po = String(row[colMap.poNumber] || '').trim();
      if (!po) return;
      const rawAmt = row[colMap.platformPenaltyAmount];
      const amt = rawAmt !== '' && rawAmt !== undefined ? Math.abs(Number(String(rawAmt).replace(/[^0-9.-]/g, '')) || 0) : 0;
      const ref = colMap.platformPenaltyRef ? String(row[colMap.platformPenaltyRef] || '').trim() : '';
      const notes = colMap.penaltyNotes ? String(row[colMap.penaltyNotes] || '').trim() : '';

      const key = po.toLowerCase();
      if (!grouped.has(key)) {
        grouped.set(key, {
          poNumber: po,
          platformPenaltyAmount: amt,
          platformPenaltyRef: ref,
          penaltyNotes: notes
        });
      } else {
        const prev = grouped.get(key);
        prev.platformPenaltyAmount = Number((prev.platformPenaltyAmount + amt).toFixed(2));
        if (ref && !prev.platformPenaltyRef.includes(ref)) {
          prev.platformPenaltyRef = [prev.platformPenaltyRef, ref].filter(Boolean).join(', ');
        }
        if (notes && !prev.penaltyNotes.includes(notes)) {
          prev.penaltyNotes = [prev.penaltyNotes, notes].filter(Boolean).join('; ');
        }
      }
    });

    return Array.from(grouped.values()).map(item => {
      const poKey = item.poNumber.toLowerCase();
      const baseKey = normalizePoLookupKey(item.poNumber);
      const existing = orderByExactPoMap.get(poKey) || (baseKey ? orderByBasePoMap.get(baseKey) : undefined);
      if (!existing) {
        return { ...item, matched: false };
      }
      const calcPenalty = existing.penalty === '' || existing.penalty === undefined ? 0 : Number(existing.penalty) || 0;
      const variance = Number((item.platformPenaltyAmount - calcPenalty).toFixed(2));
      return {
        ...item,
        matched: true,
        existing,
        calcPenalty,
        variance
      };
    });
  }, [step, fileData, colMap, orderByExactPoMap, orderByBasePoMap]);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setStep(1);
    setFileData(null);
    setError('');
    onClose();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const sheet = wb.SheetNames[0];
      const matrix = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, defval: '' });
      if (!matrix || matrix.length < 2) {
        setError('No tabular rows found in the uploaded file.');
        return;
      }
      const headerIdx = findHeaderRowIndex(matrix);
      const headers = matrix[headerIdx].map(h => String(h || '').trim()).filter(Boolean);
      const rows = [];
      for (let i = headerIdx + 1; i < matrix.length; i++) {
        const arr = matrix[i];
        if (!arr || arr.every(c => String(c || '').trim() === '')) continue;
        const obj = {};
        matrix[headerIdx].forEach((hdr, idx) => {
          const clean = String(hdr || '').trim();
          if (clean) obj[clean] = arr[idx] !== undefined ? arr[idx] : '';
        });
        rows.push(obj);
      }

      setFileData({ fileName: file.name, headers, rows });
      setColMap({
        poNumber: guessCol(headers, ['po number', 'po#', 'po #', 'customer po', 'po no']),
        platformPenaltyAmount: guessCol(headers, ['penalty', 'amount', 'chargeback', 'deduction', 'fee']),
        platformPenaltyRef: guessCol(headers, ['ref', 'chargeback id', 'deduction id', 'claim']),
        penaltyNotes: guessCol(headers, ['reason', 'note', 'comment', 'description'])
      });
      setStep(2);
    } catch (err) {
      setError(`Could not parse file: ${err.message}`);
    }
  };

  const handleApply = () => {
    const matched = previewRows.filter(r => r.matched);
    onApplyPenaltyUpdates(matched, effectivePortal);
    resetAndClose();
  };

  const matchedCount = previewRows.filter(r => r.matched).length;
  const varianceCount = previewRows.filter(r => r.matched && Math.abs(r.variance) > 0.001).length;
  const unmatchedCount = previewRows.filter(r => !r.matched).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Upload Platform Penalty Report (Excel / CSV)
              </h2>
              <p className="text-[11px] text-slate-500">
                Maps platform penalty amounts against PO# and automatically flags overcharges & variances
              </p>
            </div>
          </div>
          <button type="button" onClick={resetAndClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <SearchableSelect
                  label="Select Portal for Penalty File"
                  options={portalChoices}
                  value={selectedPortal}
                  onChange={setSelectedPortal}
                  multiple={false}
                  allowAll={false}
                  allLabel="Select Portal..."
                />
              </div>

              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-10 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/20 transition-colors">
                <UploadCloud className="h-10 w-10 text-rose-500 mb-2" />
                <span className="text-xs font-semibold text-slate-800">
                  Click to upload Platform Penalty Excel (.xlsx, .xls) or CSV
                </span>
                <span className="text-[11px] text-slate-400 mt-1">
                  Requires PO Number & Penalty Amount columns
                </span>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
              </label>
            </div>
          )}

          {step === 2 && fileData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">PO Number Column *</label>
                  <SearchableSelect
                    compact
                    multiple={false}
                    allowAll={false}
                    allLabel="-- Select --"
                    options={fileData.headers}
                    value={colMap.poNumber}
                    onChange={(val) => setColMap(p => ({ ...p, poNumber: val }))}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Platform Penalty Amount *</label>
                  <SearchableSelect
                    compact
                    multiple={false}
                    allowAll={false}
                    allLabel="-- Select --"
                    options={fileData.headers}
                    value={colMap.platformPenaltyAmount}
                    onChange={(val) => setColMap(p => ({ ...p, platformPenaltyAmount: val }))}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Chargeback Ref (Optional)</label>
                  <SearchableSelect
                    compact
                    multiple={false}
                    allowAll={false}
                    allLabel="-- Skip --"
                    options={fileData.headers}
                    value={colMap.platformPenaltyRef}
                    onChange={(val) => setColMap(p => ({ ...p, platformPenaltyRef: val }))}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Reason / Notes (Optional)</label>
                  <SearchableSelect
                    compact
                    multiple={false}
                    allowAll={false}
                    allLabel="-- Skip --"
                    options={fileData.headers}
                    value={colMap.penaltyNotes}
                    onChange={(val) => setColMap(p => ({ ...p, penaltyNotes: val }))}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">Penalty Reconciliation Preview ({fileData.fileName})</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('matched')}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                      (matchedCount === 0 && previewTab === 'matched' ? 'all' : previewTab) === 'matched'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Matched POs ({matchedCount})
                  </button>
                  {varianceCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                      <AlertTriangle className="h-3 w-3" /> {varianceCount} Variances
                    </span>
                  )}
                  {unmatchedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setPreviewTab('unmatched')}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                        previewTab === 'unmatched'
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      Extra in CSV / Not Booked ({unmatchedCount})
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-60 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Match</th>
                      <th className="py-2 px-3">PO Number</th>
                      <th className="py-2 px-3">Portal</th>
                      <th className="py-2 px-3 text-right">Order Value</th>
                      <th className="py-2 px-3 text-right">Calculated Penalty</th>
                      <th className="py-2 px-3 text-right">Platform Charged</th>
                      <th className="py-2 px-3 text-right">Variance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(matchedCount > 0 && previewTab === 'matched'
                      ? previewRows.filter(r => r.matched)
                      : previewTab === 'unmatched'
                      ? previewRows.filter(r => !r.matched)
                      : [...previewRows.filter(r => r.matched), ...previewRows.filter(r => !r.matched)]
                    ).slice(0, 60).map((r, i) => (
                      <tr key={i} className={!r.matched ? 'bg-amber-50/40' : Math.abs(r.variance) > 0.001 ? 'bg-rose-50/40' : ''}>
                        <td className="py-2 px-3">
                          {r.matched ? (
                            <span className="font-semibold text-emerald-700">Matched</span>
                          ) : (
                            <span className="font-semibold text-amber-700">Not Found</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900">{r.poNumber}</td>
                        <td className="py-2 px-3 text-slate-600">{r.existing?.portalName || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono">{r.existing?.orderValue ?? '—'}</td>
                        <td className="py-2 px-3 text-right font-mono">{r.matched ? r.calcPenalty : '—'}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{r.platformPenaltyAmount}</td>
                        <td className={`py-2 px-3 text-right font-mono font-bold ${
                          !r.matched ? 'text-slate-400' : r.variance > 0 ? 'text-rose-600' : r.variance < 0 ? 'text-amber-600' : 'text-emerald-700'
                        }`}>
                          {r.matched ? (r.variance > 0 ? `+${r.variance}` : r.variance) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Choose Different File
            </button>
          ) : <div />}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            {step === 2 && (
              <button
                type="button"
                disabled={matchedCount === 0}
                onClick={handleApply}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <span>Apply Penalty Data ({matchedCount} POs)</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
