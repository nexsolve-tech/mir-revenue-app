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
import {
  parseSoNumberMeta,
  computeDueDate,
  computeCloseWithinDaysValue,
  computeOrderPenalty,
  normalizeExcelDate,
  normalizePoLookupKey
} from '../utils/fulfillmentCalc';

function findHeaderRowIndex(matrix) {
  const keywords = ['po', 'customer', 'so', 'order', 'close', 'ship', 'sku', 'processed', 'date', 'wh', 'warehouse'];
  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const row = matrix[i] || [];
    const nonEmpty = row.map(c => String(c || '').trim()).filter(Boolean);
    if (nonEmpty.length < 2) continue;
    const joined = nonEmpty.join(' ').toLowerCase();
    if (keywords.filter(kw => joined.includes(kw)).length >= 2) return i;
  }
  return 0;
}

function parseWorkbookFile(file) {
  return file.arrayBuffer().then(buffer => {
    const wb = XLSX.read(buffer, { type: 'array' });
    const sheet = wb.SheetNames[0];
    const matrix = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, defval: '' });
    if (!matrix || matrix.length < 2) {
      throw new Error(`No data rows found in ${file.name}`);
    }
    const headerIdx = findHeaderRowIndex(matrix);
    const headers = matrix[headerIdx].map(h => String(h || '').trim()).filter(Boolean);
    const rows = [];
    for (let i = headerIdx + 1; i < matrix.length; i++) {
      const arr = matrix[i];
      if (!arr || arr.every(c => String(c || '').trim() === '')) continue;
      const obj = {};
      matrix[headerIdx].forEach((hdr, colIdx) => {
        const clean = String(hdr || '').trim();
        if (clean) obj[clean] = arr[colIdx] !== undefined ? arr[colIdx] : '';
      });
      rows.push(obj);
    }
    return { fileName: file.name, headers, rows };
  });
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

