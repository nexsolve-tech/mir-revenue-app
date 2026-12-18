import React, { useState, useEffect, useMemo } from 'react';
import {
  Upload,
  Download,
  Edit3,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Settings2,
  TrendingUp,
  TrendingDown,
  Minus,
  Layers,
  KeyRound
} from 'lucide-react';
import SearchableSelect from '../components/SearchableSelect';
import TableScrollContainer from '../components/TableScrollContainer';
import { getEffectivePermissions } from '../utils/permissions';
import { dedupeCaseInsensitive, matchesFilter, eqIgnoreCase } from '../utils/filterMatch';
import {
  getCarrierTrackingUrl,
  getLocalCarrierConfigStatus,
  saveLocalCarrierCredentials
} from '../services/carrierTrackingApi';

const MONTHS_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseMmmYyIndex(mmmYy) {
  if (!mmmYy || typeof mmmYy !== 'string') return null;
  const parts = mmmYy.trim().split('-');
  if (parts.length !== 2) return null;
  const mIdx = MONTHS_ABBR.findIndex(m => m.toLowerCase() === parts[0].toLowerCase());
  const yr = Number(parts[1]);
  if (mIdx === -1 || Number.isNaN(yr)) return null;
  const fullYear = yr < 100 ? 2000 + yr : yr;
  return fullYear * 12 + mIdx;
}

function indexToMmmYy(idx) {
  const fullYear = Math.floor(idx / 12);
  const mIdx = idx % 12;
  return `${MONTHS_ABBR[mIdx]}-${String(fullYear).slice(-2)}`;
}

function buildMoMDelta(currentVal, prevVal, prevMonthLabel, currMonthLabel, invertGood = false) {
  if (!prevMonthLabel || !currMonthLabel) return { text: 'Current view total', tone: 'neutral', dir: 'flat' };
  if (prevVal === 0) return { text: `${currMonthLabel}: ${currentVal} • No ${prevMonthLabel} data`, tone: 'neutral', dir: 'flat' };
  const pct = Math.round(((currentVal - prevVal) / prevVal) * 100);
  if (pct === 0) return { text: `${currMonthLabel}: ${currentVal} = ${prevMonthLabel}`, tone: 'neutral', dir: 'flat' };
  const isHigher = pct > 0;
  const text = `${currMonthLabel}: ${currentVal} vs ${prevMonthLabel}: ${prevVal} (${isHigher ? '+' : '-'}${Math.abs(pct)}%)`;
  const isPositive = invertGood ? !isHigher : isHigher;
  return { text, tone: isPositive ? 'positive' : 'negative', dir: isHigher ? 'up' : 'down' };
}

