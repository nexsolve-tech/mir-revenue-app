import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Download
} from 'lucide-react';
import SearchableSelect from './SearchableSelect';
import { derivePhysicalStatusFromQuantities, assessClaimEligibility } from '../utils/returnsCalc';
import { normalizeExcelDate } from '../utils/fulfillmentCalc';

function normalizeDateString(rawVal) {
  return normalizeExcelDate(rawVal);
}

function parseNum(raw) {
  if (raw === '' || raw === null || raw === undefined) return '';
  const n = Number(String(raw).replace(/,/g, '').trim());
  return Number.isNaN(n) ? '' : n;
}

function findHeaderRowIndex(matrix) {
  const keywords = ['po', 'rtv', 'sku', 'good', 'bad', 'received', 'wh', 'qc', 'tracking'];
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

export default function PhysicalReturnUploadModal({
  isOpen,
  onClose,
  returns = [],
  warehouses = ['CA', 'NJ', 'TX', 'FL'],
  onApplyQcUpload,
  onDownloadSampleCsv
}) {
  const [step, setStep] = useState(1);
  const [defaultWh, setDefaultWh] = useState(warehouses[0] || 'CA');
  const [fileData, setFileData] = useState(null);
  const [colMap, setColMap] = useState({
    poNumber: '',
    rtvNumber: '',
    internalSku: '',
    receivedWh: '',
    physicalReceivedDate: '',
    physicalTrackingId: '',
    goodQty: '',
    badQty: '',
    physicalStatus: '',
    qcInspectedBy: '',
    qcNotes: ''
  });
  const [error, setError] = useState('');

  const previewRows = useMemo(() => {
    if (step !== 2 || !fileData) return [];

    return fileData.rows
      .map(row => {
        const poNumber = colMap.poNumber ? String(row[colMap.poNumber] || '').trim() : '';
        const rtvNumber = colMap.rtvNumber ? String(row[colMap.rtvNumber] || '').trim() : '';
        const internalSku = colMap.internalSku ? String(row[colMap.internalSku] || '').trim() : '';
        if (!poNumber && !rtvNumber) return null;

        const goodQty = colMap.goodQty ? parseNum(row[colMap.goodQty]) : '';
        const badQty = colMap.badQty ? parseNum(row[colMap.badQty]) : '';
        const receivedWh = colMap.receivedWh ? String(row[colMap.receivedWh] || '').trim() : defaultWh;
        const physicalReceivedDate = colMap.physicalReceivedDate ? normalizeDateString(row[colMap.physicalReceivedDate]) : '';
        const physicalTrackingId = colMap.physicalTrackingId ? String(row[colMap.physicalTrackingId] || '').trim() : '';
        const physicalStatus = colMap.physicalStatus ? String(row[colMap.physicalStatus] || '').trim() : '';
        const qcInspectedBy = colMap.qcInspectedBy ? String(row[colMap.qcInspectedBy] || '').trim() : '';
        const qcNotes = colMap.qcNotes ? String(row[colMap.qcNotes] || '').trim() : '';

        const match =
          returns.find(r => {
            const p = String(r.poNumber || '').trim().toLowerCase();
            const rtv = String(r.rtvNumber || '').trim().toLowerCase();
            const s = String(r.internalSku || '').trim().toLowerCase();
            if (poNumber && rtvNumber && internalSku) {
              return p === poNumber.toLowerCase() && rtv === rtvNumber.toLowerCase() && s === internalSku.toLowerCase();
            }
            return false;
          }) ||
          returns.find(r => {
            const p = String(r.poNumber || '').trim().toLowerCase();
            const s = String(r.internalSku || '').trim().toLowerCase();
            return poNumber && internalSku && p === poNumber.toLowerCase() && s === internalSku.toLowerCase();
          }) ||
          returns.find(r => {
            const p = String(r.poNumber || '').trim().toLowerCase();
            const rtv = String(r.rtvNumber || '').trim().toLowerCase();
            return (poNumber && p === poNumber.toLowerCase()) || (rtvNumber && rtv === rtvNumber.toLowerCase());
          });

        let previewClaimDecision = '—';
        if (match) {
          const nextPhys = derivePhysicalStatusFromQuantities({
            returned: match.returned,
            physicalStatus: physicalStatus || match.physicalStatus,
            returnQty: match.returnQty,
            goodQty: goodQty === '' ? 0 : goodQty,
            badQty: badQty === '' ? 0 : badQty
          });
          const assess = assessClaimEligibility({
            ...match,
            goodQty: goodQty === '' ? 0 : goodQty,
            badQty: badQty === '' ? 0 : badQty,
            physicalStatus: nextPhys
          });
          previewClaimDecision = assess.recommendedClaimStatus;
        }

        return {
          poNumber,
          rtvNumber,
          internalSku,
          receivedWh,
          physicalReceivedDate,
          physicalTrackingId,
          goodQty,
          badQty,
          physicalStatus,
          qcInspectedBy,
          qcNotes,
          matched: Boolean(match),
          expectedQty: match?.returnQty || 0,
          previewClaimDecision
        };
      })
      .filter(Boolean);
  }, [step, fileData, colMap, returns, defaultWh]);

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
        setError('No rows found in uploaded file.');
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
          const cleanHdr = String(hdr || '').trim();
          if (cleanHdr) obj[cleanHdr] = arr[idx];
        });
        rows.push(obj);
      }

      setFileData({ fileName: file.name, headers, rows });
      setColMap({
        poNumber: guessCol(headers, ['po number', 'po #', 'po']),
        rtvNumber: guessCol(headers, ['rtv', 'rtv number', 'rtv #']),
        internalSku: guessCol(headers, ['internal sku', 'sku', 'item']),
        receivedWh: guessCol(headers, ['received wh', 'warehouse', 'wh']),
        physicalReceivedDate: guessCol(headers, ['received date', 'qc date', 'date']),
        physicalTrackingId: guessCol(headers, ['reverse tracking', 'tracking']),
        goodQty: guessCol(headers, ['good qty', 'good', 'restock qty']),
        badQty: guessCol(headers, ['bad qty', 'bad', 'damaged qty', 'defective']),
        physicalStatus: guessCol(headers, ['physical status', 'qc status', 'status']),
        qcInspectedBy: guessCol(headers, ['inspected by', 'inspector', 'processed by']),
        qcNotes: guessCol(headers, ['qc notes', 'notes', 'comments'])
      });
      setStep(2);
    } catch (err) {
      setError(`Could not parse file: ${err.message}`);
    }
  };

  const matchedCount = previewRows.filter(r => r.matched).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Upload Physical Returns & WH QC Inspection Sheet
              </h2>
              <p className="text-xs text-slate-500">
                Matches RTV / Email returns to update Good Qty, Bad Qty, and auto-route damaged or short items to Claims
              </p>
            </div>
          </div>
          <button onClick={resetAndClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                <div className="text-xs text-indigo-900">
                  <div className="font-bold">Download Warehouse Physical QC Template</div>
                  <div className="text-[11px] text-indigo-700 mt-0.5">
                    Columns: PO Number, RTV, Internal SKU, Received WH, Received Date, Reverse Tracking #, Good Qty, Bad Qty, Physical Status, QC Notes
                  </div>
                </div>
                {onDownloadSampleCsv && (
                  <button
                    type="button"
                    onClick={onDownloadSampleCsv}
                    className="flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download WH QC Sample CSV</span>
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 max-w-sm">
                <SearchableSelect
                  label="Default Receiving Warehouse (if not in file)"
                  options={warehouses}
                  value={defaultWh}
                  onChange={setDefaultWh}
                  multiple={false}
                  allowAll={false}
                  allowCustom
                />
              </div>

              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-10 text-center cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors">
                <UploadCloud className="h-10 w-10 text-indigo-500 mb-3" />
                <span className="text-xs font-semibold text-slate-800">
                  Click to upload Warehouse Physical Return QC Excel (.xlsx, .xls) / CSV
                </span>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
              </label>
            </div>
          )}

          {step === 2 && fileData && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
                {[
                  { key: 'poNumber', label: 'PO Number (Lookup)' },
                  { key: 'rtvNumber', label: 'RTV Number' },
                  { key: 'internalSku', label: 'Internal SKU' },
                  { key: 'goodQty', label: 'Good Qty *' },
                  { key: 'badQty', label: 'Bad Qty *' },
                  { key: 'receivedWh', label: 'Received WH' },
                  { key: 'physicalReceivedDate', label: 'Received Date' },
                  { key: 'physicalTrackingId', label: 'Reverse Tracking #' },
                  { key: 'physicalStatus', label: 'Physical Status' },
                  { key: 'qcInspectedBy', label: 'QC Inspected By' },
                  { key: 'qcNotes', label: 'QC Notes' }
                ].map(f => (
                  <div key={f.key}>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">{f.label}</label>
                    <SearchableSelect
                      compact
                      multiple={false}
                      allowAll={false}
                      allLabel="-- Skip --"
                      options={fileData.headers}
                      value={colMap[f.key]}
                      onChange={(val) => setColMap(p => ({ ...p, [f.key]: val }))}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-3 text-xs">
                <span className="font-bold text-slate-800">WH QC Match Preview:</span>
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" /> {matchedCount} Matched Return Lines
                </span>
              </div>

              <div className="max-h-60 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Match</th>
                      <th className="py-2 px-3">PO #</th>
                      <th className="py-2 px-3">RTV #</th>
                      <th className="py-2 px-3">SKU</th>
                      <th className="py-2 px-3 text-right">RTV Qty</th>
                      <th className="py-2 px-3 text-right">Good Qty</th>
                      <th className="py-2 px-3 text-right">Bad Qty</th>
                      <th className="py-2 px-3">Auto Claim Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.slice(0, 40).map((r, i) => (
                      <tr key={i} className={!r.matched ? 'opacity-50' : Number(r.badQty) > 0 ? 'bg-rose-50/40' : ''}>
                        <td className="py-2 px-3">
                          {r.matched ? (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              Matched
                            </span>
                          ) : (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                              No Return Match
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold">{r.poNumber || '—'}</td>
                        <td className="py-2 px-3 font-mono text-slate-600">{r.rtvNumber || '—'}</td>
                        <td className="py-2 px-3 font-mono text-slate-700">{r.internalSku || '—'}</td>
                        <td className="py-2 px-3 text-right">{r.expectedQty}</td>
                        <td className="py-2 px-3 text-right font-bold text-emerald-700">{r.goodQty || 0}</td>
                        <td className="py-2 px-3 text-right font-bold text-rose-700">{r.badQty || 0}</td>
                        <td className="py-2 px-3 font-semibold">{r.previewClaimDecision}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <div>
            {step === 2 && (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                ← Choose Another File
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            {step === 2 && (
              <button
                type="button"
                onClick={() => {
                  onApplyQcUpload(previewRows.filter(r => r.matched), defaultWh);
                  resetAndClose();
                }}
                disabled={matchedCount === 0}
                className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <span>Update {matchedCount} WH Inspections</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
