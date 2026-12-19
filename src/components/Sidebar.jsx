import React from 'react';
import {
  LayoutDashboard,
  Boxes,
  ClipboardList,
  PackageCheck,
  AlertTriangle,
  Truck,
  RotateCcw,
  Warehouse,
  Scale,
  Receipt,
  CircleDollarSign,
  TrendingUp,
  ListChecks,
  Sliders,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Building2,
  Lock
} from 'lucide-react';
import { getEffectivePermissions } from '../utils/permissions';

export default function Sidebar({
  activeTab,
  setActiveTab,
  collapsed,
  setCollapsed,
  counts,
  currentUser,
  roles,
  onLogout,
  branding = {}
}) {
  const isAdmin = currentUser?.role === 'admin';

  const navGroups = [
    {
      title: 'Overview',
      items: [
        { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, alwaysVisible: true }
      ]
    },
    {
      title: 'Masters & Setup',
      items: [
        { id: 'sku_master', moduleKey: 'sku_master', label: 'SKU Master', icon: Boxes, count: counts.skus },
        { id: 'dropdown_manager', moduleKey: 'dropdown_manager', label: 'Dropdown Master', icon: ListChecks },
        { id: 'field_manager', moduleKey: 'field_manager', label: isAdmin ? 'Fields & Google Sheet' : 'Custom Fields', icon: Sliders }
      ]
    },
    {
      title: 'Operations Flow',
      items: [
        {
          id: 'order_booking',
          moduleKey: 'order_booking',
          label: '1. Order Booking',
          icon: ClipboardList,
          count: counts.orders,
          alertCount: counts.variations
        },
        { id: 'order_fulfillment', moduleKey: 'order_fulfillment', label: '2. Order Fulfillment', icon: PackageCheck },
        { id: 'penalty_calc', moduleKey: 'penalty_calc', label: '3. Penalty Calc', icon: AlertTriangle },
        { id: 'delivery_tracking', moduleKey: 'delivery_tracking', label: '4. Delivery Tracking', icon: Truck }
      ]
    },
    {
      title: 'After-Sales & Finance',
      items: [
        {
          id: 'order_returns',
          moduleKey: 'order_returns',
          label: '5. Order Returns & Cancel',
          icon: RotateCcw,
          count: counts.returns,
          alertCount: counts.returnsAlerts
        },
        {
          id: 'physical_returns',
          moduleKey: 'physical_returns',
          label: '6. Physical Returns (WH)',
          icon: Warehouse,
          alertCount: counts.pendingWhQc
        },
        { id: 'returns_claims', moduleKey: 'returns_claims', label: '7. Returns Claims', icon: Scale, upcoming: true },
        { id: 'shipping_rates', moduleKey: 'shipping_rates', label: '8. Shipping Rates', icon: Receipt, upcoming: true },
        { id: 'payment_recon', moduleKey: 'payment_recon', label: '9. Payment Recon', icon: CircleDollarSign, upcoming: true },
        { id: 'margin_analysis', moduleKey: 'margin_analysis', label: '10. Margin Analysis', icon: TrendingUp, upcoming: true }
      ]
    },
    {
      title: 'Administration',
      items: [
        { id: 'team_permissions', moduleKey: 'team_permissions', label: 'Team & CRUD Roles', icon: ShieldCheck }
      ]
    }
  ];

  const canSeeItem = (item) => {
    if (item.alwaysVisible) return true;
    const perm = getEffectivePermissions(currentUser, roles, item.moduleKey);
    return perm.read;
  };

  return (
    <aside
      className={`relative flex flex-col border-r border-slate-200 bg-white text-slate-700 transition-all duration-200 z-30 select-none ${
        collapsed ? 'w-[72px]' : 'w-64'
      }`}
    >
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-3.5">
        <div
          onClick={() => isAdmin && setActiveTab('field_manager')}
          title={isAdmin ? 'Click to upload company logo or manage setup' : undefined}
          className={`flex items-center gap-2.5 overflow-hidden ${isAdmin ? 'cursor-pointer' : ''}`}
        >
          {branding?.companyLogo ? (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
              <img
                src={branding.companyLogo}
                alt={branding.companyName || 'Company Logo'}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Building2 className="h-4.5 w-4.5" />
            </div>
          )}
          {!collapsed && (
            <div className="flex flex-col overflow-hidden">
              <span className="truncate text-sm font-bold tracking-tight text-slate-900">
                {branding?.companyName || 'MIR Operations'}
              </span>
              <span className="text-[11px] font-medium text-slate-400 truncate">
                {branding?.companySubtitle || 'Multi-Portal US Operations'}
              </span>
            </div>
          )}
        </div>

        <button
          onClick={() => setCollapsed(!collapsed)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter(canSeeItem);
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title}>
              {!collapsed && (
                <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;

                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      title={collapsed ? item.label : undefined}
                      className={`group flex w-full items-center rounded-lg px-2.5 py-2 text-[12.5px] font-medium transition-colors ${
                        isActive
                          ? 'bg-indigo-50 text-indigo-700 font-semibold'
                          : item.upcoming
                          ? 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                          : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                      } ${collapsed ? 'justify-center' : 'justify-between'}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive
                              ? 'text-indigo-600'
                              : item.upcoming
                              ? 'text-slate-300'
                              : 'text-slate-400 group-hover:text-slate-700'
                          }`}
                        />
                        {!collapsed && <span className="truncate text-left">{item.label}</span>}
                      </div>

                      {!collapsed && (
                        <div className="flex items-center gap-1 ml-1.5">
                          {item.alertCount > 0 && (
                            <span
                              className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700"
                              title="SKU Master Variations"
                            >
                              {item.alertCount}
                            </span>
                          )}
                          {item.count !== undefined && (
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                isActive ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {item.count}
                            </span>
                          )}
                          {item.upcoming && (
                            <span className="rounded px-1.5 py-0.5 text-[9px] font-medium bg-slate-100 text-slate-400">
                              Next
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer Logout */}
      <div className="border-t border-slate-200 p-2.5">
        <button
          onClick={onLogout}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors ${
            collapsed ? 'justify-center' : ''
          }`}
          title="Sign Out"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  );
}
