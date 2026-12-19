import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Users,
  FileSpreadsheet,
  Sun,
  Moon
} from 'lucide-react';
import { isSheetSyncReady, resolveActiveRemoteMode } from '../services/storage';

export default function Header({
  currentUser,
  roles,
  onSwitchUser,
  users,
  searchTerm,
  onSearchChange,
  activeTabTitle,
  sheetConfig,
  onSyncSheet,
  onPullSheet,
  isSyncing,
  isPulling,
  onOpenSheetSetup,
  theme = 'light',
  onToggleTheme
}) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const currentRole = roles[currentUser.role] || { name: currentUser.role };
  const isAdmin = currentUser?.role === 'admin';
  const isSheetConnected = isSheetSyncReady(sheetConfig);
  const isCloudSql = resolveActiveRemoteMode(sheetConfig) === 'supabase_sql' && Boolean(sheetConfig?.supabaseConnected);

  return (
    <header className="sticky top-0 z-20 flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white px-5">
      {/* Left: Page Title & Global Search */}
      <div className="flex items-center gap-6 min-w-0">
        <h1 className="text-base font-semibold text-slate-900 tracking-tight truncate sm:text-lg">
          {activeTabTitle}
        </h1>

        <div className="relative hidden md:block w-72 lg:w-88">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Quick search PO#, SO#, Internal SKU, Portal..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-800 placeholder-slate-400 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Right: Theme Toggle + Cloud Sync Pill + Pull Refresh + Clean User Switcher */}
      <div className="flex items-center gap-2.5">
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
          >
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-indigo-600" />
            )}
            <span className="hidden lg:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        )}

        {isSheetConnected && onPullSheet && (
          <button
            type="button"
            onClick={onPullSheet}
            disabled={isPulling || isSyncing}
            className="hidden sm:flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 transition-colors"
            title={isCloudSql ? 'Fetch latest rows from Supabase Cloud SQL' : 'Fetch latest manual edits directly from live Google Sheet'}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isPulling ? 'animate-spin' : ''}`} />
            <span>
              {isPulling
                ? isCloudSql ? 'Loading DB...' : 'Loading Sheet...'
                : isCloudSql ? 'Pull Cloud DB' : 'Pull Sheet'}
            </span>
          </button>
        )}

        {/* Google Sheet Status / Push Sync — visible to Admin only */}
        {isAdmin && (
          isSheetConnected ? (
            <button
              type="button"
              onClick={onSyncSheet}
              disabled={isSyncing || isPulling}
              className={`hidden sm:flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                sheetConfig?.lastSyncError
                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100/70'
              }`}
              title={
                sheetConfig?.lastSyncError
                  ? `Last sync error: ${sheetConfig.lastSyncError} — click to retry`
                  : sheetConfig.lastSyncedAt
                  ? `Live Google Sheet Mode (No localStorage) • Last synced: ${new Date(sheetConfig.lastSyncedAt).toLocaleString()}`
                  : 'Push data to Google Sheet'
              }
            >
              {sheetConfig?.lastSyncError && !isSyncing ? (
                <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
              ) : (
                <CheckCircle2 className={`h-3.5 w-3.5 ${isSyncing ? 'animate-pulse' : ''}`} />
              )}
              <span>
                {isSyncing
                  ? isCloudSql ? 'Saving to Cloud SQL...' : 'Saving to Sheet...'
                  : sheetConfig?.lastSyncError
                  ? isCloudSql ? 'Cloud SQL Error (Retry)' : 'Sheet Error (Retry)'
                  : isCloudSql ? 'Live Cloud SQL' : 'Live Google Sheet'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSheetSetup}
              className="hidden sm:flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100/80 transition-colors"
              title="Connect your Google Sheet Apps Script URL"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Connect Google Sheet</span>
            </button>
          )
        )}

        {/* User Profile + Role Switcher Dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50 transition-colors"
          >
            <img
              src={currentUser.avatar}
              alt={currentUser.name}
              className="h-7 w-7 rounded-full object-cover border border-slate-200"
            />
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-semibold text-slate-800 leading-tight">
                {currentUser.name}
              </span>
              <span className="text-[10px] font-medium text-slate-500">
                {currentRole.name}
              </span>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {userMenuOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg z-50">
              <div className="px-2.5 py-2 border-b border-slate-100 mb-1.5">
                <p className="text-xs font-semibold text-slate-900">{currentUser.name}</p>
                <p className="text-[11px] text-slate-500">{currentUser.email}</p>
                <span className="mt-1 inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                  {currentRole.name}
                </span>
              </div>

              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Users className="h-3 w-3" />
                <span>Switch User (Test CRUD)</span>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-0.5 mt-1">
                {users.map((u) => {
                  const isCurrent = u.id === currentUser.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        onSwitchUser(u);
                        setUserMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                        isCurrent ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="truncate">
                        <div className="truncate">{u.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {roles[u.role]?.name || u.role}
                        </div>
                      </div>
                      {isCurrent && <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
