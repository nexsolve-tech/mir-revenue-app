import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  BookmarkCheck
} from 'lucide-react';
import { evaluateLineVariation, formatMonthMmmYy } from '../utils/skuComparison';
import { computeOrderFinancials, getPortalProcessingFee, normalizeExcelDate } from '../utils/fulfillmentCalc';
import SearchableSelect from './SearchableSelect';

const ORDER_SCHEMA_FIELDS = [
  { key: 'poNumber', label: 'PO Number *', required: true },
  { key: 'portalName', label: 'Portal Name Column (For Multi-Portal Files)', required: false },
  { key: 'soNumber', label: 'SO Number', required: false },
  { key: 'orderMonth', label: 'Order Month (mmm-yy)', required: false },
  { key: 'poDate', label: 'PO Date', required: false },
  { key: 'zipCode', label: 'ZIP Code', required: false },
  { key: 'internalSku', label: 'Apollo SKU (Internal SKU) *', required: true },
  { key: 'orderQty', label: 'Order Qty *', required: true },
  { key: 'unitPrice', label: 'Unit Price *', required: true },
  { key: 'orderValue', label: 'Order Value (Auto: Qty × Price)', required: false },
  { key: 'expectedPayment', label: 'Expected Payment (Auto: Value − Fee)', required: false }
];

const SKU_SCHEMA_FIELDS = [
  { key: 'mirSkuCode', label: 'MIR SKU Code *', required: true },
  { key: 'baseProductCode', label: 'Base Product Code', required: false },
  { key: 'type', label: 'Type (Sample/Actual/Pallet)', required: false },
  { key: 'skuDescription', label: 'SKU Description', required: false },
  { key: 'portalName', label: 'Portal Name (Optional — uses selected Portal)', required: false },
  { key: 'internalSkuCode', label: 'Apollo SKU (Internal SKU) *', required: true },
  { key: 'skuStatus', label: 'SKU Status', required: false },
  { key: 'packSize', label: 'Pack Size', required: false },
  { key: 'packSizeEffectiveDate', label: 'Pack Size Effective Date', required: false },
  { key: 'length', label: 'Length', required: false },
  { key: 'height', label: 'Height', required: false },
  { key: 'width', label: 'Width', required: false },
  { key: 'uom', label: 'UOM (Sheet/Sq. ft)', required: false },
  { key: 'weight', label: 'Weight', required: false },
  { key: 'msrp', label: 'MSRP', required: false },
  { key: 'msrpEffectiveDate', label: 'MSRP Effective Date', required: false },
  { key: 'unitPrice', label: 'Unit Price *', required: true },
  { key: 'unitEffectiveDate', label: 'Unit Effective Date', required: false },
  { key: 'batchNo', label: 'Batch No.', required: false },
  { key: 'launchDate', label: 'Launch Date', required: false }
];

function normalizeDateString(rawVal) {
  return normalizeExcelDate(rawVal);
}

function findTrueHeaderRowIndex(matrix) {
  const keywords = ['po', 'order', 'sku', 'qty', 'quantity', 'price', 'amount', 'mir', 'internal', 'uom', 'msrp'];
  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const row = matrix[i] || [];
    const nonEmpty = row.map(c => String(c || '').trim()).filter(Boolean);
    if (nonEmpty.length < 2) continue;
    const joined = nonEmpty.join(' ').toLowerCase();
    const hits = keywords.filter(kw => joined.includes(kw));
    if (hits.length >= 2) return i;
  }
  return 0;
}

