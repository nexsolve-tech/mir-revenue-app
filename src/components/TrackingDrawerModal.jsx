import React, { useState, useEffect } from 'react';
import {
  X,
  Save,
  Truck,
  Plus,
  Trash2,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  Split
} from 'lucide-react';
import {
  buildTrackingPackagesFromStrings,
  isPackageDelayed,
  computeDaysOverdue
} from '../utils/fulfillmentCalc';
import { getCarrierTrackingUrl } from '../services/carrierTrackingApi';
import SearchableSelect from './SearchableSelect';

const TRACKING_STATUSES = [
  'Label Created',
  'On the Way',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Exception / Hold'
];

export default function TrackingDrawerModal({
  isOpen,
  onClose,
  onSave,
  initialOrder,
  dropdowns = {},
  onSyncSinglePackage,
  canEdit = true
}) {
  const carrierOptions = dropdowns?.carrier?.options || [
    'UPS Ground',
    'UPS Freight',
    'FedEx Ground',
    'FedEx Freight',
    'AAA Cooper',
    'R+L Carriers'
  ];

  const [packages, setPackages] = useState([]);
  const [poComments, setPoComments] = useState('');
  const [zipCode, setZipCode] = useState('');
  const [bulkInput, setBulkInput] = useState('');
  const [bulkCarrier, setBulkCarrier] = useState('');
  const [syncingId, setSyncingId] = useState('');

  useEffect(() => {
    if (!isOpen || !initialOrder) return;
    setZipCode(initialOrder.zipCode || '');
    setPoComments(initialOrder.forwardTrackingComments || '');

    if (Array.isArray(initialOrder.trackingPackages) && initialOrder.trackingPackages.length > 0) {
      setPackages(initialOrder.trackingPackages.map(p => ({ ...p })));
    } else if (initialOrder.forwardTrackingId) {
      setPackages(buildTrackingPackagesFromStrings(initialOrder.forwardTrackingId, initialOrder.carrier, []));
    } else {
      setPackages([
        {
          id: `trk-${Date.now()}-1`,
          trackingId: '',
          carrier: '',
          expectedDod: '',
          status: '',
          deliveryDate: '',
          comments: ''
        }
      ]);
    }
    setBulkInput('');
    setBulkCarrier('');
  }, [isOpen, initialOrder]);

  if (!isOpen || !initialOrder) return null;

  const todayIso = new Date().toISOString().slice(0, 10);

  const handlePkgChange = (idx, key, val) => {
    setPackages(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [key]: val };
      return next;
    });
  };

  const handleAddRow = () => {
    setPackages(prev => [
      ...prev,
      {
        id: `trk-${Date.now()}-${prev.length + 1}`,
        trackingId: '',
        carrier: '',
        expectedDod: '',
        status: '',
        deliveryDate: '',
        comments: ''
      }
    ]);
  };

  const handleRemoveRow = (idx) => {
    setPackages(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSplitCommaInput = () => {
    if (!bulkInput.trim()) return;
    const cleanedExisting = packages.filter(p => String(p.trackingId || '').trim() !== '');
    const added = buildTrackingPackagesFromStrings(bulkInput, bulkCarrier, cleanedExisting);
    // Merge unique IDs with existing
    const existingIds = new Set(cleanedExisting.map(p => p.trackingId.toLowerCase()));
    const onlyNew = added.filter(a => !existingIds.has(a.trackingId.toLowerCase()));
    setPackages([...cleanedExisting, ...onlyNew]);
    setBulkInput('');
  };

  const handleSyncRow = async (idx) => {
    const pkg = packages[idx];
    if (!pkg?.trackingId || !onSyncSinglePackage) return;
    setSyncingId(pkg.trackingId);
    try {
      const updatedRes = await onSyncSinglePackage([pkg]);
      if (updatedRes && updatedRes[0]) {
        const res = updatedRes[0];
        if (res.error) {
          alert(`Carrier API error for ${pkg.trackingId}: ${res.error}`);
          return;
        }
        setPackages(prev => {
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            expectedDod: res.expectedDod || next[idx].expectedDod,
            status: res.status || next[idx].status,
            deliveryDate: res.deliveryDate !== undefined ? res.deliveryDate : next[idx].deliveryDate,
            lastLocation: res.lastLocation || next[idx].lastLocation,
            lastApiSyncAt: res.lastApiSyncAt
          };
          return next;
        });
      }
    } catch (err) {
      alert(`API sync failed: ${err.message}`);
    } finally {
      setSyncingId('');
    }
  };

  const handleSyncAllRows = async () => {
    const valid = packages.filter(p => String(p.trackingId || '').trim());
    if (valid.length === 0 || !onSyncSinglePackage) return;
    setSyncingId('ALL');
    try {
      const results = await onSyncSinglePackage(valid);
      const errors = (results || []).filter(r => r.error).map(r => `${r.trackingId}: ${r.error}`);
      const resMap = new Map((results || []).filter(r => !r.error).map(r => [String(r.trackingId).toLowerCase(), r]));
      setPackages(prev =>
        prev.map(pkg => {
          const m = resMap.get(String(pkg.trackingId || '').trim().toLowerCase());
          if (!m) return pkg;
          return {
            ...pkg,
            expectedDod: m.expectedDod || pkg.expectedDod,
            status: m.status || pkg.status,
            deliveryDate: m.deliveryDate !== undefined ? m.deliveryDate : pkg.deliveryDate,
            lastLocation: m.lastLocation || pkg.lastLocation,
            lastApiSyncAt: m.lastApiSyncAt
          };
        })
      );
      if (errors.length > 0) {
        alert(`Some tracking calls returned errors:\n${errors.join('\n')}`);
      }
    } catch (err) {
      alert(`API sync failed: ${err.message}`);
    } finally {
      setSyncingId('');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canEdit) return;
    const cleanPackages = packages.filter(p => String(p.trackingId || '').trim() !== '');
    onSave(initialOrder.id, {
      zipCode: zipCode.trim(),
      forwardTrackingComments: poComments.trim(),
      trackingPackages: cleanPackages
    });
  };

  const anyDelayed = packages.some(p => isPackageDelayed(p, todayIso));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-5xl flex-col bg-white shadow-2xl border-l border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Delivery Tracking: PO #{initialOrder.poNumber}
                </h2>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  {initialOrder.portalName}
                </span>
                {initialOrder.soNumber && (
                  <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-mono font-semibold text-indigo-700">
                    SO: {initialOrder.soNumber}
                  </span>
                )}
                {anyDelayed && (
                  <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                    <AlertTriangle className="h-3 w-3" /> Delayed (DOD &lt; Today)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Track multiple Tracking IDs independently, split comma-separated IDs, or fetch live API updates
              </p>
            </div>
          </div>

          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Quick ZIP + Comma-Separated Splitter */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Destination ZIP Code</label>
              <input
                type="text"
                disabled={!canEdit}
                value={zipCode}
                onChange={(e) => setZipCode(e.target.value)}
                placeholder="e.g. 30301"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            {canEdit && (
              <div className="lg:col-span-2 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Quick Split Comma-Separated Tracking IDs
                </label>
                <div className="flex flex-wrap sm:flex-nowrap gap-2">
                  <input
                    type="text"
                    value={bulkInput}
                    onChange={(e) => setBulkInput(e.target.value)}
                    placeholder="Paste comma-separated IDs e.g. 1Z999AA101, 1Z999AA102"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono focus:border-indigo-500 focus:outline-none"
                  />
                  <div className="w-48 shrink-0">
                    <SearchableSelect
                      allowCustom
                      multiple={false}
                      allowAll={false}
                      allLabel="-- Select Carrier --"
                      options={carrierOptions}
                      value={bulkCarrier}
                      onChange={setBulkCarrier}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSplitCommaInput}
                    className="flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 shrink-0"
                  >
                    <Split className="h-3.5 w-3.5" />
                    <span>Split & Add</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Per-Tracking-ID Table */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Tracking IDs ({packages.length})
              </h3>
              <div className="flex items-center gap-2">
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={handleSyncAllRows}
                      disabled={syncingId !== ''}
                      className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingId === 'ALL' ? 'animate-spin' : ''}`} />
                      <span>Fetch All via API</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddRow}
                      className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Tracking Row</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left text-xs whitespace-nowrap">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3 min-w-[180px]">Forward Tracking Id</th>
                    <th className="py-2.5 px-3 min-w-[140px]">Carrier</th>
                    <th className="py-2.5 px-3">Expected DOD</th>
                    <th className="py-2.5 px-3 min-w-[145px]">Delivered? or In Transit?</th>
                    <th className="py-2.5 px-3">Delivery Date</th>
                    <th className="py-2.5 px-3 min-w-[180px]">Tracking Comments</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {packages.map((pkg, idx) => {
                    const delayed = isPackageDelayed(pkg, todayIso);
                    const overdueDays = computeDaysOverdue(pkg.expectedDod, pkg.status, todayIso);
                    const trackUrl = getCarrierTrackingUrl(pkg.carrier, pkg.trackingId);

                    return (
                      <tr key={pkg.id || idx} className={delayed ? 'bg-rose-50/50' : 'bg-white'}>
                        <td className="py-2.5 px-3 font-medium text-slate-400">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              disabled={!canEdit}
                              value={pkg.trackingId || ''}
                              onChange={(e) => handlePkgChange(idx, 'trackingId', e.target.value)}
                              placeholder="Tracking ID"
                              className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
                            />
                            {pkg.trackingId && (
                              <a
                                href={trackUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                                title="Open on Carrier Website"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                          {pkg.lastLocation && (
                            <div className="mt-0.5 text-[10px] text-slate-500 truncate max-w-[210px]">
                              {pkg.lastLocation}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 min-w-[165px]">
                          <SearchableSelect
                            compact
                            allowCustom
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Select Carrier --"
                            options={Array.from(new Set([...carrierOptions, ...(pkg.carrier ? [pkg.carrier] : [])]))}
                            value={pkg.carrier || ''}
                            onChange={(val) => handlePkgChange(idx, 'carrier', val)}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="date"
                            disabled={!canEdit}
                            value={pkg.expectedDod || ''}
                            onChange={(e) => handlePkgChange(idx, 'expectedDod', e.target.value)}
                            className={`rounded-md border px-2 py-1.5 text-xs focus:outline-none disabled:bg-slate-100 ${
                              delayed ? 'border-rose-300 bg-rose-50 text-rose-800 font-semibold' : 'border-slate-200'
                            }`}
                          />
                          {delayed && (
                            <div className="mt-0.5 text-[10px] font-bold text-rose-600">
                              Delayed ({overdueDays}d overdue)
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 min-w-[175px]">
                          <SearchableSelect
                            compact
                            allowCustom
                            disabled={!canEdit}
                            multiple={false}
                            allowAll={false}
                            allLabel="-- Select Status --"
                            options={Array.from(new Set([...TRACKING_STATUSES, ...(pkg.status ? [pkg.status] : [])]))}
                            value={pkg.status || ''}
                            onChange={(val) => handlePkgChange(idx, 'status', val)}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="date"
                            disabled={!canEdit}
                            value={pkg.deliveryDate || ''}
                            onChange={(e) => handlePkgChange(idx, 'deliveryDate', e.target.value)}
                            className="rounded-md border border-slate-200 px-2 py-1.5 text-xs focus:outline-none disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={pkg.comments || ''}
                            onChange={(e) => handlePkgChange(idx, 'comments', e.target.value)}
                            placeholder="Package note..."
                            className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  disabled={!pkg.trackingId || syncingId !== ''}
                                  onClick={() => handleSyncRow(idx)}
                                  className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50 disabled:opacity-40"
                                  title="Fetch Status via API"
                                >
                                  <RefreshCw className={`h-3.5 w-3.5 ${syncingId === pkg.trackingId ? 'animate-spin' : ''}`} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRow(idx)}
                                  className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  title="Remove Tracking ID"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* PO-Level Forward Tracking Comments */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Forward Tracking Comments (Order Level Summary)
            </label>
            <textarea
              rows={2}
              disabled={!canEdit}
              value={poComments}
              onChange={(e) => setPoComments(e.target.value)}
              placeholder="Add overall shipment notes, carrier delay ticket numbers, customer notifications..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
            />
          </div>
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
              <span>Save Tracking Details</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
