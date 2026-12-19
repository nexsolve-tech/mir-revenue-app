import React, { useMemo } from 'react';
import {
  Boxes,
  ClipboardList,
  Percent,
  CheckCircle2,
  ArrowRight,
  FileSpreadsheet,
  PackageCheck,
  Truck,
  RotateCcw,
  Warehouse,
  AlertTriangle,
  Database
} from 'lucide-react';
import KpiCard from '../components/KpiCard';
import { APP_MODULES } from '../data/initialData';
import { evaluateOrderVariations } from '../utils/skuComparison';
import { isSheetSyncReady, resolveActiveRemoteMode } from '../services/storage';

export default function DashboardView({
  skus,
  orders,
  returnsList = [],
  sheetConfig,
  currentUser,
  onNavigate
}) {
  const isAdmin = currentUser?.role === 'admin';
  const sheetReady = isSheetSyncReady(sheetConfig);
  const isCloudSql = resolveActiveRemoteMode(sheetConfig) === 'supabase_sql' && Boolean(sheetConfig?.supabaseConnected);

  const summary = useMemo(() => {
    const discountedOrders = orders
      .map(o => ({ order: o, evalRes: evaluateOrderVariations(o, skus) }))
      .filter(item => Number(item.evalRes.discount?.discRatio) > 0);

    const sampleSkus = skus.filter(s => s.type === 'Sample').length;
    const actualSkus = skus.filter(s => s.type === 'Actual').length;
    const totalOrderedQty = orders.reduce((s, o) => s + (Number(o.orderQty) || 0), 0);
    const closedCount = orders.filter(o => Boolean(o.orderCloseDate)).length;
    const pendingCloseCount = Math.max(0, orders.length - closedCount);
    const missingSoCount = orders.filter(o => !String(o.soNumber || '').trim() || !String(o.assignedToWh || '').trim()).length;
    const pendingTrackingCount = orders.filter(o => !Number(o.trackingCount)).length;
    const delayedTrackingCount = orders.filter(o => Boolean(o.isTrackingDelayed)).length;
    const penaltyCount = orders.filter(o => (Number(o.penalty) || 0) > 0).length;
    const pendingWhQcCount = returnsList.filter(
      r => r.returned === 'Yes' && (r.physicalStatus === 'Awaiting Receipt' || r.physicalStatus === 'Received - Pending QC')
    ).length;
    const activePortals = new Set(orders.map(o => o.portalName).filter(Boolean)).size;

    return {
      totalSkus: skus.length,
      sampleSkus,
      actualSkus,
      totalOrders: orders.length,
      totalOrderedQty,
      discountedCount: discountedOrders.length,
      closedCount,
      pendingCloseCount,
      missingSoCount,
      pendingTrackingCount,
      delayedTrackingCount,
      penaltyCount,
      pendingWhQcCount,
      activePortals
    };
  }, [skus, orders, returnsList]);

  const dailyActions = [
    {
      title: 'Step 0: Maintain SKU Master',
      detail: `${summary.totalSkus} Portal Apollo SKU listing(s) active`,
      pending: summary.totalSkus === 0 ? 'Upload SKU Master CSV' : 'Ready',
      done: summary.totalSkus > 0,
      tab: 'sku_master',
      icon: Boxes
    },
    {
      title: 'Step 1: Book / Upload Daily POs',
      detail: `${summary.totalOrders} POs booked (${summary.totalOrderedQty} units)`,
      pending: summary.totalOrders === 0 ? 'Upload PO CSV/Excel' : 'View / Upload More',
      done: summary.totalOrders > 0,
      tab: 'order_booking',
      icon: ClipboardList
    },
    {
      title: 'Step 2: Update Fulfillment (SO# & Close Date)',
      detail: `${summary.closedCount} of ${summary.totalOrders} POs closed`,
      pending:
        summary.pendingCloseCount > 0
          ? `${summary.pendingCloseCount} Pending Close Date`
          : summary.missingSoCount > 0
          ? `${summary.missingSoCount} Missing SO# / WH`
          : 'All Closed',
      done: summary.totalOrders > 0 && summary.pendingCloseCount === 0 && summary.missingSoCount === 0,
      tab: 'order_fulfillment',
      icon: PackageCheck
    },
    {
      title: 'Step 3: Audit Late Penalties',
      detail: `${summary.penaltyCount} PO(s) have calculated late penalty`,
      pending: summary.penaltyCount > 0 ? `${summary.penaltyCount} to Reconcile` : 'No Late Penalties',
      done: summary.totalOrders > 0 && summary.penaltyCount === 0,
      tab: 'penalty_calc',
      icon: AlertTriangle
    },
    {
      title: 'Step 4: Upload & Sync Delivery Tracking',
      detail: `${summary.totalOrders - summary.pendingTrackingCount} of ${summary.totalOrders} POs tracked`,
      pending:
        summary.delayedTrackingCount > 0
          ? `${summary.delayedTrackingCount} Delayed`
          : summary.pendingTrackingCount > 0
          ? `${summary.pendingTrackingCount} Pending Tracking`
          : 'All Tracked',
      done: summary.totalOrders > 0 && summary.pendingTrackingCount === 0 && summary.delayedTrackingCount === 0,
      tab: 'delivery_tracking',
      icon: Truck
    },
    {
      title: 'Step 5 & 6: Log Returns & Complete WH QC',
      detail: `${returnsList.length} return / cancel entries`,
      pending: summary.pendingWhQcCount > 0 ? `${summary.pendingWhQcCount} Awaiting WH QC` : 'Up to Date',
      done: returnsList.length === 0 || summary.pendingWhQcCount === 0,
      tab: summary.pendingWhQcCount > 0 ? 'physical_returns' : 'order_returns',
      icon: summary.pendingWhQcCount > 0 ? Warehouse : RotateCcw
    }
  ];

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        <KpiCard
          label="SKU Master Listings"
          value={summary.totalSkus.toLocaleString('en-US')}
          subtitle={`${summary.actualSkus.toLocaleString('en-US')} Actual • ${summary.sampleSkus.toLocaleString('en-US')} Sample`}
          icon={Boxes}
          tone="indigo"
          onClick={() => onNavigate('sku_master')}
        />

        <KpiCard
          label="Booked POs (Step 1)"
          value={summary.totalOrders.toLocaleString('en-US')}
          subtitle={`${summary.totalOrderedQty.toLocaleString('en-US')} total units • ${summary.activePortals} portals`}
          icon={ClipboardList}
          tone="indigo"
          onClick={() => onNavigate('order_booking')}
        />

        <KpiCard
          label="Discounted POs (>0%)"
          value={summary.discountedCount.toLocaleString('en-US')}
          subtitle="PO Price below Master Unit Price"
          icon={Percent}
          tone="amber"
          onClick={() => onNavigate('order_booking')}
        />

        {isAdmin ? (
          <KpiCard
            label={isCloudSql ? 'Cloud SQL Database' : 'Google Sheet Sync'}
            value={sheetReady ? 'Connected' : 'Setup Pending'}
            valueClassName="!text-lg"
            subtitle={
              sheetConfig?.lastSyncedAt
                ? `Synced ${new Date(sheetConfig.lastSyncedAt).toLocaleDateString()}`
                : isCloudSql
                ? 'Supabase PostgreSQL active'
                : 'Cloud / Sheet setup'
            }
            icon={isCloudSql ? Database : FileSpreadsheet}
            tone={sheetReady ? 'emerald' : 'amber'}
            onClick={() => onNavigate('field_manager')}
          />
        ) : (
          <KpiCard
            label="Fulfillment Closed (Step 2)"
            value={summary.closedCount.toLocaleString('en-US')}
            subtitle={`${summary.pendingCloseCount.toLocaleString('en-US')} awaiting close date`}
            icon={PackageCheck}
            tone="emerald"
            onClick={() => onNavigate('order_fulfillment')}
          />
        )}
      </div>

      {/* Main Split: Daily Action Queue & Module Roadmap */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">Guided Daily Operations Flow (What To Do Next)</h3>
            <p className="text-[11px] text-slate-500">
              Follow steps 0 → 6 in order — click any step to open its module
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {dailyActions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left text-xs hover:bg-slate-50 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`flex h-8 w-8 items-center justify-center rounded-lg shrink-0 ${
                      item.done ? 'bg-emerald-50 text-emerald-600' : 'bg-indigo-50 text-indigo-600'
                    }`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{item.detail}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                      item.done
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}>
                      {item.pending}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">Step-by-Step Module Rollout</h3>
            <p className="text-[11px] text-slate-500">
              Modules unlock as exact columns &amp; calculation rules are finalized
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {APP_MODULES.filter(m => m.group !== 'Administration').map(m => (
              <button
                key={m.key}
                type="button"
                onClick={() => onNavigate(m.key)}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50 transition-colors"
              >
                <span className={`font-medium truncate ${m.active ? 'text-slate-900' : 'text-slate-400'}`}>
                  {m.label}
                </span>
                <span
                  className={`ml-2 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    m.active
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {m.active ? 'Live' : 'Next'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
