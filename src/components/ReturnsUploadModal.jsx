import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Download,
  FileWarning
} from 'lucide-react';
import SearchableSelect from './SearchableSelect';
import {
  RETURN_SOURCE_OPTIONS,
  normalizeAndMatchReturnEntry
} from '../utils/returnsCalc';
import { normalizeExcelDate } from '../utils/fulfillmentCalc';

function normalizeDateString(rawVal) {
  return normalizeExcelDate(rawVal);
}

function parseNum(raw) {
  if (raw === '' || raw === null || raw === undefined) return '';
  const cleaned = String(raw).replace(/[$,\s]/g, '');
  const n = Number(cleaned);
  return Number.isNaN(n) ? '' : n;
}

function findHeaderRowIndex(matrix) {
  const keywords = ['po', 'rtv', 'return', 'cancel', 'sku', 'qty', 'cost', 'comment', 'f or p'];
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

export default function ReturnsUploadModal({
  isOpen,
  onClose,
  orders = [],
  portals = [],
  onApplyReturnsUpload,
  onDownloadSampleCsv
}) {
  const [step, setStep] = useState(1);
  const [selectedPortal, setSelectedPortal] = useState('All Portals (Match Any)');
  const [sourceChannel, setSourceChannel] = useState('Portal RTV File');
  const [includeRegularMerchandise, setIncludeRegularMerchandise] = useState(true);
  const [fileData, setFileData] = useState(null);
  const [colMap, setColMap] = useState({
    portalName: '',
    poNumber: '',
    soNumber: '',
    returned: '',
    rtvDate: '',
    rtvNumber: '',
    internalSku: '',
    returnQty: '',
    fullOrPartial: '',
    extendedReturnCost: '',
    comments: ''
  });
  const [error, setError] = useState('');

  const portalChoices = useMemo(() => {
    const base = portals.length > 0 ? portals : ['The Home Depot (THD)', "Lowe's", 'Wayfair'];
    return ['All Portals (Match Any)', ...base];
  }, [portals]);

  const effectivePortal = selectedPortal === 'All Portals (Match Any)' ? 'ALL' : selectedPortal;

  const previewRows = useMemo(() => {
    if (step !== 2 || !fileData) return [];

    return fileData.rows
      .map(row => {
        const portalVal = colMap.portalName ? String(row[colMap.portalName] || '').trim() : '';
        const poNumber = colMap.poNumber ? String(row[colMap.poNumber] || '').trim() : '';
        const soNumber = colMap.soNumber ? String(row[colMap.soNumber] || '').trim() : '';
        const returned = colMap.returned ? String(row[colMap.returned] || '').trim() : '';
        const rtvDate = colMap.rtvDate ? normalizeDateString(row[colMap.rtvDate]) : '';
        const rtvNumber = colMap.rtvNumber ? String(row[colMap.rtvNumber] || '').trim() : '';
        const internalSku = colMap.internalSku ? String(row[colMap.internalSku] || '').trim() : '';
        const returnQty = colMap.returnQty ? parseNum(row[colMap.returnQty]) : '';
        const fullOrPartial = colMap.fullOrPartial ? String(row[colMap.fullOrPartial] || '').trim() : '';
        const extendedReturnCost = colMap.extendedReturnCost ? parseNum(row[colMap.extendedReturnCost]) : '';
        const comments = colMap.comments ? String(row[colMap.comments] || '').trim() : '';

        if (!poNumber && !soNumber && !internalSku && !rtvNumber && returnQty === '') return null;

        const scopedPortal = portalVal || (effectivePortal !== 'ALL' ? effectivePortal : '');
        const normalized = normalizeAndMatchReturnEntry(
          {
            poNumber,
            soNumber,
            portalName: scopedPortal,
            sourceChannel,
            returned,
            rtvDate,
            rtvNumber,
            internalSku,
            returnQty,
            fullOrPartial,
            extendedReturnCost,
            comments
          },
          orders
        );

        const isOver =
          normalized.entryType === 'Matched PO' &&
          normalized.poQty > 0 &&
          normalized.returnQty > normalized.poQty;

        return {
          ...normalized,
          isOverLine: isOver
        };
      })
      .filter(Boolean);
  }, [step, fileData, colMap, orders, effectivePortal, sourceChannel]);

  const rowsToImport = useMemo(() => {
    if (includeRegularMerchandise) return previewRows;
    return previewRows.filter(r => r.entryType === 'Matched PO');
  }, [previewRows, includeRegularMerchandise]);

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
        setError('No tabular rows found in uploaded file.');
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
        portalName: effectivePortal === 'ALL' ? guessCol(headers, ['portal name']) : '',
        poNumber: guessCol(headers, ['po number', 'po #', 'po no', 'customer po', 'order no', 'order #']),
        soNumber: guessCol(headers, ['so number', 'so #', 'sales order']),
        returned: guessCol(headers, ['returned?', 'returned', 'return status', 'cancel', 'status']),
        rtvDate: guessCol(headers, ['rtv date', 'return date', 'doc date']),
        rtvNumber: guessCol(headers, ['rtv', 'rtv number', 'rtv #', 'rtv no', 'ra #']),
        internalSku: guessCol(headers, ['internal sku', 'apollo sku', 'sku', 'item', 'part']),
        returnQty: guessCol(headers, ['return qty', 'returned qty', 'cancel qty', 'qty', 'quantity']),
        fullOrPartial: guessCol(headers, ['f or p', 'full or partial', 'f/p', 'return type']),
        extendedReturnCost: guessCol(headers, ['extended return cost', 'return cost', 'ext cost', 'extended cost', 'amount']),
        comments: guessCol(headers, ['comments', 'comment', 'reason', 'notes', 'note'])
      });
      setStep(2);
    } catch (err) {
      setError(`Could not parse file: ${err.message}`);
    }
  };

  const handleImport = () => {
    if (rowsToImport.length === 0) {
      setError('No valid rows to import.');
      return;
    }
    onApplyReturnsUpload(rowsToImport, effectivePortal, sourceChannel);
    resetAndClose();
  };

  const matchedCount = previewRows.filter(r => r.entryType === 'Matched PO').length;
  const regMerchCount = previewRows.filter(r => r.entryType === 'Regular Merchandise').length;
  const overCount = previewRows.filter(r => r.isOverLine).length;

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
                Upload Returns, Cancellations & RTV File
              </h2>
              <p className="text-xs text-slate-500">
                Upload portal RTV downloads or email-compiled spreadsheets — unmatched POs auto-book under Regular Merchandise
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
                  <div className="font-bold">Need a standard template?</div>
                  <div className="text-[11px] text-indigo-700 mt-0.5">
                    Includes multi-PO RTVs, multiple RTVs on 1 PO, email cancellations without RTV #, and Regular Merchandise rows.
                  </div>
                </div>
                {onDownloadSampleCsv && (
                  <button
                    type="button"
                    onClick={onDownloadSampleCsv}
                    className="flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Sample Returns CSV</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <SearchableSelect
                  label="Default Portal Name"
                  options={portalChoices}
                  value={selectedPortal}
                  onChange={setSelectedPortal}
                  multiple={false}
                  allowAll={false}
                />
                <SearchableSelect
                  label="Source Channel"
                  options={RETURN_SOURCE_OPTIONS}
                  value={sourceChannel}
                  onChange={setSourceChannel}
                  multiple={false}
                  allowAll={false}
                  allowCustom
                />
              </div>

              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-10 text-center cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors">
                <UploadCloud className="h-10 w-10 text-indigo-500 mb-3" />
                <span className="text-xs font-semibold text-slate-800">
                  Click to upload Portal RTV or Cancellations Excel (.xlsx, .xls) / CSV
                </span>
                <span className="text-[11px] text-slate-400 mt-1">
                  Supports multiple POs & SKUs under 1 RTV # as well as email cancellations with blank RTV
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
                  { key: 'soNumber', label: 'SO Number (Fallback)' },
                  { key: 'returned', label: 'Returned? (Yes / Cancelled)' },
                  { key: 'rtvDate', label: 'RTV Date (Optional)' },
                  { key: 'rtvNumber', label: 'RTV Number (Optional)' },
                  { key: 'internalSku', label: 'Internal / Portal SKU' },
                  { key: 'returnQty', label: 'Return Qty' },
                  { key: 'fullOrPartial', label: 'F or P (Full / Partial)' },
                  { key: 'extendedReturnCost', label: 'EXTENDED RETURN COST' },
                  { key: 'comments', label: 'Comments' },
                  { key: 'portalName', label: 'Portal Name (Optional)' }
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

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-slate-800">Preview ({fileData.fileName}):</span>
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" /> {matchedCount} Matched PO Rows
                  </span>
                  {regMerchCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      <FileWarning className="h-3 w-3" /> {regMerchCount} Regular Merchandise (Unmatched PO)
                    </span>
                  )}
                  {overCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                      <AlertTriangle className="h-3 w-3" /> {overCount} Over-Return (&gt; PO Qty)
                    </span>
                  )}
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeRegularMerchandise}
                    onChange={(e) => setIncludeRegularMerchandise(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Book unmatched POs under "Regular Merchandise" for Claims</span>
                </label>
              </div>

              <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Classification</th>
                      <th className="py-2 px-3">PO #</th>
                      <th className="py-2 px-3">Returned?</th>
                      <th className="py-2 px-3">RTV #</th>
                      <th className="py-2 px-3">RTV Date</th>
                      <th className="py-2 px-3">SKU</th>
                      <th className="py-2 px-3 text-right">PO Qty</th>
                      <th className="py-2 px-3 text-right">Ret. Qty</th>
                      <th className="py-2 px-3">F / P</th>
                      <th className="py-2 px-3 text-right">Ext. Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.slice(0, 40).map((r, i) => (
                      <tr key={i} className={r.isOverLine ? 'bg-rose-50/50' : r.entryType === 'Regular Merchandise' ? 'bg-amber-50/40' : ''}>
                        <td className="py-2 px-3">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              r.entryType === 'Matched PO'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {r.entryType}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-800">{r.poNumber || '—'}</td>
                        <td className="py-2 px-3 font-semibold">{r.returned}</td>
                        <td className="py-2 px-3 font-mono text-slate-600">{r.rtvNumber || '—'}</td>
                        <td className="py-2 px-3 text-slate-600">{r.rtvDate || '—'}</td>
                        <td className="py-2 px-3 font-mono text-slate-700">{r.internalSku || '—'}</td>
                        <td className="py-2 px-3 text-right text-slate-500">{r.poQty || '—'}</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">
                          {r.returnQty}
                          {r.isOverLine && (
                            <span className="ml-1 text-[10px] text-rose-600">(Over)</span>
                          )}
                        </td>
                        <td className="py-2 px-3">{r.fullOrPartial}</td>
                        <td className="py-2 px-3 text-right font-semibold">${Number(r.extendedReturnCost || 0).toFixed(2)}</td>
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
                onClick={handleImport}
                disabled={rowsToImport.length === 0}
                className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <span>Import {rowsToImport.length} Rows</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