function downloadSampleFulfillmentCsv() {
  const lines = [
    'PO Number,SO Number,Assigned to (WH),Processed by,Order Close Date',
    'THD-8947219,202686195,CA,Alex Vance,2026-12-05',
    'LOW-4412085,202686159-NJ,NJ,Warehouse Desk A,2026-12-06'
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'MIR_Fulfillment_Upload_Template.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function FulfillmentUploadModal({
  isOpen,
  onClose,
  orders = [],
  portals = [],
  portalSettings = {},
  onApplyUpdates
}) {
  const [step, setStep] = useState(1);
  const [uploadMode, setUploadMode] = useState('single'); // 'single' | 'dual'
  const [selectedPortal, setSelectedPortal] = useState('All Portals (Match Any PO#)');

  // Single-file mode
  const [singleData, setSingleData] = useState(null);
  const [singleMap, setSingleMap] = useState({
    poNumber: '',
    soNumber: '',
    assignedToWh: '',
    orderCloseDate: '',
    processedBy: '',
    internalSku: ''
  });

  // Dual-file mode (Fishbowl + Chub)
  const [fbData, setFbData] = useState(null);
  const [chubData, setChubData] = useState(null);
  const [fbMap, setFbMap] = useState({ poNumber: '', soNumber: '', assignedToWh: '', internalSku: '', processedBy: '' });
  const [chubMap, setChubMap] = useState({ poNumber: '', orderCloseDate: '', internalSku: '', processedBy: '' });
  const [previewTab, setPreviewTab] = useState('matched'); // 'matched' | 'unmatched' | 'all'
  const [error, setError] = useState('');

  const portalChoices = useMemo(() => {
    const base = portals.length > 0 ? portals : ['The Home Depot (THD)', "Lowe's"];
    return ['All Portals (Match Any PO#)', ...base];
  }, [portals]);

  const effectiveTargetPortal = selectedPortal === 'All Portals (Match Any PO#)' ? 'ALL' : selectedPortal;

  const { orderByExactPoMap, orderByBasePoMap } = useMemo(() => {
    const exact = new Map();
    const base = new Map();
    orders.forEach(o => {
      if (effectiveTargetPortal !== 'ALL' && o.portalName !== effectiveTargetPortal) return;
      const k = String(o.poNumber || '').trim().toLowerCase();
      if (k) exact.set(k, o);
      const bk = normalizePoLookupKey(o.poNumber);
      if (bk && !base.has(bk)) base.set(bk, o);
    });
    return { orderByExactPoMap: exact, orderByBasePoMap: base };
  }, [orders, effectiveTargetPortal]);
  const orderByPoMap = orderByExactPoMap;

  // Build VLOOKUP merged updates preview
  const previewRows = useMemo(() => {
    if (step !== 2) return [];
    const mergedByPo = new Map();

    const findExistingOrder = (poRaw) => {
      const k = String(poRaw || '').trim().toLowerCase();
      const bk = normalizePoLookupKey(poRaw);
      return orderByExactPoMap.get(k) || (bk ? orderByBasePoMap.get(bk) : undefined);
    };

    const ensureEntry = (poRaw) => {
      const matched = findExistingOrder(poRaw);
      const key = matched
        ? String(matched.poNumber || '').trim().toLowerCase()
        : normalizePoLookupKey(poRaw) || String(poRaw || '').trim().toLowerCase();
      if (!mergedByPo.has(key)) {
        mergedByPo.set(key, {
          poNumber: matched ? matched.poNumber : String(poRaw || '').trim(),
          poLevel: {},
          items: [],
          _soSet: new Set(),
          _whSet: new Set()
        });
      }
      return mergedByPo.get(key);
    };

    const appendPoMeta = (entry, so, wh, soTag, closeDt, proc) => {
      if (so) entry._soSet.add(so);
      if (wh) entry._whSet.add(wh);
      const soList = Array.from(entry._soSet);
      const whList = Array.from(entry._whSet);
      if (soList.length > 0) entry.poLevel.soNumber = soList.join(', ');
      if (whList.length > 0) {
        entry.poLevel.assignedToWh = whList.length > 1 ? `Split (${whList.join(', ')})` : whList[0];
      }
      if (soTag) entry.poLevel.soOrderTag = soTag;
      if (proc) entry.poLevel.processedBy = proc;
      if (closeDt && (!entry.poLevel.orderCloseDate || closeDt > entry.poLevel.orderCloseDate)) {
        entry.poLevel.orderCloseDate = closeDt;
      }
    };

    if (uploadMode === 'single') {
      if (singleData && singleMap.poNumber) {
        singleData.rows.forEach(row => {
          const po = String(row[singleMap.poNumber] || '').trim();
          if (!po) return;
          const so = singleMap.soNumber ? String(row[singleMap.soNumber] || '').trim() : '';
          const explicitWh = singleMap.assignedToWh ? String(row[singleMap.assignedToWh] || '').trim() : '';
          const closeDt = singleMap.orderCloseDate ? normalizeExcelDate(row[singleMap.orderCloseDate]) : '';
          const proc = singleMap.processedBy ? String(row[singleMap.processedBy] || '').trim() : '';
          const sku = singleMap.internalSku ? String(row[singleMap.internalSku] || '').trim() : '';
          const parsed = parseSoNumberMeta(so);
          const wh = explicitWh || parsed.warehouse;

          const entry = ensureEntry(po);
          if (sku) {
            entry.items.push({
              internalSku: sku,
              soNumber: so,
              assignedToWh: wh,
              soOrderTag: parsed.soTag,
              orderCloseDate: closeDt,
              processedBy: proc
            });
          }
          if (so) appendPoMeta(entry, so, wh, parsed.soTag, closeDt, proc);
          else appendPoMeta(entry, '', wh, '', closeDt, proc);
        });
      }
    } else {
      if (fbData && fbMap.poNumber) {
        fbData.rows.forEach(row => {
          const po = String(row[fbMap.poNumber] || '').trim();
          if (!po) return;
          const so = fbMap.soNumber ? String(row[fbMap.soNumber] || '').trim() : '';
          const explicitWh = fbMap.assignedToWh ? String(row[fbMap.assignedToWh] || '').trim() : '';
          const sku = fbMap.internalSku ? String(row[fbMap.internalSku] || '').trim() : '';
          const proc = fbMap.processedBy ? String(row[fbMap.processedBy] || '').trim() : '';
          const parsed = parseSoNumberMeta(so);
          const wh = explicitWh || parsed.warehouse;

          const entry = ensureEntry(po);
          if (sku) {
            entry.items.push({
              internalSku: sku,
              soNumber: so,
              assignedToWh: wh,
              soOrderTag: parsed.soTag,
              processedBy: proc
            });
          }
          appendPoMeta(entry, so, wh, parsed.soTag, '', proc);
        });
      }

      if (chubData && chubMap.poNumber) {
        chubData.rows.forEach(row => {
          const po = String(row[chubMap.poNumber] || '').trim();
          if (!po) return;
          const closeDt = chubMap.orderCloseDate ? normalizeExcelDate(row[chubMap.orderCloseDate]) : '';
          const sku = chubMap.internalSku ? String(row[chubMap.internalSku] || '').trim() : '';
          const proc = chubMap.processedBy ? String(row[chubMap.processedBy] || '').trim() : '';

          const entry = ensureEntry(po);
          if (sku) {
            const existingItem = entry.items.find(i => i.internalSku.toLowerCase() === sku.toLowerCase());
            if (existingItem) {
              if (closeDt) existingItem.orderCloseDate = closeDt;
              if (proc) existingItem.processedBy = proc;
            } else {
              entry.items.push({
                internalSku: sku,
                orderCloseDate: closeDt,
                processedBy: proc
              });
            }
          }
          appendPoMeta(entry, '', '', '', closeDt, !entry.poLevel.processedBy ? proc : '');
        });
      }
    }

    return Array.from(mergedByPo.values()).map(upd => {
      const existing = findExistingOrder(upd.poNumber);
      if (!existing) {
        return { ...upd, matched: false };
      }
      const nextClose = upd.poLevel.orderCloseDate || existing.orderCloseDate || '';
      const dueDate = computeDueDate(existing.poDate);
      const closeDays = computeCloseWithinDaysValue(existing.poDate, nextClose);
      const penalty = computeOrderPenalty({
        poDate: existing.poDate,
        orderCloseDate: nextClose,
        orderValue: existing.orderValue,
        portalName: existing.portalName,
        portalSettings
      });
      return {
        ...upd,
        matched: true,
        existing,
        dueDate,
        nextClose,
        closeDays,
        penalty
      };
    });
  }, [step, uploadMode, singleData, singleMap, fbData, chubData, fbMap, chubMap, orderByExactPoMap, orderByBasePoMap, portalSettings]);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setStep(1);
    setSingleData(null);
    setFbData(null);
    setChubData(null);
    setError('');
    onClose();
  };

  const handleSelectSingleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const parsed = await parseWorkbookFile(file);
      setSingleData(parsed);
      setSingleMap({
        poNumber: guessCol(parsed.headers, ['po number', 'customer po', 'po#', 'po #', 'po no', 'purchase order']),
        soNumber: guessCol(parsed.headers, ['so number', 'so#', 'so #', 'sales order', 'so no']),
        assignedToWh: guessCol(parsed.headers, ['assigned to (wh)', 'assigned to', 'warehouse', 'wh']),
        orderCloseDate: guessCol(parsed.headers, ['order close date', 'close date', 'ship date', 'shipped date']),
        processedBy: guessCol(parsed.headers, ['processed by', 'processor', 'user']),
        internalSku: guessCol(parsed.headers, ['apollo sku (internal sku)', 'apollo sku', 'internal sku', 'vendor sku'])
      });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSelectFbFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const parsed = await parseWorkbookFile(file);
      setFbData(parsed);
      setFbMap({
        poNumber: guessCol(parsed.headers, ['customer po', 'po number', 'po#', 'po #', 'po no']),
        soNumber: guessCol(parsed.headers, ['so number', 'so#', 'so #', 'sales order', 'num']),
        assignedToWh: guessCol(parsed.headers, ['assigned to (wh)', 'warehouse', 'wh']),
        internalSku: guessCol(parsed.headers, ['apollo sku', 'internal sku', 'vendor sku', 'part']),
        processedBy: guessCol(parsed.headers, ['processed by', 'processor', 'user'])
      });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSelectChubFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const parsed = await parseWorkbookFile(file);
      setChubData(parsed);
      setChubMap({
        poNumber: guessCol(parsed.headers, ['po number', 'po#', 'po #', 'customer po', 'po no']),
        orderCloseDate: guessCol(parsed.headers, ['order close date', 'close date', 'ship date', 'shipped date']),
        internalSku: guessCol(parsed.headers, ['apollo sku', 'internal sku', 'vendor sku']),
        processedBy: guessCol(parsed.headers, ['processed by', 'processor'])
      });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleApply = () => {
    const matchedUpdates = previewRows.filter(r => r.matched);
    onApplyUpdates(matchedUpdates, effectiveTargetPortal);
    resetAndClose();
  };

  const matchedRows = previewRows.filter(r => r.matched);
  const unmatchedRows = previewRows.filter(r => !r.matched);
  const matchedCount = matchedRows.length;
  const unmatchedCount = unmatchedRows.length;
  const effectivePreviewTab = matchedCount === 0 && previewTab === 'matched' ? 'all' : previewTab;
  const visiblePreviewRows =
    effectivePreviewTab === 'matched'
      ? matchedRows
      : effectivePreviewTab === 'unmatched'
      ? unmatchedRows
      : [...matchedRows, ...unmatchedRows];
  const canProceedToStep2 = uploadMode === 'single' ? Boolean(singleData) : Boolean(fbData || chubData);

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
                Upload Fulfillment Update (SO#, WH &amp; Close Date)
              </h2>
              <p className="text-[11px] text-slate-500">
                Matches booked POs by PO# — upload 1 combined file or merge separate Fishbowl &amp; Chub exports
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
              {/* Upload Mode Toggle + Sample Template */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setUploadMode('single')}
                    className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                      uploadMode === 'single' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    1 Combined File (Simple — Recommended)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadMode('dual')}
                    className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                      uploadMode === 'dual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Merge 2 Separate Files (Fishbowl + Chub)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={downloadSampleFulfillmentCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Download Sample CSV</span>
                </button>
              </div>

              {/* Portal Selector (Searchable Single-Select) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <SearchableSelect
                  label="Portal Scope (Keep 'All Portals' unless limiting to one marketplace)"
                  options={portalChoices}
                  value={selectedPortal}
                  onChange={setSelectedPortal}
                  multiple={false}
                  allowAll={false}
                  allLabel="Select Portal..."
                />
                <p className="text-[11px] text-slate-500">
                  {effectiveTargetPortal === 'ALL'
                    ? 'Matching PO numbers across all portals.'
                    : (() => {
                        const rule = portalSettings?.[effectiveTargetPortal];
                        return rule?.penaltyApplicable
                          ? `Matching POs for ${effectiveTargetPortal} • Late Penalty Rule: Yes (${rule.penaltyPercent ?? 0}%)`
                          : `Matching POs for ${effectiveTargetPortal} • Late Penalty Rule: Exempt (0%)`;
                      })()}
                </p>
              </div>

              {uploadMode === 'single' ? (
                <div className="rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">
                        Upload Fulfillment Excel / CSV (PO#, SO#, WH, Order Close Date)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Include PO Number plus any columns you want to update — leave out any column you don&apos;t have yet
                      </p>
                    </div>
                    {singleData && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        {singleData.rows.length} rows
                      </span>
                    )}
                  </div>

                  <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-8 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/20 transition-colors">
                    <UploadCloud className="h-9 w-9 text-indigo-500 mb-2" />
                    <span className="text-xs font-semibold text-slate-800 text-center">
                      {singleData ? singleData.fileName : 'Click to select Excel (.xlsx, .xls) or CSV file'}
                    </span>
                    <span className="text-[11px] text-slate-400 mt-1">
                      Automatically detects WH (CA / NJ / TX / FL) &amp; SO Tag from SO# if WH column is omitted
                    </span>
                    <input type="file" accept=".xlsx,.xls,.csv" onChange={handleSelectSingleFile} className="hidden" />
                  </label>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* File 1: Fishbowl File */}
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-xs font-bold text-slate-900">1. Fishbowl File (SO &amp; Warehouse)</h3>
                        <p className="text-[11px] text-slate-500">Contains Customer PO &amp; SO# (extracts WH: CA/NJ/TX/FL)</p>
                      </div>
                      {fbData && (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          {fbData.rows.length} rows
                        </span>
                      )}
                    </div>

                    <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/20 transition-colors">
                      <UploadCloud className="h-8 w-8 text-indigo-500 mb-1.5" />
                      <span className="text-xs font-semibold text-slate-800 text-center">
                        {fbData ? fbData.fileName : 'Select Fishbowl Excel / CSV'}
                      </span>
                      <span className="text-[10px] text-slate-400 mt-1">Optional if updating Close Date only</span>
                      <input type="file" accept=".xlsx,.xls,.csv" onChange={handleSelectFbFile} className="hidden" />
                    </label>
                  </div>

                  {/* File 2: Chub File */}
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-xs font-bold text-slate-900">2. Chub File (Order Close Date)</h3>
                        <p className="text-[11px] text-slate-500">Contains PO# &amp; Order close date (FB &amp; Chub)</p>
                      </div>
                      {chubData && (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          {chubData.rows.length} rows
                        </span>
                      )}
                    </div>

                    <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/20 transition-colors">
                      <UploadCloud className="h-8 w-8 text-emerald-600 mb-1.5" />
                      <span className="text-xs font-semibold text-slate-800 text-center">
                        {chubData ? chubData.fileName : 'Select Chub Excel / CSV'}
                      </span>
                      <span className="text-[10px] text-slate-400 mt-1">Optional if updating SO / WH only</span>
                      <input type="file" accept=".xlsx,.xls,.csv" onChange={handleSelectChubFile} className="hidden" />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              {/* Column Mappers */}
              {uploadMode === 'single' && singleData ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                  <h4 className="text-xs font-bold text-slate-800">Map Columns ({singleData.fileName})</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">PO Number (Lookup Key) *</label>
                      <SearchableSelect
                        compact
                        multiple={false}
                        allowAll={false}
                        allLabel="-- Select PO Column --"
                        options={singleData.headers}
                        value={singleMap.poNumber}
                        onChange={(val) => setSingleMap(p => ({ ...p, poNumber: val }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">SO Number (Optional)</label>
                      <SearchableSelect
                        compact
                        multiple={false}
                        allowAll={false}
                        allLabel="-- Skip --"
                        options={singleData.headers}
                        value={singleMap.soNumber}
                        onChange={(val) => setSingleMap(p => ({ ...p, soNumber: val }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">Order Close Date (Optional)</label>
                      <SearchableSelect
                        compact
                        multiple={false}
                        allowAll={false}
                        allLabel="-- Skip --"
                        options={singleData.headers}
                        value={singleMap.orderCloseDate}
                        onChange={(val) => setSingleMap(p => ({ ...p, orderCloseDate: val }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">Assigned to WH (Auto from SO# if skipped)</label>
                      <SearchableSelect
                        compact
                        multiple={false}
                        allowAll={false}
                        allLabel="-- Auto from SO# --"
                        options={singleData.headers}
                        value={singleMap.assignedToWh}
                        onChange={(val) => setSingleMap(p => ({ ...p, assignedToWh: val }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">Processed by (Optional)</label>
                      <SearchableSelect
                        compact
                        multiple={false}
                        allowAll={false}
                        allLabel="-- Skip --"
                        options={singleData.headers}
                        value={singleMap.processedBy}
                        onChange={(val) => setSingleMap(p => ({ ...p, processedBy: val }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">Apollo SKU (Only if Item Split)</label>
                      <SearchableSelect
                        compact
                        multiple={false}
                        allowAll={false}
                        allLabel="-- PO Level (All Items) --"
                        options={singleData.headers}
                        value={singleMap.internalSku}
                        onChange={(val) => setSingleMap(p => ({ ...p, internalSku: val }))}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {fbData && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
                      <h4 className="text-xs font-bold text-slate-800">Fishbowl File Mapping ({fbData.fileName})</h4>
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">Customer PO (Lookup Key) *</label>
                          <SearchableSelect
                            compact
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Select --"
                            options={fbData.headers}
                            value={fbMap.poNumber}
                            onChange={(val) => setFbMap(p => ({ ...p, poNumber: val }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">SO # (Extracts WH &amp; Tag) *</label>
                          <SearchableSelect
                            compact
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Select --"
                            options={fbData.headers}
                            value={fbMap.soNumber}
                            onChange={(val) => setFbMap(p => ({ ...p, soNumber: val }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">Warehouse (Optional)</label>
                          <SearchableSelect
                            compact
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Auto from SO# --"
                            options={fbData.headers}
                            value={fbMap.assignedToWh}
                            onChange={(val) => setFbMap(p => ({ ...p, assignedToWh: val }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">Processed by (Optional)</label>
                          <SearchableSelect
                            compact
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Skip --"
                            options={fbData.headers}
                            value={fbMap.processedBy}
                            onChange={(val) => setFbMap(p => ({ ...p, processedBy: val }))}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {chubData && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
                      <h4 className="text-xs font-bold text-slate-800">Chub File Mapping ({chubData.fileName})</h4>
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">PO # (Lookup Key) *</label>
                          <SearchableSelect
                            compact
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Select --"
                            options={chubData.headers}
                            value={chubMap.poNumber}
                            onChange={(val) => setChubMap(p => ({ ...p, poNumber: val }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">Order Close Date *</label>
                          <SearchableSelect
                            compact
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Select --"
                            options={chubData.headers}
                            value={chubMap.orderCloseDate}
                            onChange={(val) => setChubMap(p => ({ ...p, orderCloseDate: val }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">Apollo SKU (If Item Split)</label>
                          <SearchableSelect
                            compact
                            multiple={false}
                            allowAll={false}
                            allLabel="-- PO Level (All Items) --"
                            options={chubData.headers}
                            value={chubMap.internalSku}
                            onChange={(val) => setChubMap(p => ({ ...p, internalSku: val }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">Processed by (Optional)</label>
                          <SearchableSelect
                            compact
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Skip --"
                            options={chubData.headers}
                            value={chubMap.processedBy}
                            onChange={(val) => setChubMap(p => ({ ...p, processedBy: val }))}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Live VLOOKUP Preview */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-slate-800">PO Match Preview</span>
                    <span className="ml-2 text-[11px] text-slate-500">
                      ({matchedCount} of {orderByPoMap.size} booked POs matched)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewTab('matched')}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        effectivePreviewTab === 'matched'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                      <span>Matched POs ({matchedCount})</span>
                    </button>
                    {unmatchedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setPreviewTab('unmatched')}
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          effectivePreviewTab === 'unmatched'
                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                        title="PO numbers in this CSV that are not present in Order Booking (automatically skipped)"
                      >
                        <AlertTriangle className="h-3 w-3 text-amber-600" />
                        <span>Extra in CSV / Not Booked ({unmatchedCount})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewTab('all')}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        effectivePreviewTab === 'all'
                          ? 'border-slate-400 bg-slate-100 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      All ({previewRows.length})
                    </button>
                  </div>
                </div>

                {unmatchedCount > 0 && (
                  <p className="text-[11px] text-slate-500">
                    The <strong>{unmatchedCount}</strong> extra rows in your CSV are POs not in Order Booking (for example, older months&apos; orders in a portal search export) — they are safely skipped, and only your <strong>{matchedCount} Matched POs</strong> will update.
                  </p>
                )}

                <div className="max-h-56 overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs whitespace-nowrap">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">PO Number</th>
                        <th className="py-2 px-3">SO #</th>
                        <th className="py-2 px-3">WH (Auto)</th>
                        <th className="py-2 px-3">SO Tag</th>
                        <th className="py-2 px-3">Due Date</th>
                        <th className="py-2 px-3">Close Date</th>
                        <th className="py-2 px-3 text-right">Close Days</th>
                        <th className="py-2 px-3 text-right">Penalty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visiblePreviewRows.slice(0, 50).map((row, i) => (
                        <tr key={i} className={row.matched ? '' : 'bg-amber-50/40'}>
                          <td className="py-2 px-3">
                            {row.matched ? (
                              <span className="text-emerald-700 font-semibold">Matched</span>
                            ) : (
                              <span className="text-amber-700 font-semibold">Not in Booked POs</span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-900">{row.poNumber}</td>
                          <td className="py-2 px-3 font-mono text-slate-700">{row.poLevel.soNumber || row.existing?.soNumber || '—'}</td>
                          <td className="py-2 px-3 font-semibold text-indigo-700">{row.poLevel.assignedToWh || row.existing?.assignedToWh || '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{row.poLevel.soOrderTag || row.existing?.soOrderTag || '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{row.dueDate || '—'}</td>
                          <td className="py-2 px-3 text-slate-700">{row.nextClose || '—'}</td>
                          <td className="py-2 px-3 text-right font-mono">{row.closeDays !== '' && row.closeDays !== undefined ? row.closeDays : '—'}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold">{row.penalty !== '' && row.penalty !== undefined ? row.penalty : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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
              Back to File Upload
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            {step === 1 ? (
              <button
                type="button"
                disabled={!canProceedToStep2}
                onClick={() => setStep(2)}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <span>Map Columns &amp; Preview</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={matchedCount === 0}
                onClick={handleApply}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <span>Apply Updates to {matchedCount} POs</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
