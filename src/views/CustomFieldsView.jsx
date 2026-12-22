import React, { useState, useEffect } from 'react';
import {
  Sliders,
  Plus,
  Trash2,
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  DownloadCloud,
  UploadCloud,
  KeyRound,
  ShieldCheck,
  Copy,
  Upload,
  Database,
  ArrowRightLeft,
  Image as ImageIcon,
  Sun,
  Moon
} from 'lucide-react';
import { getEffectivePermissions } from '../utils/permissions';
import { normalizeAllowedDomains, normalizeAppsScriptWebAppUrl } from '../services/googleSheetsApi';
import SearchableSelect from '../components/SearchableSelect';

export default function CustomFieldsView({
  customFields,
  onAddCustomField,
  onDeleteCustomField,
  sheetConfig,
  onSaveSheetConfig,
  onSaveServerSheetCredentials,
  onSaveServerDbCredentials,
  onMigrateSheetToDb,
  onTestPing,
  onPushAllToSheet,
  onPullFromSheet,
  onClearTransactions,
  onClearAllRecords,
  branding = {},
  onSaveBranding,
  theme = 'light',
  onToggleTheme,
  currentUser,
  roles
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'field_manager');
  const isAdmin = currentUser?.role === 'admin';

  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldType, setFieldType] = useState('text');
  const [fieldSection, setFieldSection] = useState('sku_master');
  const [fieldOptions, setFieldOptions] = useState('');
  const [fieldRequired, setFieldRequired] = useState(false);

  const [companyName, setCompanyName] = useState(branding?.companyName || 'MIR Operations');
  const [companySubtitle, setCompanySubtitle] = useState(branding?.companySubtitle || 'Multi-Portal US Operations');
  const [brandingStatus, setBrandingStatus] = useState('');

  const [syncMode, setSyncMode] = useState(
    sheetConfig?.syncMode || (sheetConfig?.supabaseConnected ? 'supabase_sql' : 'service_account')
  );
  const [supabaseUrl, setSupabaseUrl] = useState(
    sheetConfig?.supabaseUrl || 'https://ldpozwqxlcymvfqdmebm.supabase.co'
  );
  const [serviceRoleKey, setServiceRoleKey] = useState('');
  const [webAppUrl, setWebAppUrl] = useState(sheetConfig?.webAppUrl || '');
  const [sheetUrl, setSheetUrl] = useState(sheetConfig?.sheetUrl || sheetConfig?.spreadsheetId || '');
  const [serviceAccountJson, setServiceAccountJson] = useState('');
  const [domain1, setDomain1] = useState(sheetConfig?.allowedDomains?.[0] || 'mir-mosaic.com');
  const [domain2, setDomain2] = useState(sheetConfig?.allowedDomains?.[1] || '');
  const [enforceWhitelist, setEnforceWhitelist] = useState(sheetConfig?.enforceDomainWhitelist !== false);
  const [autoSync, setAutoSync] = useState(sheetConfig?.autoSync !== false);
  const [syncMessage, setSyncMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!sheetConfig) return;
    setSyncMode(sheetConfig.syncMode || (sheetConfig.supabaseConnected ? 'supabase_sql' : 'service_account'));
    if (sheetConfig.supabaseUrl) setSupabaseUrl(sheetConfig.supabaseUrl);
    if (sheetConfig.webAppUrl) setWebAppUrl(sheetConfig.webAppUrl);
    if (sheetConfig.sheetUrl || sheetConfig.spreadsheetId) {
      setSheetUrl(sheetConfig.sheetUrl || sheetConfig.spreadsheetId);
    }
    if (Array.isArray(sheetConfig.allowedDomains)) {
      setDomain1(sheetConfig.allowedDomains[0] || 'mir-mosaic.com');
      setDomain2(sheetConfig.allowedDomains[1] || '');
    }
    if (sheetConfig.enforceDomainWhitelist !== undefined) {
      setEnforceWhitelist(sheetConfig.enforceDomainWhitelist !== false);
    }
    if (sheetConfig.autoSync !== undefined) {
      setAutoSync(sheetConfig.autoSync !== false);
    }
  }, [
    sheetConfig?.syncMode,
    sheetConfig?.supabaseUrl,
    sheetConfig?.supabaseConnected,
    sheetConfig?.webAppUrl,
    sheetConfig?.sheetUrl,
    sheetConfig?.spreadsheetId,
    sheetConfig?.serviceAccountEmail,
    sheetConfig?.allowedDomains?.join(','),
    sheetConfig?.enforceDomainWhitelist,
    sheetConfig?.autoSync
  ]);

  const parsedDomains = normalizeAllowedDomains([domain1, domain2]);
  const isDbReady =
    Boolean(sheetConfig?.supabaseConnected) ||
    (Boolean(supabaseUrl.trim()) && Boolean(serviceRoleKey.trim()));
  const isSaReady =
    Boolean(sheetConfig?.serviceAccountEmail || serviceAccountJson.trim()) &&
    Boolean(sheetUrl.trim());
  const canPingOrSync =
    syncMode === 'supabase_sql'
      ? Boolean(sheetConfig?.supabaseConnected)
      : syncMode === 'apps_script'
      ? Boolean(webAppUrl.trim())
      : Boolean(sheetConfig?.serviceAccountConnected);

  const handleSaveSheet = async (e) => {
    e.preventDefault();
    if (syncMode === 'supabase_sql') {
      if (!onSaveServerDbCredentials) return;
      setBusy(true);
      setSyncMessage(null);
      try {
        const result = await onSaveServerDbCredentials({
          supabaseUrl: supabaseUrl.trim(),
          serviceRoleKey: serviceRoleKey.trim() || undefined,
          allowedDomains: parsedDomains,
          enforceDomainWhitelist: enforceWhitelist
        });
        onSaveSheetConfig({
          ...result.sheetConfig,
          autoSync
        });
        setServiceRoleKey('');
        setSyncMessage({
          ok: true,
          text: result.server?.isConfigured
            ? 'Supabase Cloud SQL connected & domain whitelist saved! Click Test Connection or Pull from Cloud DB.'
            : 'Supabase URL saved. Please provide SUPABASE_SERVICE_ROLE_KEY (or set it in Vercel Env Vars) to connect.'
        });
      } catch (err) {
        setSyncMessage({ ok: false, text: err.message });
      } finally {
        setBusy(false);
      }
      return;
    }
    if (syncMode === 'apps_script') {
      const cleanedWebAppUrl = normalizeAppsScriptWebAppUrl(webAppUrl);
      if (cleanedWebAppUrl !== webAppUrl) setWebAppUrl(cleanedWebAppUrl);
      onSaveSheetConfig({
        ...sheetConfig,
        syncMode: 'apps_script',
        webAppUrl: cleanedWebAppUrl,
        sheetUrl: sheetUrl.trim(),
        allowedDomains: parsedDomains,
        enforceDomainWhitelist: enforceWhitelist,
        autoSync
      });
      if (onSaveServerSheetCredentials) {
        try {
          await onSaveServerSheetCredentials({
            sheetUrl: sheetUrl.trim(),
            allowedDomains: parsedDomains,
            enforceDomainWhitelist: enforceWhitelist,
            syncMode: 'apps_script'
          });
        } catch (_) {}
      }
      setSyncMessage({ ok: true, text: 'Apps Script & Domain settings saved.' });
      return;
    }

    if (!onSaveServerSheetCredentials) return;
    setBusy(true);
    setSyncMessage(null);
    try {
      const result = await onSaveServerSheetCredentials({
        syncMode: 'service_account',
        sheetUrl: sheetUrl.trim(),
        serviceAccountJson: serviceAccountJson.trim() || undefined,
        allowedDomains: parsedDomains,
        enforceDomainWhitelist: enforceWhitelist,
        autoSync
      });
      onSaveSheetConfig({
        ...result.sheetConfig,
        autoSync
      });
      setServiceAccountJson('');
      setSyncMessage({
        ok: true,
        text: result.server?.isConfigured
          ? `Credentials & 2-domain whitelist saved (${result.server.clientEmail}). Click Test Connection next.`
          : 'Spreadsheet & Domain settings saved. Please paste/upload the Service Account JSON key to connect.'
      });
    } catch (err) {
      setSyncMessage({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleJsonFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setServiceAccountJson(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const copyServiceEmail = async () => {
    const email = sheetConfig?.serviceAccountEmail;
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setSyncMessage({ ok: true, text: `Copied Service Account email: ${email}` });
    } catch {
      setSyncMessage({ ok: true, text: `Service Account email: ${email}` });
    }
  };

  const copyTeamShareLink = async () => {
    const urlToShare = normalizeAppsScriptWebAppUrl(webAppUrl) || normalizeAppsScriptWebAppUrl(sheetConfig?.webAppUrl);
    if (!urlToShare || typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?sheetApi=${encodeURIComponent(urlToShare)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setSyncMessage({ ok: true, text: 'Copied pre-connected Team Login URL! Share this link with your users.' });
    } catch {
      setSyncMessage({ ok: true, text: `Shareable Login URL: ${shareUrl}` });
    }
  };

  const runAction = async (fn, successMsg) => {
    setBusy(true);
    setSyncMessage(null);
    try {
      const res = await fn();
      const dynamicMsg =
        typeof successMsg === 'function' ? successMsg(res) : successMsg;
      setSyncMessage({ ok: true, text: dynamicMsg });
    } catch (err) {
      setSyncMessage({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (branding?.companyName !== undefined) setCompanyName(branding.companyName || 'MIR Operations');
    if (branding?.companySubtitle !== undefined) setCompanySubtitle(branding.companySubtitle || 'Multi-Portal US Operations');
  }, [branding?.companyName, branding?.companySubtitle]);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onSaveBranding) return;
    if (!file.type.startsWith('image/')) {
      setBrandingStatus('Please choose an image file (PNG, JPG, WebP, or SVG).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (file.type === 'image/svg+xml') {
        if (rawDataUrl.length > 180000) {
          setBrandingStatus('SVG logo is too large (max ~130 KB). Please use a smaller SVG or PNG.');
          return;
        }
        onSaveBranding({ companyLogo: rawDataUrl, companyName, companySubtitle });
        setBrandingStatus('Company logo updated and synced!');
        return;
      }
      const img = new window.Image();
      img.onload = () => {
        const maxW = 280;
        const maxH = 120;
        const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const compressedUrl = canvas.toDataURL('image/png');
        onSaveBranding({ companyLogo: compressedUrl, companyName, companySubtitle });
        setBrandingStatus('Company logo uploaded and synced!');
      };
      img.onerror = () => setBrandingStatus('Could not decode image file.');
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBrandingText = (e) => {
    e.preventDefault();
    if (!onSaveBranding) return;
    onSaveBranding({
      companyLogo: branding?.companyLogo || '',
      companyName: companyName.trim() || 'MIR Operations',
      companySubtitle: companySubtitle.trim() || 'Multi-Portal US Operations'
    });
    setBrandingStatus('Company name & branding saved!');
  };

  const handleCreateField = (e) => {
    e.preventDefault();
    if (!perms.create || !fieldLabel.trim()) return;
    const options = fieldType === 'select'
      ? fieldOptions.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    onAddCustomField({
      label: fieldLabel.trim(),
      type: fieldType,
      section: fieldSection,
      options,
      required: fieldRequired
    });

    setFieldLabel('');
    setFieldOptions('');
    setFieldRequired(false);
  };

  return (
    <div className="space-y-6">
      {/* SECTION 0: COMPANY LOGO & APPEARANCE (ADMIN ONLY) */}
      {isAdmin && onSaveBranding && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <ImageIcon className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Company Logo, Workspace Branding &amp; Theme
                </h3>
                <p className="text-xs text-slate-500">
                  Upload your company logo (displayed in the sidebar and login screen) and switch Light / Dark theme
                </p>
              </div>
            </div>

            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-amber-400" />
                    <span>Switch to Light Theme</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5 text-indigo-600" />
                    <span>Switch to Dark Theme</span>
                  </>
                )}
              </button>
            )}
          </div>

          {brandingStatus && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{brandingStatus}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
            <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5">
                {branding?.companyLogo ? (
                  <img
                    src={branding.companyLogo}
                    alt="Company Logo Preview"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] font-medium text-slate-400 text-center">No Logo</span>
                )}
              </div>
              <div className="flex flex-col gap-2 min-w-0">
                <label className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{branding?.companyLogo ? 'Replace Logo' : 'Upload Company Logo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {branding?.companyLogo && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveBranding({ ...branding, companyLogo: '' });
                      setBrandingStatus('Company logo removed.');
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Remove Logo</span>
                  </button>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveBrandingText} className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="MIR Operations"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Subtitle / Tagline
                </label>
                <input
                  type="text"
                  value={companySubtitle}
                  onChange={(e) => setCompanySubtitle(e.target.value)}
                  placeholder="Multi-Portal US Operations"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Save Branding Name
              </button>
            </form>
          </div>
        </div>
      )}

      {/* SECTION 1: GOOGLE SHEETS LIVE SYNC (ADMIN ONLY) */}
      {isAdmin && (
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${
              syncMode === 'supabase_sql' ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'
            }`}>
              {syncMode === 'supabase_sql' ? <Database className="h-5 w-5" /> : <FileSpreadsheet className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {syncMode === 'supabase_sql'
                  ? 'Cloud SQL Database (Supabase PostgreSQL • Active Workspace & 2 Company Domains)'
                  : 'Google Sheets Enterprise Sync (Workspace & 2 Company Domains)'}
              </h3>
              <p className="text-xs text-slate-500">
                {syncMode === 'supabase_sql'
                  ? 'All SKUs, Orders, Fulfillment, Tracking & Returns persist live in Supabase PostgreSQL via secure server routes.'
                  : 'Syncs directly via Google Sheets API v4 (Service Account) with no public Apps Script URL & no personal Gmail'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {sheetConfig?.supabaseConnected && syncMode === 'supabase_sql' && (
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1">
                Cloud SQL Connected
              </span>
            )}
            {sheetConfig?.serviceAccountConnected && syncMode === 'service_account' && (
              <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md px-2.5 py-1">
                SA Key Saved
              </span>
            )}
            {sheetConfig?.lastSyncedAt && (
              <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1">
                Last Synced: {new Date(sheetConfig.lastSyncedAt).toLocaleString()}
              </span>
            )}
          </div>
        </div>

        {/* Sync Mode Selector + Setup Guide Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSyncMode('supabase_sql')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                syncMode === 'supabase_sql'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Cloud SQL (Supabase Postgres)
            </button>
            <button
              type="button"
              onClick={() => setSyncMode('service_account')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                syncMode === 'service_account'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Google Sheets API (Service Account)
            </button>
            <button
              type="button"
              onClick={() => setSyncMode('apps_script')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                syncMode === 'apps_script'
                  ? 'bg-white text-amber-800 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Apps Script URL
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowGuide(v => !v)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            {showGuide
              ? 'Hide Setup Guide'
              : syncMode === 'supabase_sql'
              ? 'Show Supabase Cloud SQL Guide (3 Steps)'
              : syncMode === 'apps_script'
              ? 'Show Google Sheet Apps Script Guide'
              : 'Show Google Cloud Setup Guide (5 Steps)'}
          </button>
        </div>

        {showGuide && syncMode === 'supabase_sql' && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-slate-700 space-y-1.5">
            <div className="font-bold text-emerald-950">How to connect Supabase Cloud SQL (500 MB Free Postgres):</div>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Open <span className="font-semibold">Supabase Dashboard → mir-revenue-db → Settings → API Keys</span>.</li>
              <li>Copy your <span className="font-semibold">Project URL</span> and <span className="font-mono font-semibold">service_role</span> secret key (either paste below or add <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> in Vercel Environment Variables).</li>
              <li>Click <span className="font-semibold">Save Cloud SQL Settings</span>, then click <span className="font-semibold">Migrate Google Sheet → Supabase SQL</span> to copy all existing SKUs &amp; Orders into PostgreSQL.</li>
            </ol>
          </div>
        )}

        {showGuide && syncMode === 'apps_script' && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 text-xs text-slate-700 space-y-1.5">
            <div className="font-bold text-indigo-950">How to connect your Google Sheet for GitHub Pages (Free, No Server Needed):</div>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Open your Google Sheet and click <span className="font-semibold">Extensions → Apps Script</span>.</li>
              <li>Paste the full code from <span className="font-mono font-semibold">google-apps-script/MIR_Revenue_Backend.gs</span> into <span className="font-mono">Code.gs</span> and save.</li>
              <li>Click <span className="font-semibold">Deploy → New deployment → Web app</span> → Execute as <span className="font-semibold">Me</span> → Who has access: <span className="font-semibold">Anyone</span>.</li>
              <li>Authorize the permission prompt, copy the <span className="font-mono">/exec</span> URL, paste it below, click <span className="font-semibold">Save URL Settings</span>, then click <span className="font-semibold">Copy Team Link</span>.</li>
            </ol>
          </div>
        )}

        {showGuide && syncMode === 'service_account' && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 text-xs text-slate-700 space-y-1.5">
            <div className="font-bold text-indigo-950">How to set up Google Workspace Service Account (No Personal Gmail Needed):</div>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Open <span className="font-mono font-semibold">console.cloud.google.com</span> signed in with your <span className="font-semibold">mir-mosaic.com</span> account and create/select a project.</li>
              <li>Go to <span className="font-semibold">APIs &amp; Services → Library</span>, search <span className="font-semibold">Google Sheets API</span>, and click <span className="font-semibold">Enable</span>.</li>
              <li>Go to <span className="font-semibold">IAM &amp; Admin → Service Accounts → Create Service Account</span> (e.g. <span className="font-mono">mir-revenue-sync</span>).</li>
              <li>Open the new Service Account → <span className="font-semibold">Keys → Add Key → Create new key → JSON</span> (downloads a <span className="font-mono">.json</span> file).</li>
              <li>Open your Google Sheet, click <span className="font-semibold">Share</span>, and add that Service Account email (<span className="font-mono">...@...iam.gserviceaccount.com</span>) as <span className="font-semibold">Editor</span> (also share the Sheet with team users from both company domains).</li>
            </ol>
          </div>
        )}

        {syncMessage && (
          <div
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              syncMessage.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {syncMessage.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{syncMessage.text}</span>
          </div>
        )}

        {typeof window !== 'undefined' && window.location?.hostname?.endsWith('github.io') && syncMode === 'supabase_sql' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <div>
              <strong>Static Host Detected (GitHub Pages):</strong> Cloud SQL API routes (<code className="font-mono">/api/db/*</code>) only run on Vercel. Open the live Vercel URL to load your Supabase data.
            </div>
            <a
              href="https://mir-revenue-app.vercel.app"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shrink-0"
            >
              Open Live Vercel App →
            </a>
          </div>
        )}

        <form onSubmit={handleSaveSheet} className="space-y-4">
          {syncMode === 'supabase_sql' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Supabase Project URL *
                </label>
                <input
                  type="url"
                  value={supabaseUrl}
                  onChange={(e) => setSupabaseUrl(e.target.value)}
                  placeholder="https://ldpozwqxlcymvfqdmebm.supabase.co"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="flex items-center justify-between gap-1.5 text-[11px] font-semibold text-slate-700 mb-1">
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      Supabase Service Role Key {sheetConfig?.supabaseConnected ? '(Leave blank to keep)' : '*'}
                    </span>
                  </span>
                  {sheetConfig?.supabaseConnected && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      Saved on Server
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={serviceRoleKey}
                  onChange={(e) => setServiceRoleKey(e.target.value)}
                  placeholder={
                    sheetConfig?.supabaseConnected
                      ? '•••••••• Connected securely on server (paste only to rotate)'
                      : 'Paste eyJ... or sb_secret_... service_role key'
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          ) : syncMode === 'service_account' ? (
            <>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Google Sheet URL or Spreadsheet ID *
                  </label>
                  <input
                    type="text"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/1AbC.../edit  (or paste Spreadsheet ID)"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                      <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
                      <span>
                        Google Service Account JSON Key {sheetConfig?.serviceAccountConnected ? '(Saved on server — paste/upload only to replace)' : '*'}
                      </span>
                    </label>
                    <label className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3 w-3" />
                      <span>Upload .json File</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleJsonFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <textarea
                    rows={3}
                    value={serviceAccountJson}
                    onChange={(e) => setServiceAccountJson(e.target.value)}
                    placeholder={
                      sheetConfig?.serviceAccountConnected
                        ? `Already connected to ${sheetConfig.serviceAccountEmail}. Leave blank to keep existing key, or paste new JSON to rotate.`
                        : 'Paste full Service Account JSON content here: { "type": "service_account", "client_email": "...", "private_key": "..." }'
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                </div>

                {sheetConfig?.serviceAccountEmail && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                    <div className="min-w-0">
                      <span className="font-semibold">Share Google Sheet (Editor) with: </span>
                      <span className="font-mono font-bold break-all">{sheetConfig.serviceAccountEmail}</span>
                    </div>
                    <button
                      type="button"
                      onClick={copyServiceEmail}
                      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 shrink-0"
                    >
                      <Copy className="h-3 w-3" />
                      <span>Copy Email</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Apps Script Web App URL (Ends with /exec)
                </label>
                <input
                  type="url"
                  value={webAppUrl}
                  onChange={(e) => setWebAppUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Google Spreadsheet URL (Reference Shortcut)
                </label>
                <input
                  type="url"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* 2-Domain Company Whitelist Config */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                <span className="text-xs font-bold text-slate-800">
                  Authorized Company Domains (Shared Sheet Access • Personal Gmail Blocked)
                </span>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={enforceWhitelist}
                  onChange={(e) => setEnforceWhitelist(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Enforce 2-domain whitelist on Sign-In &amp; Team Setup</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Company Domain 1
                </label>
                <input
                  type="text"
                  value={domain1}
                  onChange={(e) => setDomain1(e.target.value)}
                  placeholder="mir-mosaic.com"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Company Domain 2
                </label>
                <input
                  type="text"
                  value={domain2}
                  onChange={(e) => setDomain2(e.target.value)}
                  placeholder="second-company-domain.com"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Auto-save changes to Google Sheet immediately on Add / Edit / Upload / Delete</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={
                  busy ||
                  (syncMode === 'supabase_sql' && !isDbReady) ||
                  (syncMode === 'service_account' && !isSaReady)
                }
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {syncMode === 'supabase_sql'
                  ? 'Save Cloud SQL Settings'
                  : syncMode === 'service_account'
                  ? 'Save Credentials & Domains'
                  : 'Save URL Settings'}
              </button>
              <button
                type="button"
                disabled={busy || !canPingOrSync}
                onClick={() =>
                  runAction(
                    () => onTestPing(syncMode === 'apps_script' ? webAppUrl : null, syncMode),
                    (res) => res?.message || 'Connection verified!'
                  )
                }
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>Test Connection</span>
              </button>
              {syncMode === 'supabase_sql' && onMigrateSheetToDb && (
                <button
                  type="button"
                  disabled={busy || !sheetConfig?.supabaseConnected}
                  onClick={() =>
                    runAction(
                      onMigrateSheetToDb,
                      (res) =>
                        `Migrated to Supabase SQL: ${res?.counts?.mirSkus ?? 0} MIR SKUs, ${res?.counts?.portalListings ?? 0} Listings, ${res?.counts?.orders ?? 0} Orders!`
                    )
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>Migrate Google Sheet → Supabase SQL</span>
                </button>
              )}
              <button
                type="button"
                disabled={busy || !canPingOrSync}
                onClick={() =>
                  runAction(
                    onPushAllToSheet,
                    syncMode === 'supabase_sql'
                      ? 'All SKUs, Orders, Dropdowns, Portal Rules & Team Config saved to Supabase Cloud SQL!'
                      : 'All SKUs, Orders, Dropdowns, Portal Rules & Team Config pushed to Google Sheet!'
                  )
                }
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                <span>{syncMode === 'supabase_sql' ? 'Push All to Cloud SQL' : 'Push All to Sheet'}</span>
              </button>
              <button
                type="button"
                disabled={busy || !canPingOrSync}
                onClick={() =>
                  runAction(
                    onPullFromSheet,
                    syncMode === 'supabase_sql'
                      ? 'Latest records pulled from Supabase Cloud SQL!'
                      : 'Latest records pulled from Google Sheet!'
                  )
                }
                className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <DownloadCloud className="h-3.5 w-3.5" />
                <span>{syncMode === 'supabase_sql' ? 'Pull from Cloud SQL' : 'Pull from Sheet'}</span>
              </button>
              {syncMode === 'apps_script' && Boolean(webAppUrl.trim()) && (
                <button
                  type="button"
                  onClick={copyTeamShareLink}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Team Login Link</span>
                </button>
              )}
              {isAdmin && onClearTransactions && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClearTransactions}
                  className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete All Transactions</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {syncMode === 'supabase_sql'
                ? 'Live Cloud SQL Mode is active (no localStorage/IndexedDB cache for Orders, Returns, or SKUs) — refreshing the browser always fetches the latest rows from Supabase PostgreSQL.'
                : 'Live Google Sheet Mode is active (no localStorage/IndexedDB cache for Orders, Returns, or SKUs) — refreshing the browser always fetches the latest rows from your Google Sheet.'}
            </p>
          </div>
        </form>
      </div>
      )}

      {/* SECTION 2: DYNAMIC FIELD BUILDER FOR FUTURE COLUMNS */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Sliders className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Dynamic Custom Columns Builder
              </h3>
              <p className="text-xs text-slate-500">
                Add new columns to SKU Master or Order Booking anytime without waiting for code updates
              </p>
            </div>
          </div>
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            {customFields.length} Custom Columns
          </span>
        </div>

        {perms.create && (
          <form onSubmit={handleCreateField} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Module *</label>
              <SearchableSelect
                multiple={false}
                allowAll={false}
                allLabel="Select Module..."
                options={[
                  { value: 'sku_master', label: 'SKU Master' },
                  { value: 'order_booking', label: '1. Order Booking' }
                ]}
                value={fieldSection}
                onChange={setFieldSection}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Column Label *</label>
              <input
                type="text"
                required
                value={fieldLabel}
                onChange={(e) => setFieldLabel(e.target.value)}
                placeholder="e.g. Supplier Cost"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Input Type</label>
              <SearchableSelect
                multiple={false}
                allowAll={false}
                allLabel="Select Input Type..."
                options={[
                  { value: 'text', label: 'Text' },
                  { value: 'number', label: 'Number' },
                  { value: 'date', label: 'Date' },
                  { value: 'select', label: 'Dropdown' }
                ]}
                value={fieldType}
                onChange={setFieldType}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {fieldType === 'select' ? 'Options (comma separated)' : 'Required'}
              </label>
              {fieldType === 'select' ? (
                <input
                  type="text"
                  value={fieldOptions}
                  onChange={(e) => setFieldOptions(e.target.value)}
                  placeholder="Yes, No"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              ) : (
                <label className="flex items-center gap-2 py-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={fieldRequired}
                    onChange={(e) => setFieldRequired(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Mandatory field</span>
                </label>
              )}
            </div>
            <button
              type="submit"
              className="flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Column</span>
            </button>
          </form>
        )}

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {customFields.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">No custom columns added yet.</div>
          ) : (
            customFields.map(cf => (
              <div key={cf.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <span className="font-semibold text-slate-800">{cf.label}</span>
                  <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {cf.section === 'sku_master' ? 'SKU Master' : 'Order Booking'}
                  </span>
                  <span className="ml-1.5 text-[11px] text-slate-400">({cf.type})</span>
                </div>
                {perms.delete && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomField(cf.id)}
                    className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* SECTION 3: TESTING & DATA RESET (ADMIN ONLY) */}
      {isAdmin && onClearAllRecords && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-rose-900">Clear All Operational Records (Testing Reset)</h3>
            <p className="text-xs text-rose-700 mt-0.5">
              Clears SKU Master, Orders, Fulfillment, Penalties, Tracking, and Returns/QC records locally while keeping Dropdowns, Portal Rules, Users, API Keys, and Google Sheet URL intact.
            </p>
          </div>
          <button
            type="button"
            onClick={onClearAllRecords}
            className="flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear All Records</span>
          </button>
        </div>
      )}
    </div>
  );
}