function cleanCellText(rawVal) {
  return String(rawVal ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseExcelNumber(rawVal) {
  if (rawVal === '' || rawVal === null || rawVal === undefined) return '';
  if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : '';
  const cleaned = String(rawVal).replace(/[$,\s]/g, '').trim();
  if (!cleaned) return '';
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : '';
}

function autoMatchMapping(headers, schemaFields) {
  const aliases = {
    poNumber: ['po number', 'po no.', 'po no', 'po#', 'po #', 'customer po#', 'customer po #', 'customer po', 'purchase order', 'customer order #', 'order number', 'order #', 'po'],
    soNumber: ['so number', 'so no.', 'so no', 'so#', 'so #', 'sales order'],
    orderMonth: ['order month', 'month'],
    poDate: ['po date', 'order date', 'date'],
    zipCode: ['zip code', 'ship to zip', 'postal code', 'zip'],
    portalName: [
      'portal name',
      'portal',
      'retailer',
      'trading partner',
      'channel',
      'marketplace',
      'merchant',
      'partner',
      'customer name',
      'account',
      'store'
    ],
    internalSku: [
      'apollo sku (internal sku)',
      'apollo sku',
      'internal sku',
      'internal sku code',
      'apollo item',
      'merchant sku',
      'vendor sku',
      'portal sku',
      'customer sku',
      'buyer sku',
      'vendor item',
      'item id',
      'sku'
    ],
    orderQty: ['order qty', 'qty ordered', 'quantity', 'qty'],
    unitPrice: ['unit price', 'unit cost', 'price', 'cost'],
    orderValue: ['order value', 'extended cost', 'line total', 'total'],
    expectedPayment: ['expected payment', 'expected payout'],
    mirSkuCode: ['mir sku code', 'mir sku'],
    baseProductCode: ['base product code', 'base product', 'parent sku', 'family code'],
    internalSkuCode: [
      'apollo sku (internal sku)',
      'apollo sku',
      'internal sku code',
      'internal sku',
      'merchant sku',
      'vendor sku'
    ],
    skuDescription: ['sku description', 'description', 'title', 'product name'],
    type: ['type', 'product type'],
    skuStatus: ['sku status', 'status'],
    packSize: ['pack size', 'pack'],
    packSizeEffectiveDate: ['pack size effective date', 'pack effective'],
    length: ['length'],
    height: ['height'],
    width: ['width'],
    uom: ['uom', 'unit of measure'],
    weight: ['weight', 'wt'],
    msrp: ['msrp'],
    msrpEffectiveDate: ['msrp effective date'],
    unitEffectiveDate: ['unit effective date'],
    batchNo: ['batch no', 'batch no.', 'batch number', 'batch #', 'batch'],
    launchDate: ['launch date', 'launched date', 'go live date']
  };

  const excludedForInternalSku = ['mir sku', 'base product', 'sku description', 'sku status'];

  const map = {};
  schemaFields.forEach(field => {
    const candidates = aliases[field.key] || [field.label.toLowerCase()];
    const isSkuLookupField = field.key === 'internalSku' || field.key === 'internalSkuCode';

    // 1. Exact header match in alias priority order
    let matched = '';
    for (const alias of candidates) {
      const hit = headers.find(h => cleanCellText(h).toLowerCase() === alias);
      if (hit) {
        matched = hit;
        break;
      }
    }

    // 2. Partial match in alias priority order, excluding MIR/Description/Status columns for Apollo SKU lookup
    if (!matched) {
      for (const alias of candidates) {
        const hit = headers.find(h => {
          const clean = cleanCellText(h).toLowerCase();
          if (isSkuLookupField && excludedForInternalSku.some(ex => clean.includes(ex))) {
            return false;
          }
          return clean.includes(alias);
        });
        if (hit) {
          matched = hit;
          break;
        }
      }
    }

    if (matched) map[field.key] = matched;
  });
  return map;
}

function guessAppPortal(rawValue, portalsList = []) {
  const clean = cleanCellText(rawValue);
  if (!clean) return '';
  const low = clean.toLowerCase();

  const exact = portalsList.find(p => cleanCellText(p).toLowerCase() === low);
  if (exact) return exact;

  const findPreferred = (preferredName) =>
    portalsList.find(p => cleanCellText(p).toLowerCase() === preferredName.toLowerCase()) || preferredName;

  if (/\bthd\b|home\s*depot/i.test(clean)) return findPreferred('The Home Depot (THD)');
  if (/lowe'?s/i.test(clean)) return findPreferred("Lowe's");
  if (/wayfair/i.test(clean)) return findPreferred('Wayfair');
  if (/\bzoro\b/i.test(clean)) return findPreferred('Zoro');
  if (/amazon/i.test(clean)) return findPreferred('Amazon US');
  if (/walmart/i.test(clean)) return findPreferred('Walmart Marketplace');
  if (/shopify/i.test(clean)) return findPreferred('Shopify Store');
  if (/\bhdqc\b/i.test(clean)) return findPreferred('HDQC');
  if (/overstock|beyond/i.test(clean)) return findPreferred('Overstock / Beyond');
  if (/target/i.test(clean)) return findPreferred('Target Plus');
  if (/ebay/i.test(clean)) return findPreferred('eBay US');
  if (/etsy/i.test(clean)) return findPreferred('Etsy');
  if (/houzz/i.test(clean)) return findPreferred('Houzz');

  const partial = portalsList.find(p => {
    const pLow = cleanCellText(p).toLowerCase();
    return pLow.includes(low) || low.includes(pLow);
  });
  return partial || '';
}

function buildPortalValueMapForRows(rows, portalCol, portalsList) {
  const next = {};
  if (!portalCol) return next;
  rows.forEach(row => {
    const raw = cleanCellText(row[portalCol]);
    if (!raw || Object.prototype.hasOwnProperty.call(next, raw)) return;
    next[raw] = guessAppPortal(raw, portalsList);
  });
  return next;
}

export default function ExcelUploadModal({
  isOpen,
  onClose,
  mode = 'orders', // 'orders' | 'skus'
  portals = [],
  skus = [],
  existingOrders = [],
  portalSettings = {},
  savedTemplates = {},
  onSaveTemplate,
  onDownloadSkuSampleCsv,
  onImportOrders,
  onImportSkus
}) {
  const [step, setStep] = useState(1);
  const [fileName, setFileName] = useState('');
  const [portalUploadMode, setPortalUploadMode] = useState('single'); // 'single' | 'multi'
  const [defaultPortal, setDefaultPortal] = useState(portals[0] || 'The Home Depot (THD)');
  const [rawHeaders, setRawHeaders] = useState([]);
  const [rawRows, setRawRows] = useState([]);
  const [columnMap, setColumnMap] = useState({});
  const [portalValueMap, setPortalValueMap] = useState({});
  const [templateName, setTemplateName] = useState('');
  const [updateExistingSkus, setUpdateExistingSkus] = useState(true);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const schemaFields = (mode === 'skus' ? SKU_SCHEMA_FIELDS : ORDER_SCHEMA_FIELDS).map(f => {
    if (mode === 'orders' && f.key === 'portalName') {
      return {
        ...f,
        label:
          portalUploadMode === 'multi'
            ? 'Portal Name Column * (3-Portal File)'
            : 'Portal Name Column (Optional — overrides selected Portal)',
        required: portalUploadMode === 'multi'
      };
    }
    return f;
  });
  const templatePrefix = mode === 'skus' ? 'sku_' : 'order_';
  const relevantTemplates = Object.entries(savedTemplates || {}).filter(([k]) => k.startsWith(templatePrefix));

  const resetAndClose = () => {
    setStep(1);
    setFileName('');
    setRawHeaders([]);
    setRawRows([]);
    setColumnMap({});
    setPortalValueMap({});
    setError('');
    onClose();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      let matrix = [];
      for (const sheetName of workbook.SheetNames) {
        const candidate = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '' });
        if (candidate && candidate.length >= 2) {
          matrix = candidate;
          break;
        }
      }

      if (!matrix || matrix.length < 2) {
        setError('No tabular rows found in the uploaded file.');
        return;
      }

      const headerIdx = findTrueHeaderRowIndex(matrix);
      const headers = matrix[headerIdx].map(h => cleanCellText(h)).filter(Boolean);
      const dataRows = [];

      for (let i = headerIdx + 1; i < matrix.length; i++) {
        const rowArr = matrix[i];
        if (!rowArr || rowArr.every(c => cleanCellText(c) === '')) continue;
        const obj = {};
        matrix[headerIdx].forEach((hdr, colIdx) => {
          const cleanHdr = cleanCellText(hdr);
          if (cleanHdr) obj[cleanHdr] = rowArr[colIdx] !== undefined ? rowArr[colIdx] : '';
        });
        dataRows.push(obj);
      }

      if (dataRows.length === 0) {
        setError('File headers found, but 0 data rows exist below the header row.');
        return;
      }

      const initialMap = autoMatchMapping(headers, schemaFields);
      if (mode === 'orders' && portalUploadMode === 'single') {
        delete initialMap.portalName;
      }
      setRawHeaders(headers);
      setRawRows(dataRows);
      setColumnMap(initialMap);
      setPortalValueMap(
        mode === 'orders' && initialMap.portalName
          ? buildPortalValueMapForRows(dataRows, initialMap.portalName, portals)
          : {}
      );
      setStep(2);
    } catch (err) {
      setError(`Could not parse file: ${err.message}`);
    }
  };

  const applySavedTemplate = (tKey) => {
    const tpl = savedTemplates[tKey];
    if (tpl?.mapping) {
      const nextMap = tpl.mapping.columnMap || tpl.mapping;
      setColumnMap(nextMap);
      if (mode === 'orders' && nextMap.portalName) {
        const autoMap = buildPortalValueMapForRows(rawRows, nextMap.portalName, portals);
        const savedPortalValues = tpl.mapping.portalValueMap || {};
        setPortalValueMap({ ...autoMap, ...savedPortalValues });
      }
    }
  };

  const resolveRowPortal = (row) => {
    if (columnMap.portalName) {
      const rawPortal = cleanCellText(row[columnMap.portalName]);
      if (rawPortal) {
        const mapped = portalValueMap[rawPortal];
        if (mapped === '__KEEP_RAW__') return rawPortal;
        if (mapped) return mapped;
        return guessAppPortal(rawPortal, portals) || rawPortal;
      }
    }
    return portalUploadMode === 'single' ? defaultPortal : defaultPortal || '';
  };

  const uniqueFilePortals = (() => {
    if (mode !== 'orders' || step !== 2 || !columnMap.portalName) return [];
    const counts = new Map();
    rawRows.forEach(row => {
      const raw = cleanCellText(row[columnMap.portalName]);
      if (!raw) return;
      counts.set(raw, (counts.get(raw) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([rawValue, count]) => ({ rawValue, count }));
  })();

  const handleConfirmImport = () => {
    if (mode === 'skus') {
      const parsedSkus = rawRows.map(row => ({
        mirSkuCode: columnMap.mirSkuCode ? cleanCellText(row[columnMap.mirSkuCode]) : '',
        baseProductCode: columnMap.baseProductCode ? cleanCellText(row[columnMap.baseProductCode]) : '',
        internalSkuCode: columnMap.internalSkuCode ? cleanCellText(row[columnMap.internalSkuCode]) : '',
        skuDescription: columnMap.skuDescription ? cleanCellText(row[columnMap.skuDescription]) : '',
        type: columnMap.type ? cleanCellText(row[columnMap.type]) || 'Actual' : 'Actual',
        portalName: columnMap.portalName ? cleanCellText(row[columnMap.portalName]) || defaultPortal : defaultPortal,
        skuStatus: columnMap.skuStatus ? cleanCellText(row[columnMap.skuStatus]) || 'Live' : 'Live',
        packSize: columnMap.packSize ? cleanCellText(row[columnMap.packSize]) : '',
        packSizeEffectiveDate: columnMap.packSizeEffectiveDate ? normalizeDateString(row[columnMap.packSizeEffectiveDate]) : '',
        length: columnMap.length ? parseExcelNumber(row[columnMap.length]) : '',
        height: columnMap.height ? parseExcelNumber(row[columnMap.height]) : '',
        width: columnMap.width ? parseExcelNumber(row[columnMap.width]) : '',
        uom: columnMap.uom ? cleanCellText(row[columnMap.uom]) || 'Sheet' : 'Sheet',
        weight: columnMap.weight ? parseExcelNumber(row[columnMap.weight]) : '',
        msrp: columnMap.msrp ? parseExcelNumber(row[columnMap.msrp]) : '',
        msrpEffectiveDate: columnMap.msrpEffectiveDate ? normalizeDateString(row[columnMap.msrpEffectiveDate]) : '',
        unitPrice: columnMap.unitPrice ? parseExcelNumber(row[columnMap.unitPrice]) : '',
        unitEffectiveDate: columnMap.unitEffectiveDate ? normalizeDateString(row[columnMap.unitEffectiveDate]) : '',
        batchNo: columnMap.batchNo ? cleanCellText(row[columnMap.batchNo]) : '',
        launchDate: columnMap.launchDate ? normalizeDateString(row[columnMap.launchDate]) : '',
        customFieldValues: {}
      }));

      if (templateName.trim() && onSaveTemplate) {
        onSaveTemplate(`${templatePrefix}${templateName.trim()}`, columnMap);
      }
      onImportSkus(parsedSkus, updateExistingSkus);
      resetAndClose();
      return;
    }

    if (mode === 'orders' && !columnMap.poNumber) {
      setError('Please select the PO Number * column before importing.');
      return;
    }

    if (mode === 'orders' && portalUploadMode === 'multi' && !columnMap.portalName) {
      setError('Please select the Portal Name Column for Common / Multi-Portal upload, or switch to Portal-Wise upload.');
      return;
    }

    if (mode === 'orders' && columnMap.portalName) {
      const unmappedPortals = uniqueFilePortals
        .filter(({ rawValue }) => !portalValueMap[rawValue])
        .map(({ rawValue }) => rawValue);
      if (unmappedPortals.length > 0) {
        setError(
          `Please map all Portal values found in "${columnMap.portalName}" before importing: ${unmappedPortals.join(', ')}`
        );
        return;
      }
    }

    // Group Order Booking rows by PO Number (+ resolved portal) so multi-SKU POs merge cleanly
    const poGroups = new Map();
    rawRows.forEach((row, idx) => {
      const poNum = columnMap.poNumber ? cleanCellText(row[columnMap.poNumber]) : '';
      if (!poNum) return;

      const poDate = columnMap.poDate ? normalizeDateString(row[columnMap.poDate]) : new Date().toISOString().slice(0, 10);
      const orderMonth = columnMap.orderMonth && row[columnMap.orderMonth]
        ? cleanCellText(row[columnMap.orderMonth])
        : formatMonthMmmYy(poDate);
      const portalName = resolveRowPortal(row);
      const groupKey = `${portalName.toLowerCase()}__${poNum.toLowerCase()}`;

      const lineItem = {
        id: `li-imp-${Date.now()}-${idx}`,
        internalSku: columnMap.internalSku ? cleanCellText(row[columnMap.internalSku]) : '',
        orderQty: columnMap.orderQty ? parseExcelNumber(row[columnMap.orderQty]) : '',
        unitPrice: columnMap.unitPrice ? parseExcelNumber(row[columnMap.unitPrice]) : '',
        orderValue: columnMap.orderValue ? parseExcelNumber(row[columnMap.orderValue]) : '',
        expectedPayment: columnMap.expectedPayment ? parseExcelNumber(row[columnMap.expectedPayment]) : ''
      };

      if (!poGroups.has(groupKey)) {
        poGroups.set(groupKey, {
          poNumber: poNum,
          soNumber: columnMap.soNumber ? cleanCellText(row[columnMap.soNumber]) : '',
          orderMonth,
          poDate,
          zipCode: columnMap.zipCode ? cleanCellText(row[columnMap.zipCode]) : '',
          portalName,
          lineItems: [lineItem],
          orderDay: '',
          orderDueDay: '',
          assignedToWh: '',
          processedBy: '',
          orderCloseDate: '',
          closeWithinDays: '',
          penalty: '',
          customFieldValues: {}
        });
      } else {
        poGroups.get(groupKey).lineItems.push(lineItem);
      }
    });

    const groupedOrders = Array.from(poGroups.values()).map(o => {
      const totalQty = o.lineItems.reduce((sum, l) => sum + (Number(l.orderQty) || 0), 0);
      const financials = computeOrderFinancials(o, portalSettings);

      return {
        ...o,
        internalSku: o.lineItems.map(l => l.internalSku).filter(Boolean).join(', '),
        orderQty: totalQty,
        unitPrice: o.lineItems[0]?.unitPrice ?? '',
        lineItems: financials.lineItems,
        orderValue: financials.orderValue,
        expectedPayment: financials.expectedPayment,
        platformProcessingFee: financials.platformProcessingFee
      };
    });

    if (groupedOrders.length === 0) {
      setError('No non-empty PO Numbers were found in the mapped PO Number column.');
      return;
    }

    if (groupedOrders.some(o => !o.portalName)) {
      setError('Some rows have an empty Portal cell. Map all rows or choose a Fallback Portal in Step 1.');
      return;
    }

    if (templateName.trim() && onSaveTemplate) {
      const tplPayload = columnMap.portalName
        ? { columnMap, portalValueMap }
        : columnMap;
      onSaveTemplate(`${templatePrefix}${templateName.trim()}`, tplPayload);
    }

    onImportOrders(groupedOrders);
    resetAndClose();
  };

  // Preview breakdown for Order Booking imports
  const existingPoKeySet = new Set(
    (existingOrders || []).map(o => cleanCellText(o.poNumber).toLowerCase()).filter(Boolean)
  );
  const previewStats = (() => {
    const stats = {
      totalVariations: 0,
      notFoundCount: 0,
      portalMismatchCount: 0,
      priceDiffCount: 0,
      statusWarnCount: 0,
      sampleUnmatched: [],
      newPoCount: 0,
      duplicatePoCount: 0
    };
    if (mode !== 'orders' || step !== 2) return stats;

    const seenFilePos = new Set();
    rawRows.forEach(row => {
      const poNum = columnMap.poNumber ? cleanCellText(row[columnMap.poNumber]).toLowerCase() : '';
      if (poNum && !seenFilePos.has(poNum)) {
        seenFilePos.add(poNum);
        if (existingPoKeySet.has(poNum)) stats.duplicatePoCount++;
        else stats.newPoCount++;
      }

      const line = {
        internalSku: columnMap.internalSku ? cleanCellText(row[columnMap.internalSku]) : '',
        unitPrice: columnMap.unitPrice ? parseExcelNumber(row[columnMap.unitPrice]) : ''
      };
      const portal = resolveRowPortal(row);
      const ev = evaluateLineVariation(line, portal, skus);
      if (ev.hasVariation) {
        stats.totalVariations++;
        if (!ev.matchedSku) {
          stats.notFoundCount++;
          if (line.internalSku && stats.sampleUnmatched.length < 3 && !stats.sampleUnmatched.includes(line.internalSku)) {
            stats.sampleUnmatched.push(line.internalSku);
          }
        } else {
          if (ev.reasons.some(r => r.startsWith('Portal mismatch'))) stats.portalMismatchCount++;
          if (ev.reasons.some(r => r.startsWith('Unit Price') || r.startsWith('Master Unit Price'))) stats.priceDiffCount++;
          if (ev.reasons.some(r => r.startsWith('SKU Status'))) stats.statusWarnCount++;
        }
      }
    });
    return stats;
  })();
  const previewVariationCount = previewStats.totalVariations;
  const selectedPortalFee = getPortalProcessingFee(portalSettings, defaultPortal);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {mode === 'skus' ? 'Bulk Upload SKU Master' : 'Bulk Upload Order Booking'}
              </h2>
              <p className="text-[11px] text-slate-500">
                Excel / CSV import with saved templates & automatic duplicate protection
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
              {mode === 'skus' && onDownloadSkuSampleCsv && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-emerald-900">Need the exact upload format?</div>
                    <div className="text-[11px] text-emerald-700">
                      Download the sample CSV containing MIR SKU, Base Product, Portal Name & Apollo SKU examples.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onDownloadSkuSampleCsv}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Download Sample CSV
                  </button>
                </div>
              )}

              {mode === 'orders' ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                      Upload Mode *
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPortalUploadMode('single');
                          if (!defaultPortal) setDefaultPortal(portals[0] || 'The Home Depot (THD)');
                        }}
                        className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                          portalUploadMode === 'single'
                            ? 'border-indigo-500 bg-indigo-50/70 text-indigo-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">Portal-Wise Upload</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Single portal file (e.g. only THD or only Lowe&apos;s)
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPortalUploadMode('multi');
                          setDefaultPortal('');
                        }}
                        className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                          portalUploadMode === 'multi'
                            ? 'border-indigo-500 bg-indigo-50/70 text-indigo-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">Common / Multi-Portal File</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          1 file with 2 or 3 portals — map Portal column &amp; values in next step
                        </div>
                      </button>
                    </div>
                  </div>

                  <SearchableSelect
                    label={
                      portalUploadMode === 'single'
                        ? 'Portal Name * (Applied to all POs in this upload)'
                        : 'Fallback Portal (Used only if a row has a blank Portal cell)'
                    }
                    options={portals}
                    value={defaultPortal}
                    onChange={setDefaultPortal}
                    multiple={false}
                    allowAll={portalUploadMode === 'multi'}
                    allLabel={portalUploadMode === 'multi' ? '-- None (Use File Portal Column) --' : 'Select Portal...'}
                  />
                </div>
              ) : (
                <div>
                  <SearchableSelect
                    label="Default Portal Name (Used if Portal Name column is not mapped)"
                    options={portals}
                    value={defaultPortal}
                    onChange={setDefaultPortal}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Portal..."
                  />
                </div>
              )}

              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-10 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/20 transition-colors">
                <UploadCloud className="h-10 w-10 text-indigo-500 mb-2" />
                <span className="text-xs font-semibold text-slate-800">
                  Click to select Excel (.xlsx, .xls) or CSV file
                </span>
                <span className="text-[11px] text-slate-400 mt-1">
                  Automatically skips portal preamble/title lines (like CommerceHub search headers)
                </span>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
              </label>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                <div>
                  <span className="font-semibold text-slate-800">{fileName}</span>
                  <span className="ml-2 text-slate-500">({rawRows.length} rows detected)</span>
                  {mode === 'orders' && !columnMap.portalName && (
                    <span className="ml-2 text-slate-500">
                      • {defaultPortal} Fee: <strong className="font-mono text-indigo-700">${selectedPortalFee.toFixed(2)}</strong>
                    </span>
                  )}
                  {mode === 'orders' && columnMap.portalName && (
                    <span className="ml-2 text-indigo-700 font-medium">
                      • Common Multi-Portal ({uniqueFilePortals.length} portal value{uniqueFilePortals.length === 1 ? '' : 's'} detected)
                    </span>
                  )}
                </div>
                {mode === 'orders' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" />
                      {previewStats.newPoCount} New POs to Add
                    </span>
                    {previewStats.duplicatePoCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        {previewStats.duplicatePoCount} Duplicate POs (Will Skip)
                      </span>
                    )}
                    {previewVariationCount > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        <span>
                          {previewVariationCount} rows flagged (
                          {[
                            previewStats.notFoundCount ? `${previewStats.notFoundCount} Apollo SKU not found` : '',
                            previewStats.portalMismatchCount ? `${previewStats.portalMismatchCount} Portal mismatch` : '',
                            previewStats.priceDiffCount ? `${previewStats.priceDiffCount} Price diff` : '',
                            previewStats.statusWarnCount ? `${previewStats.statusWarnCount} Status warn` : ''
                          ]
                            .filter(Boolean)
                            .join(', ') || 'check mapped columns'}
                          )
                        </span>
                      </span>
                    ) : null}
                  </div>
                )}
              </div>

              {mode === 'orders' && previewStats.notFoundCount > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
                  <strong>Mapped SKU column:</strong>{' '}
                  <code className="bg-white px-1 rounded border border-amber-200">{columnMap.internalSku || '(None)'}</code>
                  {previewStats.sampleUnmatched.length > 0 && (
                    <span className="ml-2">
                      • Sample unmatched values: <span className="font-mono font-semibold">{previewStats.sampleUnmatched.join(', ')}</span>
                    </span>
                  )}
                </div>
              )}

              {relevantTemplates.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium text-slate-500 flex items-center gap-1">
                    <BookmarkCheck className="h-3.5 w-3.5 text-indigo-500" />
                    Load Saved Mapping:
                  </span>
                  {relevantTemplates.map(([k]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => applySavedTemplate(k)}
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      {k.replace(templatePrefix, '')}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {schemaFields.map(field => (
                  <div key={field.key} className="rounded-lg border border-slate-200 p-2.5">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {field.label}
                    </label>
                    <SearchableSelect
                      compact
                      multiple={false}
                      allowAll={false}
                      allLabel="-- Not in File / Skip --"
                      options={rawHeaders}
                      value={columnMap[field.key] || ''}
                      onChange={(val) => {
                        setColumnMap(prev => ({ ...prev, [field.key]: val }));
                        if (mode === 'orders' && field.key === 'portalName') {
                          setPortalValueMap(
                            val ? buildPortalValueMapForRows(rawRows, val, portals) : {}
                          );
                        }
                      }}
                    />
                  </div>
                ))}
              </div>

              {mode === 'orders' && columnMap.portalName && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-indigo-950">
                        Map File Portal Values → App Portal Names
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Matched from column <code className="rounded bg-white px-1 border border-indigo-200">{columnMap.portalName}</code> — map each file name (e.g. &quot;The Home Depot Inc&quot;, &quot;Lowe&apos;s&quot;, or 3rd portal) to its Portal Master name.
                      </div>
                    </div>
                  </div>

                  {uniqueFilePortals.length === 0 ? (
                    <div className="text-xs text-amber-700">
                      No non-empty values found in &quot;{columnMap.portalName}&quot;.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {uniqueFilePortals.map(({ rawValue, count }) => {
                        const mappedVal = portalValueMap[rawValue] || '';
                        const isMapped = Boolean(mappedVal);
                        return (
                          <div
                            key={rawValue}
                            className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                          >
                            <div className="sm:col-span-5 min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate" title={rawValue}>
                                {rawValue}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {count} row{count === 1 ? '' : 's'} in file
                                {!isMapped && (
                                  <span className="ml-1.5 font-semibold text-amber-700">• Select Portal</span>
                                )}
                              </div>
                            </div>
                            <div className="sm:col-span-1 text-center text-slate-400 text-xs">→</div>
                            <div className="sm:col-span-6">
                              <select
                                value={mappedVal}
                                onChange={(e) =>
                                  setPortalValueMap(prev => ({ ...prev, [rawValue]: e.target.value }))
                                }
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium focus:outline-none ${
                                  isMapped
                                    ? 'border-slate-200 bg-white text-slate-800 focus:border-indigo-500'
                                    : 'border-amber-300 bg-amber-50/70 text-amber-900 focus:border-amber-500'
                                }`}
                              >
                                <option value="">-- Select App Portal --</option>
                                {portals.map(p => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                                <option value="__KEEP_RAW__">
                                  + Use file name as-is (&quot;{rawValue}&quot;)
                                </option>
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {mode === 'skus' && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={updateExistingSkus}
                    onChange={(e) => setUpdateExistingSkus(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Update existing SKU Master records if Internal SKU + Portal already exists</span>
                </label>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Save this column mapping as reusable template (Optional)
                </label>
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g. THD CommerceHub Daily Order CSV"
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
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
            {step === 2 && (
              <button
                type="button"
                onClick={handleConfirmImport}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <span>Import {rawRows.length} Rows</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