export default function TrackingView({
  orders,
  dropdowns = {},
  trackingApiConfig = {},
  onSaveTrackingApiConfig,
  currentUser,
  roles,
  onEditTracking,
  onOpenTrackingUpload,
  onSyncActiveShipments,
  onExportTracking,
  isSyncingApi = false
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'delivery_tracking');
  const isAdmin = currentUser?.role === 'admin';

  const [portalFilter, setPortalFilter] = useState([]);
  const [carrierFilter, setCarrierFilter] = useState([]);
  const [statusFilter, setStatusFilter] = useState([]);
  const [monthFilter, setMonthFilter] = useState([]);
  const [zipFilter, setZipFilter] = useState([]);
  const [viewMode, setViewMode] = useState('grouped'); // 'grouped' | 'flat'
  const [expandedPOs, setExpandedPOs] = useState({});
  const [showApiConfig, setShowApiConfig] = useState(false);

  const [credStatus, setCredStatus] = useState({ hasUpsKeys: false, hasFedexKeys: false, upsEnv: 'prod', fedexEnv: 'prod' });
  const [upsClientId, setUpsClientId] = useState('');
  const [upsClientSecret, setUpsClientSecret] = useState('');
  const [upsEnv, setUpsEnv] = useState('prod');
  const [fedexClientId, setFedexClientId] = useState('');
  const [fedexClientSecret, setFedexClientSecret] = useState('');
  const [fedexEnv, setFedexEnv] = useState('prod');
  const [savingCreds, setSavingCreds] = useState(false);
  const [credMessage, setCredMessage] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    getLocalCarrierConfigStatus()
      .then(st => {
        if (st && st.ok) {
          setCredStatus(st);
          setUpsEnv(st.upsEnv || 'prod');
          setFedexEnv(st.fedexEnv || 'prod');
        }
      })
      .catch(() => {});
  }, [isAdmin, showApiConfig]);

  const handleSaveCarrierKeys = async (e) => {
    e.preventDefault();
    setSavingCreds(true);
    setCredMessage('');
    try {
      const payload = { upsEnv, fedexEnv };
      if (upsClientId.trim()) payload.upsClientId = upsClientId.trim();
      if (upsClientSecret.trim()) payload.upsClientSecret = upsClientSecret.trim();
      if (fedexClientId.trim()) payload.fedexClientId = fedexClientId.trim();
      if (fedexClientSecret.trim()) payload.fedexClientSecret = fedexClientSecret.trim();

      const res = await saveLocalCarrierCredentials(payload);
      setCredStatus(res);
      setUpsClientId('');
      setUpsClientSecret('');
      setFedexClientId('');
      setFedexClientSecret('');
      setCredMessage('Carrier API keys saved securely on server.');
    } catch (err) {
      setCredMessage(`Error: ${err.message}`);
    } finally {
      setSavingCreds(false);
    }
  };

  const portalOptions = useMemo(() => {
    const base = dropdowns?.portalName?.options || [];
    const fromOrders = orders.map(o => o.portalName);
    return dedupeCaseInsensitive([...base, ...fromOrders]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, orders]);

  const carrierOptions = useMemo(() => {
    const base = dropdowns?.carrier?.options || [];
    const fromPkgs = [];
    orders.forEach(o => {
      (o.trackingPackages || []).forEach(p => p.carrier && fromPkgs.push(p.carrier));
    });
    return dedupeCaseInsensitive([...base, ...fromPkgs]).sort((a, b) => a.localeCompare(b));
  }, [dropdowns, orders]);

  const monthOptions = useMemo(() => {
    const raw = dedupeCaseInsensitive(orders.map(o => o.orderMonth));
    return raw.sort((a, b) => {
      const ia = parseMmmYyIndex(a);
      const ib = parseMmmYyIndex(b);
      if (ia === null || ib === null) return a.localeCompare(b);
      return ib - ia;
    });
  }, [orders]);

  const zipOptions = useMemo(() => {
    return dedupeCaseInsensitive(orders.map(o => o.zipCode)).sort((a, b) => a.localeCompare(b));
  }, [orders]);

  const statusOptions = useMemo(() => {
    const fromOrders = orders.map(o => o.deliveredOrInTransit);
    return dedupeCaseInsensitive([
      'Delayed (DOD < Today)',
      'Pending Tracking',
      'In Transit',
      'Out for Delivery',
      'Delivered',
      'Exception / Hold',
      ...fromOrders
    ]);
  }, [orders]);

  const applyNonMonthFilters = (list) => {
    return list.filter(o => {
      if (!matchesFilter(portalFilter, o.portalName)) return false;
      if (!matchesFilter(zipFilter, o.zipCode)) return false;
      if (carrierFilter.length > 0) {
        const pkgCarriers = (o.trackingPackages || []).map(p => p.carrier).filter(Boolean);
        if (!pkgCarriers.some(c => matchesFilter(carrierFilter, c))) return false;
      }
      if (statusFilter.length > 0) {
        const matchStatus = statusFilter.some(st => {
          if (st === 'Delayed (DOD < Today)') return Boolean(o.isTrackingDelayed);
          return eqIgnoreCase(o.deliveredOrInTransit, st);
        });
        if (!matchStatus) return false;
      }
      return true;
    });
  };

  const filteredOrders = useMemo(() => {
    return applyNonMonthFilters(orders).filter(o => {
      if (monthFilter.length > 0 && !monthFilter.includes(o.orderMonth)) return false;
      return true;
    });
  }, [orders, portalFilter, carrierFilter, statusFilter, monthFilter, zipFilter]);

  // Dynamic KPI Stats + MoM (Pending + In Transit/Active + Delivered === Total Filtered POs)
  const stats = useMemo(() => {
    const isDeliveredPkg = (s) => {
      const low = String(s || '').trim().toLowerCase();
      return low === 'delivered' || (low.startsWith('delivered') && !low.includes('partial'));
    };

    const calcMetrics = (list) => {
      let pendingTracking = 0;
      let inTransit = 0;
      let delivered = 0;
      let delayed = 0;
      let totalTrackingIds = 0;
      let activeTrackingIds = 0;

      list.forEach(o => {
        const pkgs = Array.isArray(o.trackingPackages) ? o.trackingPackages : [];
        const pkgCount = Number(o.trackingCount) || pkgs.length || 0;
        totalTrackingIds += pkgCount;
        if (o.isTrackingDelayed) delayed++;

        if (pkgCount === 0) {
          pendingTracking++;
        } else if (isDeliveredPkg(o.deliveredOrInTransit)) {
          delivered++;
        } else {
          inTransit++;
        }

        if (pkgs.length > 0) {
          activeTrackingIds += pkgs.filter(p => p.trackingId && !isDeliveredPkg(p.status)).length;
        } else if (pkgCount > 0 && !isDeliveredPkg(o.deliveredOrInTransit)) {
          activeTrackingIds += pkgCount;
        }
      });

      return {
        totalPOs: list.length,
        pendingTracking,
        inTransit,
        delayed,
        delivered,
        totalTrackingIds,
        activeTrackingIds
      };
    };

    const current = calcMetrics(filteredOrders);
    const nonMonth = applyNonMonthFilters(orders);

    const candidateMonths = (monthFilter.length > 0 ? monthFilter : filteredOrders.map(o => o.orderMonth))
      .map(m => ({ label: m, idx: parseMmmYyIndex(m) }))
      .filter(x => x.idx !== null)
      .sort((a, b) => b.idx - a.idx);

    const latest = candidateMonths[0];
    if (!latest) {
      return {
        ...current,
        deltas: {
          totalPOs: buildMoMDelta(0, 0, null, null),
          pendingTracking: buildMoMDelta(0, 0, null, null, true),
          inTransit: buildMoMDelta(0, 0, null, null),
          delayed: buildMoMDelta(0, 0, null, null, true),
          delivered: buildMoMDelta(0, 0, null, null)
        }
      };
    }

    const prevLabel = indexToMmmYy(latest.idx - 1);
    const currM = calcMetrics(nonMonth.filter(o => o.orderMonth === latest.label));
    const prevM = calcMetrics(nonMonth.filter(o => o.orderMonth === prevLabel));

    return {
      ...current,
      deltas: {
        totalPOs: buildMoMDelta(currM.totalPOs, prevM.totalPOs, prevLabel, latest.label),
        pendingTracking: buildMoMDelta(currM.pendingTracking, prevM.pendingTracking, prevLabel, latest.label, true),
        inTransit: buildMoMDelta(currM.inTransit, prevM.inTransit, prevLabel, latest.label),
        delayed: buildMoMDelta(currM.delayed, prevM.delayed, prevLabel, latest.label, true),
        delivered: buildMoMDelta(currM.delivered, prevM.delivered, prevLabel, latest.label)
      }
    };
  }, [filteredOrders, orders, portalFilter, carrierFilter, statusFilter, monthFilter, zipFilter]);

  // Flat row expansion for "All Tracking IDs" mode
  const flatPackageRows = useMemo(() => {
    if (viewMode !== 'flat') return [];
    const list = [];
    filteredOrders.forEach(order => {
      const pkgs = Array.isArray(order.trackingPackages) && order.trackingPackages.length > 0
        ? order.trackingPackages
        : [{ id: `${order.id}-empty`, trackingId: '', carrier: '', expectedDod: '', status: 'Pending Tracking', deliveryDate: '', comments: '' }];

      pkgs.forEach((pkg, idx) => {
        if (carrierFilter.length > 0 && pkg.carrier && !carrierFilter.includes(pkg.carrier)) return;
        list.push({
          rowId: `${order.id}-${pkg.id || idx}`,
          srNo: pkgs.length > 1 ? `${order.srNo}.${idx + 1}` : order.srNo,
          order,
          pkg
        });
      });
    });
    return list;
  }, [filteredOrders, viewMode, carrierFilter]);

  const statusBadge = (status, isDelayed) => {
    const low = String(status || '').trim().toLowerCase();
    if (isDelayed) return 'bg-rose-50 text-rose-700 border-rose-200';
    if (low === 'delivered' || (low.startsWith('delivered') && !low.includes('partial'))) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (low.startsWith('partial')) return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    if (low.includes('exception') || low.includes('delay') || low.includes('hold')) {
      return 'bg-rose-50 text-rose-700 border-rose-200';
    }
    if (low.includes('on the way') || low.includes('transit') || low.includes('out for delivery')) {
      return 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return 'bg-slate-100 text-slate-600 border-slate-200';
  };

  const renderDeltaBadge = (delta) => {
    if (!delta) return null;
    const toneCls =
      delta.tone === 'positive'
        ? 'text-emerald-700 bg-emerald-50'
        : delta.tone === 'negative'
        ? 'text-rose-700 bg-rose-50'
        : 'text-slate-500 bg-slate-100';
    const Icon = delta.dir === 'up' ? TrendingUp : delta.dir === 'down' ? TrendingDown : Minus;
    return (
      <div className={`mt-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${toneCls}`}>
        <Icon className="h-3 w-3 shrink-0" />
        <span className="truncate">{delta.text}</span>
      </div>
    );
  };

  const isDelayQuickActive = statusFilter.includes('Delayed (DOD < Today)');
  const isPendingQuickActive = statusFilter.includes('Pending Tracking');

  return (
    <div className="space-y-5">
      {/* Dynamic Responsive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Filtered POs</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.totalPOs}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">{stats.totalTrackingIds} Total Tracking IDs</div>
          {renderDeltaBadge(stats.deltas.totalPOs)}
        </div>
        <button
          type="button"
          onClick={() =>
            setStatusFilter(prev =>
              prev.includes('Pending Tracking') ? [] : ['Pending Tracking']
            )
          }
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            isPendingQuickActive ? 'border-slate-400 bg-slate-100' : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500">Pending Tracking</div>
          <div className="mt-1 text-2xl font-bold text-slate-700">{stats.pendingTracking}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">No tracking # uploaded</div>
          {renderDeltaBadge(stats.deltas.pendingTracking)}
        </button>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">In Transit / Active POs</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{stats.inTransit}</div>
          <div className="text-[10px] text-indigo-600 font-medium mt-0.5">{stats.activeTrackingIds} Active Tracking IDs</div>
          {renderDeltaBadge(stats.deltas.inTransit)}
        </div>
        <button
          type="button"
          onClick={() =>
            setStatusFilter(prev =>
              prev.includes('Delayed (DOD < Today)') ? [] : ['Delayed (DOD < Today)']
            )
          }
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            isDelayQuickActive ? 'border-rose-400 bg-rose-50' : 'border-slate-200 bg-white hover:border-rose-200'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <AlertTriangle className="h-3 w-3 text-rose-600" />
            <span>Delayed (DOD &lt; Today)</span>
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-600">{stats.delayed}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Expected DOD passed</div>
          {renderDeltaBadge(stats.deltas.delayed)}
        </button>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-500">Delivered POs</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{stats.delivered}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">All packages delivered</div>
          {renderDeltaBadge(stats.deltas.delivered)}
        </div>
      </div>

      {/* Controls & Multi-Select Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`rounded-md px-3 py-1 font-medium transition-colors ${
                viewMode === 'grouped' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Group by PO
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flat')}
              className={`rounded-md px-3 py-1 font-medium transition-colors ${
                viewMode === 'flat' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              All Tracking IDs
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(perms.create || perms.update) && (
              <>
                <button
                  type="button"
                  onClick={onOpenTrackingUpload}
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Tracking File</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncingApi}
                  onClick={() => onSyncActiveShipments(filteredOrders)}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncingApi ? 'animate-spin' : ''}`} />
                  <span>{isSyncingApi ? 'Syncing API...' : 'Sync Active via API'}</span>
                </button>
              </>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowApiConfig(!showApiConfig)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  showApiConfig ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>Carrier API Settings</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onExportTracking(filteredOrders)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Export</span>
            </button>
          </div>
        </div>

        {/* Admin-Only Carrier API Config Panel */}
        {isAdmin && showApiConfig && (
          <form onSubmit={handleSaveCarrierKeys} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                <span>Live UPS & FedEx Track API Credentials (Admin Only)</span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className={`rounded px-2 py-0.5 font-semibold ${credStatus.hasUpsKeys ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                  UPS: {credStatus.hasUpsKeys ? `Connected (${credStatus.upsClientIdPreview || 'Saved'})` : 'Keys Needed'}
                </span>
                <span className={`rounded px-2 py-0.5 font-semibold ${credStatus.hasFedexKeys ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                  FedEx: {credStatus.hasFedexKeys ? `Connected (${credStatus.fedexClientIdPreview || 'Saved'})` : 'Keys Needed'}
                </span>
              </div>
            </div>

            {credMessage && (
              <div className={`rounded-lg border px-3 py-2 text-xs ${credMessage.startsWith('Error') ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
                {credMessage}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* UPS Credentials */}
              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">UPS Track API v1 (OAuth)</span>
                  <div className="w-48">
                    <SearchableSelect
                      compact
                      multiple={false}
                      allowAll={false}
                      options={[
                        { value: 'prod', label: 'Production (onlinetools.ups.com)' },
                        { value: 'cie', label: 'Test CIE (wwwcie.ups.com)' }
                      ]}
                      value={upsEnv}
                      onChange={setUpsEnv}
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={upsClientId}
                  onChange={(e) => setUpsClientId(e.target.value)}
                  placeholder={credStatus.hasUpsKeys ? 'UPS Client ID (Saved — leave blank to keep)' : 'UPS Client ID'}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <input
                  type="password"
                  value={upsClientSecret}
                  onChange={(e) => setUpsClientSecret(e.target.value)}
                  placeholder={credStatus.hasUpsKeys ? 'UPS Client Secret (Saved — leave blank to keep)' : 'UPS Client Secret'}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              {/* FedEx Credentials */}
              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">FedEx Track API v1 (OAuth)</span>
                  <div className="w-52">
                    <SearchableSelect
                      compact
                      multiple={false}
                      allowAll={false}
                      options={[
                        { value: 'prod', label: 'Production (apis.fedex.com)' },
                        { value: 'sandbox', label: 'FedEx Sandbox (apis-sandbox.fedex.com)' }
                      ]}
                      value={fedexEnv}
                      onChange={setFedexEnv}
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={fedexClientId}
                  onChange={(e) => setFedexClientId(e.target.value)}
                  placeholder={credStatus.hasFedexKeys ? 'FedEx API Key / Client ID (Saved)' : 'FedEx API Key (Client ID)'}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <input
                  type="password"
                  value={fedexClientSecret}
                  onChange={(e) => setFedexClientSecret(e.target.value)}
                  placeholder={credStatus.hasFedexKeys ? 'FedEx Secret Key (Saved)' : 'FedEx Secret Key'}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">API Execution Route</label>
                <SearchableSelect
                  compact
                  multiple={false}
                  allowAll={false}
                  options={[
                    { value: 'local_api', label: 'Direct Server Middleware (/api/track)' },
                    { value: 'apps_script_proxy', label: 'Google Apps Script Proxy (Web App)' }
                  ]}
                  value={trackingApiConfig?.mode || 'local_api'}
                  onChange={(val) => onSaveTrackingApiConfig({ ...trackingApiConfig, mode: val })}
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Apps Script Proxy URL (Optional)
                </label>
                <input
                  type="url"
                  value={trackingApiConfig?.proxyUrl || ''}
                  onChange={(e) => onSaveTrackingApiConfig({ ...trackingApiConfig, proxyUrl: e.target.value })}
                  placeholder="Uses Google Sheet Web App URL if blank"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingCreds}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {savingCreds ? 'Saving...' : 'Save UPS & FedEx Keys'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* 5 Multi-Select Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          <SearchableSelect
            label="Portal Name"
            multiple
            options={portalOptions}
            value={portalFilter}
            onChange={setPortalFilter}
            allLabel="All Portals"
          />
          <SearchableSelect
            label="Carrier"
            multiple
            options={carrierOptions}
            value={carrierFilter}
            onChange={setCarrierFilter}
            allLabel="All Carriers"
          />
          <SearchableSelect
            label="Delivery Status"
            multiple
            options={statusOptions}
            value={statusFilter}
            onChange={setStatusFilter}
            allLabel="All Statuses"
          />
          <SearchableSelect
            label="Order Month"
            multiple
            options={monthOptions}
            value={monthFilter}
            onChange={setMonthFilter}
            allLabel="All Months"
          />
          <SearchableSelect
            label="ZIP Code"
            multiple
            options={zipOptions}
            value={zipFilter}
            onChange={setZipFilter}
            allLabel="All ZIP Codes"
          />
        </div>
      </div>

      {/* Delivery Tracking Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <TableScrollContainer>
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="sticky left-0 z-30 w-[56px] min-w-[56px] max-w-[56px] bg-slate-50 py-3 px-3">Sr.</th>
                <th className="sticky left-[56px] z-30 w-[155px] min-w-[155px] max-w-[155px] bg-slate-50 py-3 px-3">PO Number</th>
                <th className="sticky left-[211px] z-30 w-[135px] min-w-[135px] max-w-[135px] bg-slate-50 border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] py-3 px-3">SO #</th>
                <th className="py-3 px-3">Portal Name</th>
                <th className="py-3 px-3">ZIP Code</th>
                <th className="py-3 px-3">Forward Tracking Id</th>
                <th className="py-3 px-3">Carrier</th>
                <th className="py-3 px-3">Expected DOD</th>
                <th className="py-3 px-3">Delivered? or In Transit?</th>
                <th className="py-3 px-3">Delivery date</th>
                <th className="py-3 px-3">Forward Tracking Comments</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {viewMode === 'grouped' ? (
                filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-slate-400">
                      No shipments match your tracking filters.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map(order => {
                    const pkgs = order.trackingPackages || [];
                    const hasMulti = pkgs.length > 1;
                    const isExpanded = Boolean(expandedPOs[order.id]);

                    const stickyTrkBg = order.isTrackingDelayed
                      ? 'bg-rose-50 group-hover:bg-rose-100'
                      : 'bg-white group-hover:bg-slate-50';

                    return (
                      <React.Fragment key={order.id}>
                        <tr className={`group transition-colors ${order.isTrackingDelayed ? 'bg-rose-50 hover:bg-rose-100' : 'bg-white hover:bg-slate-50'}`}>
                          <td className={`sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] py-2.5 px-3 text-slate-500 ${stickyTrkBg}`}>
                            <div className="flex items-center gap-1">
                              {hasMulti && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedPOs(p => ({ ...p, [order.id]: !p[order.id] }))}
                                  className="rounded p-0.5 hover:bg-slate-200"
                                >
                                  {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                </button>
                              )}
                              <span>{order.srNo}</span>
                            </div>
                          </td>
                          <td className={`sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate py-2.5 px-3 font-mono font-semibold text-indigo-700 ${stickyTrkBg}`} title={order.poNumber}>{order.poNumber}</td>
                          <td className={`sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-700 ${stickyTrkBg}`} title={order.soNumber || ''}>{order.soNumber || '—'}</td>
                          <td className="py-2.5 px-3 text-slate-700">{order.portalName}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">{order.zipCode || '—'}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-900">
                            {hasMulti ? (
                              <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                <Layers className="h-3 w-3" />
                                {pkgs.length} Tracking IDs
                              </span>
                            ) : pkgs[0]?.trackingId ? (
                              <a
                                href={getCarrierTrackingUrl(pkgs[0].carrier, pkgs[0].trackingId)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-indigo-700 hover:underline"
                              >
                                <span>{pkgs[0].trackingId}</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{order.carrier || '—'}</td>
                          <td className="py-2.5 px-3">
                            <div className={order.isTrackingDelayed ? 'font-bold text-rose-700' : 'text-slate-700'}>
                              {order.expectedDod || '—'}
                            </div>
                            {order.isTrackingDelayed && (
                              <div className="text-[10px] font-bold text-rose-600 flex items-center gap-0.5">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                {order.maxDaysOverdue}d overdue
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadge(order.deliveredOrInTransit, order.isTrackingDelayed)}`}>
                              {order.isTrackingDelayed && <AlertTriangle className="h-3 w-3" />}
                              {order.deliveredOrInTransit === 'Delivered' && <CheckCircle2 className="h-3 w-3" />}
                              <span>{order.deliveredOrInTransit}</span>
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{order.deliveryDate || '—'}</td>
                          <td className="py-2.5 px-3 max-w-[220px] truncate text-slate-600" title={order.forwardTrackingComments || ''}>
                            {order.forwardTrackingComments || pkgs[0]?.comments || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => onEditTracking(order)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                              title={perms.update ? 'Manage Tracking IDs' : 'View Tracking'}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>

                        {/* Expanded Per-Tracking-ID Sub-Rows */}
                        {hasMulti && isExpanded && pkgs.map((pkg, idx) => {
                          const subBg = pkg.isDelayed ? 'bg-rose-50' : 'bg-slate-50';
                          return (
                          <tr key={pkg.id || idx} className={`text-[11px] ${subBg}`}>
                            <td className={`sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] py-2 px-3 pl-7 text-slate-400 ${subBg}`}>{order.srNo}.{idx + 1}</td>
                            <td className={`sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate py-2 px-3 font-mono text-slate-400 ${subBg}`}>{order.poNumber}</td>
                            <td className={`sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2 px-3 font-mono text-slate-400 ${subBg}`}>{order.soNumber || '—'}</td>
                            <td colSpan={2} className="py-2 px-3 text-slate-400">
                              Package #{idx + 1} {pkg.lastLocation ? `• ${pkg.lastLocation}` : ''}
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-indigo-700">
                              <a
                                href={getCarrierTrackingUrl(pkg.carrier, pkg.trackingId)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 hover:underline"
                              >
                                <span>{pkg.trackingId}</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            </td>
                            <td className="py-2 px-3 text-slate-700">{pkg.carrier || '—'}</td>
                            <td className={`py-2 px-3 ${pkg.isDelayed ? 'font-bold text-rose-700' : 'text-slate-600'}`}>
                              {pkg.expectedDod || '—'} {pkg.isDelayed ? `(${pkg.daysOverdue}d late)` : ''}
                            </td>
                            <td className="py-2 px-3">
                              <span className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium ${statusBadge(pkg.status, pkg.isDelayed)}`}>
                                {pkg.status}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-slate-700">{pkg.deliveryDate || '—'}</td>
                            <td colSpan={2} className="py-2 px-3 text-slate-600">{pkg.comments || '—'}</td>
                          </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })
                )
              ) : flatPackageRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-slate-400">
                    No tracking IDs match your filters.
                  </td>
                </tr>
              ) : (
                flatPackageRows.map(({ rowId, srNo, order, pkg }) => {
                  const flatTrkBg = pkg.isDelayed
                    ? 'bg-rose-50 group-hover:bg-rose-100'
                    : 'bg-white group-hover:bg-slate-50';
                  return (
                  <tr key={rowId} className={`group ${pkg.isDelayed ? 'bg-rose-50 hover:bg-rose-100' : 'bg-white hover:bg-slate-50'}`}>
                    <td className={`sticky left-0 z-10 w-[56px] min-w-[56px] max-w-[56px] py-2.5 px-3 text-slate-500 ${flatTrkBg}`}>{srNo}</td>
                    <td className={`sticky left-[56px] z-10 w-[155px] min-w-[155px] max-w-[155px] truncate py-2.5 px-3 font-mono font-semibold text-indigo-700 ${flatTrkBg}`} title={order.poNumber}>{order.poNumber}</td>
                    <td className={`sticky left-[211px] z-10 w-[135px] min-w-[135px] max-w-[135px] truncate border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.10)] py-2.5 px-3 font-mono text-slate-700 ${flatTrkBg}`} title={order.soNumber || ''}>{order.soNumber || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-700">{order.portalName}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">{order.zipCode || '—'}</td>
                    <td className="py-2.5 px-3 font-mono text-indigo-700">
                      {pkg.trackingId ? (
                        <a
                          href={getCarrierTrackingUrl(pkg.carrier, pkg.trackingId)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <span>{pkg.trackingId}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{pkg.carrier || '—'}</td>
                    <td className={`py-2.5 px-3 ${pkg.isDelayed ? 'font-bold text-rose-700' : 'text-slate-700'}`}>
                      {pkg.expectedDod || '—'}
                      {pkg.isDelayed && (
                        <div className="text-[10px] font-bold text-rose-600">{pkg.daysOverdue}d overdue</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadge(pkg.status, pkg.isDelayed)}`}>
                        {pkg.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{pkg.deliveryDate || '—'}</td>
                    <td className="py-2.5 px-3 max-w-[220px] truncate text-slate-600">{pkg.comments || order.forwardTrackingComments || '—'}</td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onEditTracking(order)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </TableScrollContainer>
      </div>
    </div>
  );
}
