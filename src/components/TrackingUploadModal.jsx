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
import { buildTrackingPackagesFromStrings, normalizeExcelDate, normalizePoLookupKey } from '../utils/fulfillmentCalc';

function normalizeDateString(rawVal) {
  return normalizeExcelDate(rawVal);
}

function findHeaderRowIndex(matrix) {
  const keywords = ['po', 'so', 'tracking', 'awb', 'pro', 'carrier', 'zip', 'dod', 'delivery', 'comment'];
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
  for (const alias of aliases) {
    const exact = headers.find(h => h.toLowerCase().trim() === alias);
    if (exact) return exact;
  }
  for (const alias of aliases) {
    const partial = headers.find(h => h.toLowerCase().trim().includes(alias));
    if (partial) return partial;
  }
  return '';
}

export default function TrackingUploadModal({
  isOpen,
  onClose,
  orders = [],
  portals = [],
  onApplyTrackingUpload
}) {
  const [step, setStep] = useState(1);
  const [selectedPortal, setSelectedPortal] = useState('All Portals (Match Any)');
  const [fileData, setFileData] = useState(null);
  const [colMap, setColMap] = useState({
    poNumber: '',
    soNumber: '',
    forwardTrackingId: '',
    carrier: '',
    zipCode: '',
    expectedDod: '',
    status: '',
    deliveryDate: '',
    comments: ''
  });
  const [previewTab, setPreviewTab] = useState('matched');
  const [error, setError] = useState('');

  const portalChoices = useMemo(() => {
    const base = portals.length > 0 ? portals : ['The Home Depot (THD)', "Lowe's"];
    return ['All Portals (Match Any)', ...base];
  }, [portals]);

  const effectivePortal = selectedPortal === 'All Portals (Match Any)' ? 'ALL' : selectedPortal;

  const { byExactPo, byBasePo, byExactSo, byBaseSo } = useMemo(() => {
    const epMap = new Map();
    const bpMap = new Map();
    const esMap = new Map();
    const bsMap = new Map();
    orders.forEach(o => {
      if (effectivePortal !== 'ALL' && o.portalName !== effectivePortal) return;
      const pk = String(o.poNumber || '').trim().toLowerCase();
      const bpk = normalizePoLookupKey(o.poNumber);
      const sk = String(o.soNumber || '').trim().toLowerCase();
      const bsk = normalizePoLookupKey(o.soNumber);
      if (pk) epMap.set(pk, o);
      if (bpk && !bpMap.has(bpk)) bpMap.set(bpk, o);
      if (sk) esMap.set(sk, o);
      if (bsk && !bsMap.has(bsk)) bsMap.set(bsk, o);
    });
    return { byExactPo: epMap, byBasePo: bpMap, byExactSo: esMap, byBaseSo: bsMap };
  }, [orders, effectivePortal]);

  const previewRows = useMemo(() => {
    if (step !== 2 || !fileData) return [];

    return fileData.rows
      .map(row => {
        const poNumber = colMap.poNumber ? String(row[colMap.poNumber] || '').trim() : '';
        const soNumber = colMap.soNumber ? String(row[colMap.soNumber] || '').trim() : '';
        const forwardTrackingId = colMap.forwardTrackingId ? String(row[colMap.forwardTrackingId] || '').trim() : '';
        const carrier = colMap.carrier ? String(row[colMap.carrier] || '').trim() : '';
        const zipCode = colMap.zipCode ? String(row[colMap.zipCode] || '').trim() : '';
        const expectedDod = colMap.expectedDod ? normalizeDateString(row[colMap.expectedDod]) : '';
        const status = colMap.status ? String(row[colMap.status] || '').trim() : '';
        const deliveryDate = colMap.deliveryDate ? normalizeDateString(row[colMap.deliveryDate]) : '';
        const comments = colMap.comments ? String(row[colMap.comments] || '').trim() : '';

        if (!poNumber && !soNumber) return null;

        const poLow = poNumber.toLowerCase();
        const basePoLow = normalizePoLookupKey(poNumber);
        const soLow = soNumber.toLowerCase();
        const baseSoLow = normalizePoLookupKey(soNumber);

        let matchedOrder = null;
        let matchedVia = '';
        if (poLow && byExactPo.has(poLow)) {
          matchedOrder = byExactPo.get(poLow);
          matchedVia = 'PO#';
        } else if (basePoLow && byBasePo.has(basePoLow)) {
          matchedOrder = byBasePo.get(basePoLow);
          matchedVia = 'PO# (Base)';
        } else if (soLow && byExactSo.has(soLow)) {
          matchedOrder = byExactSo.get(soLow);
          matchedVia = 'SO#';
        } else if (baseSoLow && byBaseSo.has(baseSoLow)) {
          matchedOrder = byBaseSo.get(baseSoLow);
          matchedVia = 'SO# (Base)';
        }

        // Skip report footer noise lines (e.g. "December 7, 2026...") that have no tracking ID & didn't match
        if (!matchedOrder && !forwardTrackingId) return null;

        const splitPkgs = buildTrackingPackagesFromStrings(forwardTrackingId, carrier, []);

        return {
          poNumber,
          soNumber,
          forwardTrackingId,
          carrier,
          zipCode,
          expectedDod,
          status,
          deliveryDate,
          comments,
          matched: Boolean(matchedOrder),
          matchedOrder,
          matchedVia,
          splitCount: splitPkgs.length
        };
      })
      .filter(Boolean);
  }, [step, fileData, colMap, byExactPo, byBasePo, byExactSo, byBaseSo]);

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
        setError('No tabular rows found in file.');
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
        soNumber: guessCol(headers, ['so number', 'so#', 'so #', 'sales order']),
        forwardTrackingId: guessCol(headers, ['forward tracking', 'tracking id', 'tracking number', 'tracking #', 'awb', 'pro #']),
        carrier: guessCol(headers, ['carrier', 'scac', 'shipping method', 'ship via']),
        zipCode: guessCol(headers, ['zip code', 'zip', 'postal']),
        expectedDod: guessCol(headers, ['expected dod', 'estimated delivery', 'eta']),
        status: guessCol(headers, ['delivered? or in transit?', 'tracking status', 'status']),
        deliveryDate: guessCol(headers, ['delivery date', 'delivered date', 'actual delivery']),
        comments: guessCol(headers, ['forward tracking comments', 'comments', 'notes'])
      });
      setStep(2);
    } catch (err) {
      setError(`Could not parse file: ${err.message}`);
    }
  };

  const handleApply = () => {
    const matched = previewRows.filter(r => r.matched);
    onApplyTrackingUpload(matched, effectivePortal);
    resetAndClose();
  };

  const matchedCount = previewRows.filter(r => r.matched).length;
  const unmatchedCount = previewRows.filter(r => !r.matched).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Upload Forward Tracking File (Portal-Wise)
              </h2>
              <p className="text-[11px] text-slate-500">
                Matches against PO Number or SO Number • Automatically splits comma-separated Tracking IDs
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
                  label="Select Portal for Tracking Upload"
                  options={portalChoices}
                  value={selectedPortal}
                  onChange={setSelectedPortal}
                  multiple={false}
                  allowAll={false}
                  allLabel="Select Portal..."
                />
              </div>

              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-10 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/20 transition-colors">
                <UploadCloud className="h-10 w-10 text-indigo-500 mb-2" />
                <span className="text-xs font-semibold text-slate-800">
                  Select Tracking Excel (.xlsx, .xls) or CSV File
                </span>
                <span className="text-[11px] text-slate-400 mt-1">
                  Supports comma-separated Tracking IDs per PO/SO row
                </span>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
              </label>
            </div>
          )}

          {step === 2 && fileData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
                {[
                  { key: 'poNumber', label: 'PO Number (Lookup)' },
                  { key: 'soNumber', label: 'SO Number (Fallback Lookup)' },
                  { key: 'forwardTrackingId', label: 'Forward Tracking Id' },
                  { key: 'carrier', label: 'Carrier' },
                  { key: 'zipCode', label: 'ZIP Code (Optional)' },
                  { key: 'expectedDod', label: 'Expected DOD (Optional)' },
                  { key: 'status', label: 'Status (Optional)' },
                  { key: 'deliveryDate', label: 'Delivery Date (Optional)' },
                  { key: 'comments', label: 'Tracking Comments (Optional)' }
                ].map(f => (
                  <div key={f.key}>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">{f.label}</label>
                    <SearchableSelect
                      compact
                      multiple={false}
                      allowAll={false}
                      allLabel="-- Skip / Not in File --"
                      options={fileData.headers}
                      value={colMap[f.key]}
                      onChange={(val) => setColMap(p => ({ ...p, [f.key]: val }))}
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">Tracking Match Preview ({fileData.fileName})</span>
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
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Matched Orders ({matchedCount})
                  </button>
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
                      <AlertTriangle className="h-3 w-3 text-amber-600" /> Extra in CSV / Not Booked ({unmatchedCount})
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-56 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Match</th>
                      <th className="py-2 px-3">PO #</th>
                      <th className="py-2 px-3">SO #</th>
                      <th className="py-2 px-3">Forward Tracking IDs</th>
                      <th className="py-2 px-3">Split Count</th>
                      <th className="py-2 px-3">Carrier</th>
                      <th className="py-2 px-3">Comments</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(matchedCount > 0 && previewTab === 'matched'
                      ? previewRows.filter(r => r.matched)
                      : previewTab === 'unmatched'
                      ? previewRows.filter(r => !r.matched)
                      : [...previewRows.filter(r => r.matched), ...previewRows.filter(r => !r.matched)]
                    ).slice(0, 60).map((r, i) => (
                      <tr key={i} className={r.matched ? '' : 'bg-amber-50/40'}>
                        <td className="py-2 px-3">
                          {r.matched ? (
                            <span className="font-semibold text-emerald-700">Via {r.matchedVia}</span>
                          ) : (
                            <span className="font-semibold text-amber-700">Not Found</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                          {r.matchedOrder?.poNumber || r.poNumber || '—'}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-700">
                          {r.matchedOrder?.soNumber || r.soNumber || '—'}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-800 max-w-[240px] truncate">{r.forwardTrackingId || '—'}</td>
                        <td className="py-2 px-3">
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            {r.splitCount} {r.splitCount === 1 ? 'ID' : 'IDs'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-700">{r.carrier || '—'}</td>
                        <td className="py-2 px-3 text-slate-600 max-w-[160px] truncate">{r.comments || '—'}</td>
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
                <span>Apply Tracking to {matchedCount} Orders</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
