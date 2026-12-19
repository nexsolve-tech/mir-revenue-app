import {
  INITIAL_DROPDOWNS,
  INITIAL_PORTAL_SETTINGS,
  DEFAULT_ROLES,
  INITIAL_USERS,
  INITIAL_CUSTOM_FIELDS,
  INITIAL_MIR_SKUS,
  INITIAL_PORTAL_LISTINGS,
  INITIAL_SKUS,
  INITIAL_ORDERS,
  INITIAL_RETURNS
} from '../data/initialData';
import {
  deriveOrderFulfillmentFields,
  buildTrackingPackagesFromStrings,
  normalizePoLookupKey,
  mergeTrackingPackages
} from '../utils/fulfillmentCalc';
import {
  enrichReturnRecords,
  normalizeAndMatchReturnEntry,
  derivePhysicalStatusFromQuantities,
  assessClaimEligibility
} from '../utils/returnsCalc';
import { googleSheetsApi, normalizeAllowedDomains, normalizeAppsScriptWebAppUrl } from './googleSheetsApi';
import { supabaseDbApi } from './supabaseDbApi';
import { evaluateLineVariation } from '../utils/skuComparison';
import * as XLSX from 'xlsx';

const ENV_WEB_APP_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_GSHEET_WEB_APP_URL
    ? normalizeAppsScriptWebAppUrl(import.meta.env.VITE_GSHEET_WEB_APP_URL)
    : '';

const DEFAULT_SHEET_CONFIG = {
  syncMode: ENV_WEB_APP_URL ? 'apps_script' : 'service_account',
  webAppUrl: ENV_WEB_APP_URL,
  sheetUrl: '',
  spreadsheetId: '',
  serviceAccountConnected: false,
  serviceAccountEmail: '',
  supabaseConnected: false,
  supabaseUrl: '',
  allowedDomains: ['mir-mosaic.com'],
  enforceDomainWhitelist: true,
  autoSync: true,
  lastSyncedAt: '',
  lastSyncError: ''
};

export function extractSpreadsheetIdFromUrl(input = '') {
  const s = String(input || '').trim();
  if (!s) return '';
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return m ? m[1] : s;
}

export function resolveActiveRemoteMode(cfg = {}) {
  if (cfg?.syncMode === 'supabase_sql' && cfg?.supabaseConnected) {
    return 'supabase_sql';
  }
  if (cfg?.syncMode === 'apps_script' && cfg?.webAppUrl) {
    return 'apps_script';
  }
  if (cfg?.syncMode === 'service_account' && cfg?.serviceAccountConnected && (cfg?.spreadsheetId || cfg?.sheetUrl)) {
    return 'service_account';
  }
  if (cfg?.supabaseConnected) return 'supabase_sql';
  if (cfg?.serviceAccountConnected && (cfg?.spreadsheetId || cfg?.sheetUrl)) return 'service_account';
  if (cfg?.webAppUrl) return 'apps_script';
  return cfg?.syncMode || 'supabase_sql';
}

export function isSheetSyncReady(cfg = {}) {
  const mode = resolveActiveRemoteMode(cfg);
  if (mode === 'supabase_sql') return Boolean(cfg?.supabaseConnected);
  if (mode === 'service_account') return Boolean(cfg?.serviceAccountConnected && (cfg?.spreadsheetId || cfg?.sheetUrl));
  if (mode === 'apps_script') return Boolean(cfg?.webAppUrl);
  return false;
}

async function dispatchRemoteAction(cfg, action, payload) {
  const mode = resolveActiveRemoteMode(cfg);
  if (mode === 'supabase_sql') {
    return supabaseDbApi.postAction({ action, ...payload });
  }
  if (mode === 'apps_script') {
    return googleSheetsApi.postAction(cfg.webAppUrl, { action, ...payload });
  }
  return googleSheetsApi.postActionServiceAccount({ action, ...payload });
}

async function fetchRemoteAllData(cfg) {
  const mode = resolveActiveRemoteMode(cfg);
  if (mode === 'supabase_sql') {
    return supabaseDbApi.getAllData();
  }
  if (mode === 'apps_script') {
    return googleSheetsApi.getAllData(cfg.webAppUrl);
  }
  return googleSheetsApi.getAllDataServiceAccount();
}

const DB_VERSION = 'v7_live_gsheet_no_local_2026';

const STORAGE_KEYS = {
  VERSION: 'mir_rev_db_version',
  SKUS: 'mir_rev_skus',
  MIR_SKUS: 'mir_rev_mir_skus',
  PORTAL_LISTINGS: 'mir_rev_portal_listings',
  ORDERS: 'mir_rev_orders',
  RETURNS: 'mir_rev_returns',
  DROPDOWNS: 'mir_rev_dropdowns',
  PORTAL_SETTINGS: 'mir_rev_portal_settings',
  CUSTOM_FIELDS: 'mir_rev_custom_fields',
  ROLES: 'mir_rev_roles',
  USERS: 'mir_rev_users',
  CURRENT_USER: 'mir_rev_current_user',
  BRANDING: 'mir_rev_branding',
  THEME: 'mir_rev_theme',
  SHEET_CONFIG: 'mir_rev_sheet_config',
  TRACKING_API_CONFIG: 'mir_rev_tracking_api_config',
  IMPORT_TEMPLATES: 'mir_rev_import_templates'
};

const memoryCache = new Map();
const IDB_NAME = 'mir_revenue_idb_v1';
const IDB_STORE = 'kv';
const LARGE_KEYS = new Set([
  STORAGE_KEYS.MIR_SKUS,
  STORAGE_KEYS.PORTAL_LISTINGS,
  STORAGE_KEYS.ORDERS,
  STORAGE_KEYS.RETURNS
]);
// Live Google Sheet operational tables: kept strictly in-memory during session and NEVER stored in localStorage/IndexedDB
const NO_LOCAL_KEYS = new Set([
  STORAGE_KEYS.SKUS,
  STORAGE_KEYS.MIR_SKUS,
  STORAGE_KEYS.PORTAL_LISTINGS,
  STORAGE_KEYS.ORDERS,
  STORAGE_KEYS.RETURNS
]);

function openIdb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key, value) {
  const db = await openIdb();
  if (!db) return;
  try {
    await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_) {}
}

async function idbGet(key) {
  const db = await openIdb();
  if (!db) return null;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbDelete(key) {
  const db = await openIdb();
  if (!db) return;
  try {
    await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_) {}
}

function purgeLegacyLocalOperationalKeys() {
  for (const k of NO_LOCAL_KEYS) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem(k) !== null) {
        localStorage.removeItem(k);
      }
    } catch (_) {}
    idbDelete(k);
  }
}

function getStoredItem(key, fallback) {
  if (memoryCache.has(key)) {
    return memoryCache.get(key);
  }
  if (NO_LOCAL_KEYS.has(key)) {
    return fallback;
  }
  try {
    const item = localStorage.getItem(key);
    if (!item) return fallback;
    const parsed = JSON.parse(item);
    memoryCache.set(key, parsed);
    return parsed;
  } catch (e) {
    console.error(`Error reading ${key} from storage:`, e);
    return fallback;
  }
}

function setStoredItem(key, value) {
  memoryCache.set(key, value);
  if (NO_LOCAL_KEYS.has(key)) {
    // Live Google Sheet mode: do not persist operational/SKU records to localStorage or IndexedDB
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem(key) !== null) {
        localStorage.removeItem(key);
      }
    } catch (_) {}
    idbDelete(key);
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`localStorage write warning for ${key}:`, e);
  }
}

function initializeVersionIfNeeded() {
  try {
    const currentVersion = localStorage.getItem(STORAGE_KEYS.VERSION);
    if (currentVersion !== DB_VERSION) {
      purgeLegacyLocalOperationalKeys();
      memoryCache.set(STORAGE_KEYS.MIR_SKUS, []);
      memoryCache.set(STORAGE_KEYS.PORTAL_LISTINGS, []);
      memoryCache.set(STORAGE_KEYS.SKUS, []);
      memoryCache.set(STORAGE_KEYS.ORDERS, []);
      memoryCache.set(STORAGE_KEYS.RETURNS, []);

      if (localStorage.getItem(STORAGE_KEYS.DROPDOWNS) === null) {
        setStoredItem(STORAGE_KEYS.DROPDOWNS, INITIAL_DROPDOWNS);
      }
      if (localStorage.getItem(STORAGE_KEYS.PORTAL_SETTINGS) === null) {
        setStoredItem(STORAGE_KEYS.PORTAL_SETTINGS, INITIAL_PORTAL_SETTINGS);
      }
      if (localStorage.getItem(STORAGE_KEYS.CUSTOM_FIELDS) === null) {
        setStoredItem(STORAGE_KEYS.CUSTOM_FIELDS, INITIAL_CUSTOM_FIELDS);
      }
      if (localStorage.getItem(STORAGE_KEYS.ROLES) === null) {
        setStoredItem(STORAGE_KEYS.ROLES, DEFAULT_ROLES);
      }
      if (localStorage.getItem(STORAGE_KEYS.USERS) === null) {
        setStoredItem(STORAGE_KEYS.USERS, INITIAL_USERS);
      }
      localStorage.setItem(STORAGE_KEYS.VERSION, DB_VERSION);
    }
  } catch (e) {
    console.error('Error initializing DB version:', e);
  }
}

function ensureTwoLevelSkuStore() {
  // Operational SKU stores are sourced live from Google Sheets rather than localStorage seed files
}

function ensureReturnsStore() {
  // Operational returns store is sourced live from Google Sheets rather than localStorage seed files
}

initializeVersionIfNeeded();
ensureTwoLevelSkuStore();
ensureReturnsStore();

let sheetSyncQueue = Promise.resolve();
let pendingSyncCount = 0;
const sheetSyncListeners = new Set();

function notifySheetSyncListeners(cfg) {
  const stored = getStoredItem(STORAGE_KEYS.SHEET_CONFIG, {});
  const nextCfg = cfg || { ...DEFAULT_SHEET_CONFIG, ...stored };
  sheetSyncListeners.forEach(fn => {
    try {
      fn({ sheetConfig: nextCfg, isAutoSyncing: pendingSyncCount > 0 });
    } catch (_) {}
  });
}

function pushToSheetIfConnected(action, payload) {
  const initialCfg = {
    ...DEFAULT_SHEET_CONFIG,
    ...getStoredItem(STORAGE_KEYS.SHEET_CONFIG, {})
  };
  if (!isSheetSyncReady(initialCfg) || initialCfg.autoSync === false) {
    return Promise.resolve({ skipped: true });
  }

  pendingSyncCount++;
  notifySheetSyncListeners(initialCfg);

  const runTask = async () => {
    const cfg = {
      ...DEFAULT_SHEET_CONFIG,
      ...getStoredItem(STORAGE_KEYS.SHEET_CONFIG, {})
    };
    if (!isSheetSyncReady(cfg) || cfg.autoSync === false) return { skipped: true };
    try {
      const result = await dispatchRemoteAction(cfg, action, payload);
      const updatedCfg = {
        ...cfg,
        lastSyncedAt: new Date().toISOString(),
        lastSyncError: ''
      };
      setStoredItem(STORAGE_KEYS.SHEET_CONFIG, updatedCfg);
      return result;
    } catch (err) {
      const errCfg = {
        ...cfg,
        lastSyncError: err.message
      };
      setStoredItem(STORAGE_KEYS.SHEET_CONFIG, errCfg);
      throw err;
    } finally {
      pendingSyncCount = Math.max(0, pendingSyncCount - 1);
      notifySheetSyncListeners();
    }
  };

  sheetSyncQueue = sheetSyncQueue.then(runTask, runTask);
  return sheetSyncQueue;
}

export const storageService = {
  subscribeSheetSync(listener) {
    sheetSyncListeners.add(listener);
    return () => sheetSyncListeners.delete(listener);
  },

  clearLegacyLocalOperationalStores() {
    purgeLegacyLocalOperationalKeys();
  },

  async hydrateLargeStoresFromIdb() {
    purgeLegacyLocalOperationalKeys();
    return false;
  },

  // ---------------- Google Sheet Config & Sync ----------------
  getSheetConfig() {
    const stored = getStoredItem(STORAGE_KEYS.SHEET_CONFIG, {});
    const merged = {
      ...DEFAULT_SHEET_CONFIG,
      ...stored,
      allowedDomains: normalizeAllowedDomains(stored?.allowedDomains?.length ? stored.allowedDomains : DEFAULT_SHEET_CONFIG.allowedDomains)
    };
    if (!stored?.syncMode && stored?.webAppUrl) {
      merged.syncMode = 'apps_script';
    }
    return merged;
  },

  saveSheetConfig(cfg) {
    const prev = this.getSheetConfig();
    const nextWebApp = cfg.webAppUrl !== undefined
      ? normalizeAppsScriptWebAppUrl(cfg.webAppUrl)
      : normalizeAppsScriptWebAppUrl(prev.webAppUrl);
    const next = {
      ...prev,
      ...cfg,
      webAppUrl: nextWebApp,
      spreadsheetId: extractSpreadsheetIdFromUrl(cfg.sheetUrl !== undefined ? cfg.sheetUrl : cfg.spreadsheetId ?? prev.spreadsheetId),
      allowedDomains: normalizeAllowedDomains(cfg.allowedDomains ?? prev.allowedDomains)
    };
    setStoredItem(STORAGE_KEYS.SHEET_CONFIG, next);
    notifySheetSyncListeners(next);
    return next;
  },

  async hydrateSheetConfigFromServer() {
    // 1. Check shareable ?sheetApi= or ?webAppUrl= link parameter (works on GitHub Pages)
    try {
      if (typeof window !== 'undefined' && window.location?.search) {
        const params = new URLSearchParams(window.location.search);
        const paramUrl = normalizeAppsScriptWebAppUrl(params.get('sheetApi') || params.get('webAppUrl') || '');
        if (paramUrl && paramUrl.startsWith('https://script.google.com/')) {
          const prev = this.getSheetConfig();
          const next = {
            ...prev,
            syncMode: 'apps_script',
            webAppUrl: paramUrl,
            lastSyncError: ''
          };
          setStoredItem(STORAGE_KEYS.SHEET_CONFIG, next);
          notifySheetSyncListeners(next);
          params.delete('sheetApi');
          params.delete('webAppUrl');
          const cleanQs = params.toString();
          const nextUrl = `${window.location.pathname}${cleanQs ? `?${cleanQs}` : ''}${window.location.hash || ''}`;
          window.history.replaceState({}, '', nextUrl);
          return next;
        }
      }
    } catch (_) {}

    // 2. Check Vercel / local Node DB & Google Sheets middleware config
    let dbCfg = null;
    try {
      dbCfg = await supabaseDbApi.getConfig();
    } catch {
      dbCfg = null;
    }

    let gsheetCfg = null;
    try {
      gsheetCfg = await googleSheetsApi.getServerConfig();
    } catch {
      gsheetCfg = null;
    }

    if (dbCfg || gsheetCfg) {
      const prev = this.getSheetConfig();
      const dbConnected = Boolean(dbCfg?.isConfigured);
      const saConnected = Boolean(gsheetCfg?.isConfigured);
      let nextMode = prev.syncMode;
      if (dbConnected) {
        nextMode = 'supabase_sql';
      } else if (saConnected) {
        nextMode = 'service_account';
      }
      const next = {
        ...prev,
        syncMode: nextMode,
        supabaseConnected: dbConnected,
        supabaseUrl: dbCfg?.supabaseUrl || prev.supabaseUrl || '',
        serviceAccountConnected: saConnected,
        serviceAccountEmail: gsheetCfg?.clientEmail || prev.serviceAccountEmail || '',
        spreadsheetId: gsheetCfg?.spreadsheetId || prev.spreadsheetId || '',
        sheetUrl: gsheetCfg?.sheetUrl || prev.sheetUrl || '',
        lastSyncError: dbConnected || saConnected ? '' : prev.lastSyncError,
        allowedDomains: normalizeAllowedDomains(
          (dbConnected && dbCfg?.allowedDomains?.length ? dbCfg.allowedDomains : null) ||
            (gsheetCfg?.allowedDomains?.length ? gsheetCfg.allowedDomains : null) ||
            prev.allowedDomains
        ),
        enforceDomainWhitelist:
          dbConnected && dbCfg?.enforceDomainWhitelist !== undefined
            ? Boolean(dbCfg.enforceDomainWhitelist)
            : gsheetCfg?.enforceDomainWhitelist !== undefined
            ? Boolean(gsheetCfg.enforceDomainWhitelist)
            : prev.enforceDomainWhitelist
      };
      setStoredItem(STORAGE_KEYS.SHEET_CONFIG, next);
      notifySheetSyncListeners(next);
      return next;
    }

    const current = this.getSheetConfig();
    if (!current.webAppUrl && ENV_WEB_APP_URL) {
      const fallbackNext = {
        ...current,
        syncMode: 'apps_script',
        webAppUrl: ENV_WEB_APP_URL
      };
      setStoredItem(STORAGE_KEYS.SHEET_CONFIG, fallbackNext);
      notifySheetSyncListeners(fallbackNext);
      return fallbackNext;
    }
    return current;
  },

  async saveServerDbCredentials({ supabaseUrl, serviceRoleKey, allowedDomains, enforceDomainWhitelist }) {
    const res = await supabaseDbApi.saveConfig({
      supabaseUrl,
      serviceRoleKey,
      allowedDomains,
      enforceDomainWhitelist
    });
    const next = this.saveSheetConfig({
      syncMode: res.isConfigured ? 'supabase_sql' : this.getSheetConfig().syncMode,
      supabaseConnected: Boolean(res.isConfigured),
      supabaseUrl: res.supabaseUrl || supabaseUrl || '',
      allowedDomains: res.allowedDomains,
      enforceDomainWhitelist: res.enforceDomainWhitelist,
      lastSyncError: ''
    });
    return { server: res, sheetConfig: next };
  },

  async migrateSheetToSupabase() {
    const cfg = this.getSheetConfig();
    if (!cfg.supabaseConnected) {
      throw new Error('Save your Supabase URL and Service Role Key (or set SUPABASE_SERVICE_ROLE_KEY on Vercel) first.');
    }
    let sourceData = null;
    if (cfg.serviceAccountConnected && (cfg.spreadsheetId || cfg.sheetUrl)) {
      sourceData = await googleSheetsApi.getAllDataServiceAccount();
    } else if (cfg.webAppUrl) {
      sourceData = await googleSheetsApi.getAllData(cfg.webAppUrl);
    }
    const payload = {
      action: 'syncAll',
      mirSkus: Array.isArray(sourceData?.mirSkus) ? sourceData.mirSkus : this.getMirSkus(),
      portalListings: Array.isArray(sourceData?.portalListings) ? sourceData.portalListings : this.getPortalListings(),
      orders: Array.isArray(sourceData?.orders) ? sourceData.orders : this.getOrders(),
      returns: Array.isArray(sourceData?.returns) ? sourceData.returns : this.getReturns(),
      dropdowns: sourceData?.dropdowns || this.getDropdowns(),
      portalSettings: sourceData?.portalSettings || this.getPortalSettings(),
      customFields: Array.isArray(sourceData?.customFields) ? sourceData.customFields : this.getCustomFields(),
      rolesUsers: sourceData?.rolesUsers || {
        roles: this.getRoles(),
        users: this.getUsers(),
        allowedDomains: cfg.allowedDomains,
        enforceDomainWhitelist: cfg.enforceDomainWhitelist
      }
    };
    await supabaseDbApi.postAction(payload);
    this.saveSheetConfig({
      ...cfg,
      syncMode: 'supabase_sql',
      lastSyncedAt: new Date().toISOString(),
      lastSyncError: ''
    });
    return {
      ok: true,
      counts: {
        mirSkus: payload.mirSkus.length,
        portalListings: payload.portalListings.length,
        orders: payload.orders.length,
        returns: payload.returns.length
      }
    };
  },

  async saveServerSheetCredentials({ sheetUrl, spreadsheetId, serviceAccountJson, allowedDomains, enforceDomainWhitelist, syncMode }) {
    const res = await googleSheetsApi.saveServerConfig({
      sheetUrl,
      spreadsheetId,
      serviceAccountJson,
      allowedDomains,
      enforceDomainWhitelist
    });
    const next = this.saveSheetConfig({
      syncMode: syncMode || 'service_account',
      sheetUrl: res.sheetUrl || sheetUrl || '',
      spreadsheetId: res.spreadsheetId || spreadsheetId || '',
      serviceAccountConnected: Boolean(res.isConfigured),
      serviceAccountEmail: res.clientEmail || '',
      allowedDomains: res.allowedDomains,
      enforceDomainWhitelist: res.enforceDomainWhitelist,
      lastSyncError: ''
    });
    return { server: res, sheetConfig: next };
  },

  getTrackingApiConfig() {
    const saved = getStoredItem(STORAGE_KEYS.TRACKING_API_CONFIG, {
      mode: 'local_api',
      proxyUrl: '',
      lastSyncedAt: ''
    });
    if (saved.mode === 'sandbox') {
      saved.mode = 'local_api';
    }
    return saved;
  },

  saveTrackingApiConfig(cfg) {
    setStoredItem(STORAGE_KEYS.TRACKING_API_CONFIG, cfg);
    return cfg;
  },

  async syncAllToGoogleSheet() {
    const cfg = this.getSheetConfig();
    if (!isSheetSyncReady(cfg)) {
      const activeMode = resolveActiveRemoteMode(cfg);
      throw new Error(
        activeMode === 'supabase_sql'
          ? 'Please connect Supabase Cloud SQL (SUPABASE_SERVICE_ROLE_KEY) first.'
          : activeMode === 'apps_script'
          ? 'Please configure a Google Apps Script Web App URL first.'
          : 'Please save your Google Spreadsheet URL and Service Account JSON key first.'
      );
    }
    const payload = {
      mirSkus: this.getMirSkus(),
      portalListings: this.getPortalListings(),
      orders: this.getOrders(),
      returns: this.getReturns(),
      dropdowns: this.getDropdowns(),
      portalSettings: this.getPortalSettings(),
      customFields: this.getCustomFields(),
      rolesUsers: {
        roles: this.getRoles(),
        users: this.getUsers(),
        allowedDomains: cfg.allowedDomains,
        enforceDomainWhitelist: cfg.enforceDomainWhitelist
      },
      branding: this.getBranding()
    };
    const res = await dispatchRemoteAction(cfg, 'syncAll', payload);
    const nextCfg = { ...cfg, lastSyncedAt: new Date().toISOString(), lastSyncError: '' };
    this.saveSheetConfig(nextCfg);
    return res;
  },

  async pullAllFromGoogleSheet() {
    let cfg = this.getSheetConfig();
    const resolvedMode = resolveActiveRemoteMode(cfg);
    if (resolvedMode && cfg.syncMode !== resolvedMode && (cfg.supabaseConnected || cfg.serviceAccountConnected)) {
      cfg = this.saveSheetConfig({ syncMode: resolvedMode, lastSyncError: '' });
    }
    if (!isSheetSyncReady(cfg)) {
      throw new Error(
        resolvedMode === 'supabase_sql'
          ? 'Please connect Supabase Cloud SQL (SUPABASE_SERVICE_ROLE_KEY) first.'
          : resolvedMode === 'apps_script'
          ? 'Please configure a Google Apps Script Web App URL first.'
          : 'Please save your Google Spreadsheet URL and Service Account JSON key first.'
      );
    }
    const data = await fetchRemoteAllData(cfg);
    if (Array.isArray(data.mirSkus)) setStoredItem(STORAGE_KEYS.MIR_SKUS, data.mirSkus);
    if (Array.isArray(data.portalListings)) setStoredItem(STORAGE_KEYS.PORTAL_LISTINGS, data.portalListings);
    if (Array.isArray(data.orders)) setStoredItem(STORAGE_KEYS.ORDERS, data.orders);
    if (Array.isArray(data.returns)) setStoredItem(STORAGE_KEYS.RETURNS, data.returns);
    if (data.dropdowns) setStoredItem(STORAGE_KEYS.DROPDOWNS, data.dropdowns);
    if (data.portalSettings) setStoredItem(STORAGE_KEYS.PORTAL_SETTINGS, data.portalSettings);
    if (Array.isArray(data.customFields)) setStoredItem(STORAGE_KEYS.CUSTOM_FIELDS, data.customFields);
    if (data.rolesUsers?.roles) setStoredItem(STORAGE_KEYS.ROLES, data.rolesUsers.roles);
    if (Array.isArray(data.rolesUsers?.users) && data.rolesUsers.users.length > 0) {
      setStoredItem(STORAGE_KEYS.USERS, data.rolesUsers.users);
    }
    if (data.branding) setStoredItem(STORAGE_KEYS.BRANDING, data.branding);
    const pulledDomains = Array.isArray(data.rolesUsers?.allowedDomains)
      ? normalizeAllowedDomains(data.rolesUsers.allowedDomains)
      : cfg.allowedDomains;
    const nextCfg = {
      ...cfg,
      allowedDomains: pulledDomains,
      lastSyncedAt: new Date().toISOString(),
      lastSyncError: ''
    };
    this.saveSheetConfig(nextCfg);
    return data;
  },

  // ---------------- Import Mapping Templates ----------------
  getImportTemplates() {
    return getStoredItem(STORAGE_KEYS.IMPORT_TEMPLATES, {});
  },

  saveImportTemplate(templateKey, mappingObj) {
    const all = this.getImportTemplates();
    all[templateKey] = { mapping: mappingObj, savedAt: new Date().toISOString() };
    setStoredItem(STORAGE_KEYS.IMPORT_TEMPLATES, all);
    return all;
  },

  // ---------------- 2-Level SKU Master (MIR SKUs + Portal Apollo Listings) ----------------
  getMirSkus() {
    initializeVersionIfNeeded();
    return getStoredItem(STORAGE_KEYS.MIR_SKUS, []);
  },

  saveMirSkus(mirSkus) {
    setStoredItem(STORAGE_KEYS.MIR_SKUS, mirSkus);
    pushToSheetIfConnected('saveMirSkus', { mirSkus }).catch(() => {});
    return mirSkus;
  },

  addMirSku(newMir) {
    const current = this.getMirSkus();
    const record = {
      ...newMir,
      id: newMir.id || `MIR-${Date.now()}`,
      baseProductCode: newMir.baseProductCode || newMir.mirSkuCode,
      updatedAt: new Date().toISOString()
    };
    this.saveMirSkus([record, ...current]);
    return record;
  },

  updateMirSku(mirId, patch) {
    const current = this.getMirSkus();
    const idx = current.findIndex(m => m.id === mirId);
    if (idx === -1) return null;
    const oldCode = current[idx].mirSkuCode;
    const nextCode = patch.mirSkuCode ?? oldCode;
    current[idx] = { ...current[idx], ...patch, updatedAt: new Date().toISOString() };
    this.saveMirSkus(current);

    // If MIR SKU Code was renamed, update linked Portal Apollo listings
    if (oldCode && nextCode && oldCode !== nextCode) {
      const listings = this.getPortalListings().map(l =>
        l.mirSkuCode === oldCode ? { ...l, mirSkuCode: nextCode, updatedAt: new Date().toISOString() } : l
      );
      this.savePortalListings(listings);
    }
    return current[idx];
  },

  deleteMirSku(mirId) {
    const current = this.getMirSkus();
    const target = current.find(m => m.id === mirId);
    this.saveMirSkus(current.filter(m => m.id !== mirId));
    if (target) {
      const remainingListings = this.getPortalListings().filter(
        l => l.mirSkuCode.toLowerCase() !== target.mirSkuCode.toLowerCase()
      );
      this.savePortalListings(remainingListings);
    }
    return true;
  },

  getPortalListings() {
    initializeVersionIfNeeded();
    return getStoredItem(STORAGE_KEYS.PORTAL_LISTINGS, []);
  },

  savePortalListings(portalListings) {
    setStoredItem(STORAGE_KEYS.PORTAL_LISTINGS, portalListings);
    pushToSheetIfConnected('savePortalListings', { portalListings }).catch(() => {});
    return portalListings;
  },

  addPortalListing(newLst) {
    const current = this.getPortalListings();
    const record = {
      ...newLst,
      id: newLst.id || `LST-${Date.now()}`,
      updatedAt: new Date().toISOString()
    };
    this.savePortalListings([record, ...current]);
    return record;
  },

  updatePortalListing(listingId, patch) {
    const current = this.getPortalListings();
    const idx = current.findIndex(l => l.id === listingId);
    if (idx === -1) return null;
    current[idx] = { ...current[idx], ...patch, updatedAt: new Date().toISOString() };
    this.savePortalListings(current);
    return current[idx];
  },

  deletePortalListing(listingId) {
    const filtered = this.getPortalListings().filter(l => l.id !== listingId);
    this.savePortalListings(filtered);
    return true;
  },

  /**
   * Joined flat SKU records (Level 1 MIR SKU + Level 2 Portal Apollo Listing)
   * Used by Order Booking SKU verification & flat Portal Listings view.
   */
  getSkus() {
    const mirList = this.getMirSkus();
    const lstList = this.getPortalListings();
    const mirMap = new Map(mirList.map(m => [String(m.mirSkuCode || '').trim().toLowerCase(), m]));

    return lstList.map(lst => {
      const parent = mirMap.get(String(lst.mirSkuCode || '').trim().toLowerCase()) || {};
      return {
        ...parent,
        ...lst,
        id: lst.id,
        mirId: parent.id || '',
        listingId: lst.id,
        internalSkuCode: lst.apolloSkuCode,
        packSize: lst.packSizeOverride || parent.packSize || ''
      };
    });
  },

  /**
   * Normalizes single-sheet CSV/Excel SKU imports into Level 1 (MIR SKU) + Level 2 (Portal + Apollo SKU).
   */
  bulkUpsertSkus(incomingRows, updateExisting = true) {
    const mirList = [...this.getMirSkus()];
    const lstList = [...this.getPortalListings()];
    let addedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    incomingRows.forEach((item, idx) => {
      const mirCode = String(item.mirSkuCode || '').trim();
      const apolloCode = String(item.internalSkuCode || item.apolloSkuCode || '').trim();
      const portal = String(item.portalName || '').trim();

      if (!mirCode && !apolloCode) {
        skippedCount++;
        return;
      }

      const effectiveMirCode = mirCode || apolloCode;

      // Upsert Level 1 MIR SKU
      const mirIdx = mirList.findIndex(
        m => String(m.mirSkuCode || '').trim().toLowerCase() === effectiveMirCode.toLowerCase()
      );
      if (mirIdx === -1) {
        mirList.unshift({
          id: `MIR-${Date.now()}-${idx}`,
          mirSkuCode: effectiveMirCode,
          baseProductCode: String(item.baseProductCode || '').trim() || effectiveMirCode,
          skuDescription: item.skuDescription || '',
          type: item.type || 'Actual',
          packSize: item.packSize || '',
          packSizeEffectiveDate: item.packSizeEffectiveDate || '',
          length: item.length ?? '',
          height: item.height ?? '',
          width: item.width ?? '',
          uom: item.uom || 'Sheet',
          weight: item.weight ?? '',
          customFieldValues: item.customFieldValues || {},
          updatedAt: new Date().toISOString()
        });
      } else if (updateExisting) {
        const cur = mirList[mirIdx];
        mirList[mirIdx] = {
          ...cur,
          baseProductCode: item.baseProductCode || cur.baseProductCode,
          skuDescription: item.skuDescription || cur.skuDescription,
          type: item.type || cur.type,
          packSize: item.packSize || cur.packSize,
          packSizeEffectiveDate: item.packSizeEffectiveDate || cur.packSizeEffectiveDate,
          length: item.length !== '' && item.length !== undefined ? item.length : cur.length,
          height: item.height !== '' && item.height !== undefined ? item.height : cur.height,
          width: item.width !== '' && item.width !== undefined ? item.width : cur.width,
          uom: item.uom || cur.uom,
          weight: item.weight !== '' && item.weight !== undefined ? item.weight : cur.weight,
          updatedAt: new Date().toISOString()
        };
      }

      // Upsert Level 2 Portal Apollo Listing (if Apollo SKU present)
      if (!apolloCode) return;

      const lstIdx = lstList.findIndex(
        l =>
          String(l.apolloSkuCode || '').trim().toLowerCase() === apolloCode.toLowerCase() &&
          String(l.portalName || '').trim().toLowerCase() === portal.toLowerCase()
      );

      if (lstIdx !== -1) {
        if (updateExisting) {
          lstList[lstIdx] = {
            ...lstList[lstIdx],
            mirSkuCode: effectiveMirCode,
            skuStatus: item.skuStatus || lstList[lstIdx].skuStatus,
            msrp: item.msrp !== '' && item.msrp !== undefined ? item.msrp : lstList[lstIdx].msrp,
            msrpEffectiveDate: item.msrpEffectiveDate || lstList[lstIdx].msrpEffectiveDate,
            unitPrice: item.unitPrice !== '' && item.unitPrice !== undefined ? item.unitPrice : lstList[lstIdx].unitPrice,
            unitEffectiveDate: item.unitEffectiveDate || lstList[lstIdx].unitEffectiveDate,
            batchNo: item.batchNo || lstList[lstIdx].batchNo || '',
            launchDate: item.launchDate || lstList[lstIdx].launchDate || '',
            updatedAt: new Date().toISOString()
          };
          updatedCount++;
        } else {
          skippedCount++;
        }
      } else {
        lstList.unshift({
          id: `LST-${Date.now()}-${idx}`,
          mirSkuCode: effectiveMirCode,
          portalName: portal,
          apolloSkuCode: apolloCode,
          skuStatus: item.skuStatus || 'Live',
          msrp: item.msrp ?? '',
          msrpEffectiveDate: item.msrpEffectiveDate || '',
          unitPrice: item.unitPrice ?? '',
          unitEffectiveDate: item.unitEffectiveDate || '',
          batchNo: item.batchNo || '',
          launchDate: item.launchDate || '',
          packSizeOverride: '',
          updatedAt: new Date().toISOString()
        });
        addedCount++;
      }
    });

    this.saveMirSkus(mirList);
    this.savePortalListings(lstList);
    return { addedCount, updatedCount, skippedCount, total: lstList.length };
  },

  // ---------------- Portal Settings (Penalty Applicable Yes/No + %) ----------------
  getPortalSettings() {
    initializeVersionIfNeeded();
    const raw = getStoredItem(STORAGE_KEYS.PORTAL_SETTINGS, INITIAL_PORTAL_SETTINGS);
    const normalized = {};
    Object.entries(raw || {}).forEach(([portal, cfg]) => {
      const enabled = Boolean(cfg?.penaltyApplicable);
      const pct = cfg?.penaltyPercent !== undefined ? Number(cfg.penaltyPercent) : (enabled ? 10 : 0);
      const defaultFee = INITIAL_PORTAL_SETTINGS?.[portal]?.platformProcessingFee ?? 0;
      const fee =
        cfg?.platformProcessingFee !== undefined && cfg?.platformProcessingFee !== ''
          ? Number(cfg.platformProcessingFee) || 0
          : defaultFee;
      normalized[portal] = {
        penaltyApplicable: enabled,
        penaltyPercent: pct,
        penaltyEffectiveDate: cfg?.penaltyEffectiveDate || '',
        platformProcessingFee: fee
      };
    });
    return normalized;
  },

  savePortalSettings(settings) {
    setStoredItem(STORAGE_KEYS.PORTAL_SETTINGS, settings);
    pushToSheetIfConnected('savePortalSettings', { portalSettings: settings }).catch(() => {});
    // Re-evaluate order penalties with updated portal penalty flags, % & effective date
    const orders = this.getOrders();
    if (orders.length > 0) {
      const recalculated = orders.map(o => deriveOrderFulfillmentFields(o, settings));
      this.saveOrders(recalculated);
    }
    return settings;
  },

  // ---------------- Order Booking & Fulfillment ----------------
  getOrders() {
    initializeVersionIfNeeded();
    const raw = getStoredItem(STORAGE_KEYS.ORDERS, []);
    const portalSettings = this.getPortalSettings();
    return raw.map(o => deriveOrderFulfillmentFields(o, portalSettings));
  },

  saveOrders(orders) {
    setStoredItem(STORAGE_KEYS.ORDERS, orders);
    pushToSheetIfConnected('saveOrders', { orders }).catch(() => {});
    return orders;
  },

  addOrder(newOrder) {
    const orders = this.getOrders();
    const portalSettings = this.getPortalSettings();
    const srNo = orders.length > 0 ? Math.max(...orders.map(o => Number(o.srNo) || 0)) + 1 : 1;
    const orderWithMeta = deriveOrderFulfillmentFields(
      {
        ...newOrder,
        id: newOrder.id || `ORD-${Date.now()}`,
        srNo,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      portalSettings
    );
    const updated = [orderWithMeta, ...orders];
    this.saveOrders(updated);
    return orderWithMeta;
  },

  updateOrder(orderId, updatedFields) {
    const orders = this.getOrders();
    const portalSettings = this.getPortalSettings();
    const index = orders.findIndex(o => o.id === orderId);
    if (index === -1) return null;

    const merged = deriveOrderFulfillmentFields(
      {
        ...orders[index],
        ...updatedFields,
        updatedAt: new Date().toISOString()
      },
      portalSettings
    );
    orders[index] = merged;
    this.saveOrders(orders);
    return orders[index];
  },

  deleteOrder(orderId) {
    const filtered = this.getOrders().filter(o => o.id !== orderId);
    this.saveOrders(filtered);
    return true;
  },

  bulkImportOrders(newOrdersList) {
    const currentOrders = this.getOrders();
    const portalSettings = this.getPortalSettings();
    const existingPoSet = new Set(currentOrders.map(o => String(o.poNumber || '').trim().toLowerCase()));

    let currentSr = currentOrders.length > 0 ? Math.max(...currentOrders.map(o => Number(o.srNo) || 0)) : 0;
    const newUniqueOrders = [];
    let skippedCount = 0;

    newOrdersList.forEach((order, idx) => {
      const poKey = String(order.poNumber || '').trim().toLowerCase();
      if (!poKey || existingPoSet.has(poKey)) {
        skippedCount++;
        return;
      }
      existingPoSet.add(poKey);
      currentSr++;
      newUniqueOrders.push(
        deriveOrderFulfillmentFields(
          {
            ...order,
            id: `ORD-${Date.now()}-${idx}`,
            srNo: currentSr,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          },
          portalSettings
        )
      );
    });

    const combined = [...newUniqueOrders, ...currentOrders];
    this.saveOrders(combined);
    return {
      addedCount: newUniqueOrders.length,
      skippedCount,
      total: combined.length
    };
  },

  /**
   * VLOOKUP-style batch fulfillment updater from Fishbowl (SO#) & Chub (Close Date) files.
   * Each entry in updatesByPo: { poNumber, items?: [{ internalSku, soNumber, assignedToWh, soOrderTag, processedBy, orderCloseDate }], poLevel?: { soNumber, assignedToWh, soOrderTag, processedBy, orderCloseDate } }
   */
  applyFulfillmentUpdates(updatesList, targetPortal = 'ALL') {
    const currentOrders = this.getOrders();
    const portalSettings = this.getPortalSettings();
    const exactMap = new Map();
    const baseMap = new Map();

    const mergeUpdateRecords = (existingUpd, incomingUpd) => {
      if (!existingUpd) return incomingUpd;
      const soList = Array.from(
        new Set(
          [existingUpd.poLevel?.soNumber, incomingUpd.poLevel?.soNumber]
            .flatMap(s => String(s || '').split(',').map(x => x.trim()).filter(Boolean))
        )
      );
      const whList = Array.from(
        new Set(
          [existingUpd.poLevel?.assignedToWh, incomingUpd.poLevel?.assignedToWh]
            .flatMap(w => String(w || '').replace(/^Split\s*\(|\)$/gi, '').split(',').map(x => x.trim()).filter(Boolean))
        )
      );
      const closeDates = [existingUpd.poLevel?.orderCloseDate, incomingUpd.poLevel?.orderCloseDate]
        .filter(Boolean)
        .sort();
      return {
        poNumber: existingUpd.poNumber || incomingUpd.poNumber,
        poLevel: {
          ...existingUpd.poLevel,
          ...incomingUpd.poLevel,
          soNumber: soList.join(', '),
          assignedToWh:
            whList.length > 1
              ? `Split (${whList.join(', ')})`
              : whList[0] || '',
          orderCloseDate: closeDates.length > 0 ? closeDates[closeDates.length - 1] : ''
        },
        items: [...(existingUpd.items || []), ...(incomingUpd.items || [])]
      };
    };

    updatesList.forEach(u => {
      const exactKey = String(u.poNumber || '').trim().toLowerCase();
      if (!exactKey) return;
      exactMap.set(exactKey, mergeUpdateRecords(exactMap.get(exactKey), u));
      const baseKey = normalizePoLookupKey(u.poNumber);
      if (baseKey) {
        baseMap.set(baseKey, mergeUpdateRecords(baseMap.get(baseKey), u));
      }
    });

    let updatedOrdersCount = 0;
    const matchedKeys = new Set();
    const nextOrders = currentOrders.map(order => {
      if (targetPortal && targetPortal !== 'ALL' && order.portalName !== targetPortal) {
        return order;
      }
      const poKey = String(order.poNumber || '').trim().toLowerCase();
      const basePoKey = normalizePoLookupKey(order.poNumber);
      const upd = exactMap.get(poKey) || (basePoKey && baseMap.get(basePoKey));
      if (!upd) return order;

      updatedOrdersCount++;
      matchedKeys.add(poKey);
      if (basePoKey) matchedKeys.add(basePoKey);
      let nextOrder = { ...order, updatedAt: new Date().toISOString() };

      // Apply PO-level Fishbowl / Chub / Fulfillment fields
      if (upd.poLevel) {
        if (upd.poLevel.soNumber) nextOrder.soNumber = upd.poLevel.soNumber;
        if (upd.poLevel.assignedToWh) nextOrder.assignedToWh = upd.poLevel.assignedToWh;
        if (upd.poLevel.soOrderTag) nextOrder.soOrderTag = upd.poLevel.soOrderTag;
        if (upd.poLevel.processedBy) nextOrder.processedBy = upd.poLevel.processedBy;
        if (upd.poLevel.orderCloseDate) {
          nextOrder.orderCloseDate = upd.poLevel.orderCloseDate;
          nextOrder.poBacklog = false;
        }
      }

      // Apply item-level updates if SKU matches inside lineItems
      if (Array.isArray(upd.items) && upd.items.length > 0 && Array.isArray(nextOrder.lineItems) && nextOrder.lineItems.length > 0) {
        let touchedLine = false;
        const nextLines = nextOrder.lineItems.map(li => {
          const skuKey = String(li.internalSku || '').trim().toLowerCase();
          const lineUpd = upd.items.find(i => String(i.internalSku || '').trim().toLowerCase() === skuKey);
          if (!lineUpd) return li;
          touchedLine = true;
          return {
            ...li,
            soNumber: lineUpd.soNumber || li.soNumber || nextOrder.soNumber,
            assignedToWh: lineUpd.assignedToWh || li.assignedToWh,
            soOrderTag: lineUpd.soOrderTag || li.soOrderTag,
            processedBy: lineUpd.processedBy || li.processedBy,
            orderCloseDate: lineUpd.orderCloseDate || li.orderCloseDate,
            backlog: lineUpd.orderCloseDate ? false : li.backlog
          };
        });
        if (touchedLine) {
          nextOrder.lineItems = nextLines;
          if (nextLines.length > 1) {
            const whSet = new Set(nextLines.map(l => String(l.assignedToWh || '').trim().toUpperCase()).filter(Boolean));
            const closeSet = new Set(nextLines.map(l => String(l.orderCloseDate || '').trim()).filter(Boolean));
            const hasLineBacklog = nextLines.some(l => Boolean(l.backlog));
            const hasPartialClose = closeSet.size > 0 && nextLines.some(l => !l.orderCloseDate);
            nextOrder.fulfillmentSplitMode = whSet.size > 1 || closeSet.size > 1 || hasLineBacklog || hasPartialClose;
          } else {
            nextOrder.fulfillmentSplitMode = false;
          }
        }
      }

      return deriveOrderFulfillmentFields(nextOrder, portalSettings);
    });

    this.saveOrders(nextOrders);
    return {
      updatedOrdersCount,
      unmatchedCount: Math.max(0, baseMap.size - updatedOrdersCount)
    };
  },

  applyPenaltyFileUpdates(updatesList, targetPortal = 'ALL') {
    const currentOrders = this.getOrders();
    const portalSettings = this.getPortalSettings();
    const exactMap = new Map();
    const baseMap = new Map();
    updatesList.forEach(u => {
      const key = String(u.poNumber || '').trim().toLowerCase();
      if (!key) return;
      exactMap.set(key, u);
      const baseKey = normalizePoLookupKey(u.poNumber);
      if (baseKey && !baseMap.has(baseKey)) baseMap.set(baseKey, u);
    });

    let updatedCount = 0;
    const nextOrders = currentOrders.map(order => {
      if (targetPortal && targetPortal !== 'ALL' && order.portalName !== targetPortal) {
        return order;
      }
      const key = String(order.poNumber || '').trim().toLowerCase();
      const baseKey = normalizePoLookupKey(order.poNumber);
      const upd = exactMap.get(key) || (baseKey && baseMap.get(baseKey));
      if (!upd) return order;

      updatedCount++;
      const calcVal = order.penalty === '' || order.penalty === undefined ? 0 : Number(order.penalty) || 0;
      const variance = Number((Number(upd.platformPenaltyAmount || 0) - calcVal).toFixed(2));
      const autoStatus =
        Math.abs(variance) <= 0.001
          ? 'Matched'
          : variance > 0
          ? 'Dispute Raised'
          : 'Pending Review';

      return deriveOrderFulfillmentFields(
        {
          ...order,
          platformPenaltyAmount: upd.platformPenaltyAmount,
          platformPenaltyRef: upd.platformPenaltyRef || order.platformPenaltyRef || '',
          penaltyNotes: upd.penaltyNotes || order.penaltyNotes || '',
          penaltyDisputeStatus: order.penaltyDisputeStatus || autoStatus,
          updatedAt: new Date().toISOString()
        },
        portalSettings
      );
    });

    this.saveOrders(nextOrders);
    return { updatedCount };
  },

  /**
   * Matches tracking updates against PO Number (including stripping warehouse suffixes FL/NJ/TX/CA like "56572752 FL")
   * or SO Number, merging and deduplicating tracking IDs across split warehouse rows (e.g. FL + NJ on same PO).
   */
  applyTrackingUpload(updatesList, targetPortal = 'ALL') {
    const currentOrders = this.getOrders();
    const portalSettings = this.getPortalSettings();

    const byExactPo = new Map();
    const byBasePo = new Map();
    const byExactSo = new Map();
    const byBaseSo = new Map();

    const pushRow = (map, key, u) => {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(u);
    };

    updatesList.forEach(u => {
      const poK = String(u.poNumber || '').trim().toLowerCase();
      const basePoK = normalizePoLookupKey(u.poNumber);
      const soK = String(u.soNumber || '').trim().toLowerCase();
      const baseSoK = normalizePoLookupKey(u.soNumber);
      pushRow(byExactPo, poK, u);
      if (basePoK) pushRow(byBasePo, basePoK, u);
      pushRow(byExactSo, soK, u);
      if (baseSoK) pushRow(byBaseSo, baseSoK, u);
    });

    let updatedCount = 0;
    const nextOrders = currentOrders.map(order => {
      if (targetPortal && targetPortal !== 'ALL' && order.portalName !== targetPortal) {
        return order;
      }

      const poKey = String(order.poNumber || '').trim().toLowerCase();
      const basePoKey = normalizePoLookupKey(order.poNumber);
      const soKey = String(order.soNumber || '').trim().toLowerCase();
      const baseSoKey = normalizePoLookupKey(order.soNumber);

      // Combine all matched rows for this order (e.g. "56572752 FL" + "56572752 NJ" both map to PO "56572752")
      const candidateRows = [
        ...(poKey && byExactPo.get(poKey) ? byExactPo.get(poKey) : []),
        ...(basePoKey && byBasePo.get(basePoKey) ? byBasePo.get(basePoKey) : []),
        ...(soKey && byExactSo.get(soKey) ? byExactSo.get(soKey) : []),
        ...(baseSoKey && byBaseSo.get(baseSoKey) ? byBaseSo.get(baseSoKey) : [])
      ];

      // Deduplicate update objects by reference
      const matchedRows = Array.from(new Set(candidateRows));
      if (matchedRows.length === 0) return order;

      let incomingPackages = [];
      let nextZip = order.zipCode || '';
      const commentsSet = new Set();

      matchedRows.forEach(upd => {
        const built = buildTrackingPackagesFromStrings(upd.forwardTrackingId, upd.carrier, []);
        built.forEach(pkg => {
          incomingPackages.push({
            ...pkg,
            expectedDod: upd.expectedDod || pkg.expectedDod || '',
            status: upd.status || pkg.status || '',
            deliveryDate: upd.deliveryDate || pkg.deliveryDate || '',
            comments: upd.comments || pkg.comments || ''
          });
        });
        if (!nextZip && upd.zipCode) nextZip = upd.zipCode;
        if (upd.comments) commentsSet.add(upd.comments);
      });

      updatedCount++;
      const mergedPackages = mergeTrackingPackages(order.trackingPackages || [], incomingPackages);
      const combinedComments = Array.from(commentsSet).join(' | ');

      return deriveOrderFulfillmentFields(
        {
          ...order,
          zipCode: nextZip,
          forwardTrackingComments: combinedComments || order.forwardTrackingComments || '',
          trackingPackages: mergedPackages,
          updatedAt: new Date().toISOString()
        },
        portalSettings
      );
    });

    this.saveOrders(nextOrders);
    return { updatedCount };
  },

  applyApiTrackingResults(apiResults = []) {
    const currentOrders = this.getOrders();
    const portalSettings = this.getPortalSettings();
    const resultMap = new Map(
      apiResults.map(r => [String(r.trackingId || '').trim().toLowerCase(), r])
    );

    let syncedPackagesCount = 0;
    let skippedManualCount = 0;
    const skippedCarriers = new Set();
    const errors = [];
    const nextOrders = currentOrders.map(order => {
      const pkgs = Array.isArray(order.trackingPackages) ? order.trackingPackages : [];
      if (pkgs.length === 0) return order;

      let touched = false;
      const updatedPkgs = pkgs.map(pkg => {
        const match = resultMap.get(String(pkg.trackingId || '').trim().toLowerCase());
        if (!match) return pkg;
        if (match.skipped) {
          skippedManualCount++;
          if (match.carrier) skippedCarriers.add(match.carrier);
          return pkg;
        }
        if (match.error) {
          errors.push(`${pkg.trackingId}: ${match.error}`);
          return pkg;
        }
        touched = true;
        syncedPackagesCount++;
        return {
          ...pkg,
          expectedDod: match.expectedDod || pkg.expectedDod,
          status: match.status || pkg.status,
          deliveryDate: match.deliveryDate !== undefined ? match.deliveryDate : pkg.deliveryDate,
          lastLocation: match.lastLocation || pkg.lastLocation,
          lastApiSyncAt: match.lastApiSyncAt || new Date().toISOString()
        };
      });

      if (!touched) return order;
      return deriveOrderFulfillmentFields(
        { ...order, trackingPackages: updatedPkgs, updatedAt: new Date().toISOString() },
        portalSettings
      );
    });

    this.saveOrders(nextOrders);
    return {
      syncedPackagesCount,
      skippedManualCount,
      skippedCarriers: Array.from(skippedCarriers),
      errors
    };
  },

  // ---------------- Order Returns & Cancellations (Module 5) ----------------
  getReturns() {
    initializeVersionIfNeeded();
    const raw = getStoredItem(STORAGE_KEYS.RETURNS, []);
    const orders = this.getOrders();
    return enrichReturnRecords(Array.isArray(raw) ? raw : [], orders);
  },

  saveReturns(returnsList) {
    setStoredItem(STORAGE_KEYS.RETURNS, returnsList);
    pushToSheetIfConnected('saveReturns', { returns: returnsList }).catch(() => {});
    return returnsList;
  },

  addReturnEntries(entriesList = []) {
    const current = this.getReturns();
    const orders = this.getOrders();
    let maxSr = current.length > 0 ? Math.max(...current.map(r => Number(r.srNo) || 0)) : 0;
    const now = new Date().toISOString();

    const prepared = entriesList.map((entry, idx) => {
      maxSr++;
      return normalizeAndMatchReturnEntry(
        {
          ...entry,
          id: entry.id || `RET-${Date.now()}-${idx}`,
          srNo: maxSr,
          createdAt: entry.createdAt || now,
          updatedAt: now
        },
        orders
      );
    });

    const combined = [...prepared, ...current];
    this.saveReturns(combined);
    return enrichReturnRecords(combined, orders);
  },

  updateReturnEntry(returnId, patch) {
    const current = this.getReturns();
    const orders = this.getOrders();
    const idx = current.findIndex(r => r.id === returnId);
    if (idx === -1) return null;

    const merged = normalizeAndMatchReturnEntry(
      {
        ...current[idx],
        ...patch,
        updatedAt: new Date().toISOString()
      },
      orders
    );
    const next = [...current];
    next[idx] = merged;
    this.saveReturns(next);
    return enrichReturnRecords(next, orders)[idx];
  },

  deleteReturnEntry(returnId) {
    const filtered = this.getReturns().filter(r => r.id !== returnId);
    this.saveReturns(filtered);
    return true;
  },

  reconcileReturnsWithOrders() {
    const orders = this.getOrders();
    const raw = getStoredItem(STORAGE_KEYS.RETURNS, []);
    let linkedCount = 0;

    const updated = (Array.isArray(raw) ? raw : []).map(r => {
      const wasUnmatched = !r.matchedOrderId || r.entryType === 'Regular Merchandise';
      const reMatched = normalizeAndMatchReturnEntry(r, orders);
      if (wasUnmatched && reMatched.matchedOrderId) {
        linkedCount++;
      }
      return {
        ...reMatched,
        updatedAt: wasUnmatched && reMatched.matchedOrderId ? new Date().toISOString() : reMatched.updatedAt
      };
    });

    this.saveReturns(updated);
    return { linkedCount };
  },

  applyReturnsUpload(rowsList = [], targetPortal = 'ALL', defaultSource = 'Portal RTV File') {
    const current = this.getReturns();
    const orders = this.getOrders();
    let maxSr = current.length > 0 ? Math.max(...current.map(r => Number(r.srNo) || 0)) : 0;
    const now = new Date().toISOString();

    let matchedCount = 0;
    let regularMerchandiseCount = 0;

    const newEntries = rowsList.map((row, idx) => {
      maxSr++;
      const portalName = row.portalName || (targetPortal && targetPortal !== 'ALL' ? targetPortal : '');
      const normalized = normalizeAndMatchReturnEntry(
        {
          ...row,
          id: `RET-${Date.now()}-${idx}`,
          srNo: maxSr,
          portalName,
          sourceChannel: row.sourceChannel || defaultSource,
          createdAt: now,
          updatedAt: now
        },
        orders
      );
      if (normalized.entryType === 'Matched PO') matchedCount++;
      else regularMerchandiseCount++;
      return normalized;
    });

    const combined = [...newEntries, ...current];
    this.saveReturns(combined);
    const enriched = enrichReturnRecords(combined, orders);
    const newlyAddedEnriched = enriched.slice(0, newEntries.length);
    const overReturnCount = newlyAddedEnriched.filter(r => r.isOverReturn).length;

    return {
      addedCount: newEntries.length,
      matchedCount,
      regularMerchandiseCount,
      overReturnCount
    };
  },

  /**
   * Physical Returns & WH QC Inspection (Module 6):
   * Verifies physically received Good & Bad quantities against RTV / Email Return Qty,
   * and auto-routes Bad Qty / Short Receipt / Regular Merchandise / Over-Return to Claim Queue
   * (while keeping Cancelled & All-Good returns out of the Claim cycle unless manually overridden).
   */
  updatePhysicalInspection(returnId, qcPatch = {}) {
    const current = this.getReturns();
    const orders = this.getOrders();
    const idx = current.findIndex(r => r.id === returnId);
    if (idx === -1) return null;

    const existing = current[idx];
    const nextReturned = qcPatch.returned || existing.returned;
    const nextGoodQty = qcPatch.goodQty !== undefined ? (qcPatch.goodQty === '' ? 0 : Number(qcPatch.goodQty) || 0) : existing.goodQty;
    const nextBadQty = qcPatch.badQty !== undefined ? (qcPatch.badQty === '' ? 0 : Number(qcPatch.badQty) || 0) : existing.badQty;

    const nextPhysicalStatus = derivePhysicalStatusFromQuantities({
      returned: nextReturned,
      physicalStatus: qcPatch.physicalStatus !== undefined ? qcPatch.physicalStatus : existing.physicalStatus,
      returnQty: existing.returnQty,
      goodQty: nextGoodQty,
      badQty: nextBadQty
    });

    const draft = normalizeAndMatchReturnEntry(
      {
        ...existing,
        ...qcPatch,
        goodQty: nextGoodQty,
        badQty: nextBadQty,
        physicalStatus: nextPhysicalStatus,
        updatedAt: new Date().toISOString()
      },
      orders
    );

    const withOver = enrichReturnRecords([draft], orders)[0];
    const assessment = assessClaimEligibility({ ...withOver, isOverReturn: existing.isOverReturn, excessQty: existing.excessQty });

    const manualLock = Boolean(qcPatch.claimStatusManual ?? existing.claimStatusManual);
    const terminalStatuses = ['Claim Submitted', 'Disputed', 'Recovered / Closed'];
    const shouldPreserveStatus = manualLock || terminalStatuses.includes(existing.claimStatus);

    const finalRecord = {
      ...draft,
      claimStatus: qcPatch.claimStatus
        ? qcPatch.claimStatus
        : shouldPreserveStatus
        ? existing.claimStatus
        : assessment.recommendedClaimStatus
    };

    const next = [...current];
    next[idx] = finalRecord;
    this.saveReturns(next);
    return enrichReturnRecords(next, orders)[idx];
  },

  applyPhysicalReturnQcUpload(rowsList = [], targetWh = '') {
    const current = this.getReturns();
    const orders = this.getOrders();
    let updatedCount = 0;
    let claimTriggeredCount = 0;

    const next = current.map(record => {
      const poKey = String(record.poNumber || '').trim().toLowerCase();
      const rtvKey = String(record.rtvNumber || '').trim().toLowerCase();
      const skuKey = String(record.internalSku || '').trim().toLowerCase();

      // Best match priority: (PO + RTV + SKU) > (PO + SKU) > (RTV + SKU) > PO > RTV
      const match =
        rowsList.find(u => {
          const upo = String(u.poNumber || '').trim().toLowerCase();
          const urtv = String(u.rtvNumber || '').trim().toLowerCase();
          const usku = String(u.internalSku || '').trim().toLowerCase();
          if (upo && urtv && usku) return upo === poKey && urtv === rtvKey && usku === skuKey;
          return false;
        }) ||
        rowsList.find(u => {
          const upo = String(u.poNumber || '').trim().toLowerCase();
          const usku = String(u.internalSku || '').trim().toLowerCase();
          return upo && usku && upo === poKey && usku === skuKey;
        }) ||
        rowsList.find(u => {
          const upo = String(u.poNumber || '').trim().toLowerCase();
          const urtv = String(u.rtvNumber || '').trim().toLowerCase();
          return (upo && upo === poKey) || (urtv && urtv === rtvKey);
        });

      if (!match) return record;

      updatedCount++;
      const goodQty = match.goodQty !== '' && match.goodQty !== undefined ? Number(match.goodQty) || 0 : record.goodQty;
      const badQty = match.badQty !== '' && match.badQty !== undefined ? Number(match.badQty) || 0 : record.badQty;
      const physStatus = derivePhysicalStatusFromQuantities({
        returned: record.returned,
        physicalStatus: match.physicalStatus || record.physicalStatus,
        returnQty: record.returnQty,
        goodQty,
        badQty
      });

      const merged = normalizeAndMatchReturnEntry(
        {
          ...record,
          goodQty,
          badQty,
          physicalStatus: physStatus,
          physicalReceivedDate: match.physicalReceivedDate || record.physicalReceivedDate || new Date().toISOString().slice(0, 10),
          receivedWh: match.receivedWh || targetWh || record.receivedWh,
          physicalTrackingId: match.physicalTrackingId || record.physicalTrackingId,
          qcInspectedBy: match.qcInspectedBy || record.qcInspectedBy,
          qcNotes: match.qcNotes || record.qcNotes,
          updatedAt: new Date().toISOString()
        },
        orders
      );

      const assessed = assessClaimEligibility({ ...merged, isOverReturn: record.isOverReturn, excessQty: record.excessQty });
      const terminalStatuses = ['Claim Submitted', 'Disputed', 'Recovered / Closed'];
      const keepManual = record.claimStatusManual || terminalStatuses.includes(record.claimStatus);
      const nextClaimStatus = keepManual ? record.claimStatus : assessed.recommendedClaimStatus;
      if (nextClaimStatus === 'Ready for Claim') claimTriggeredCount++;

      return {
        ...merged,
        claimStatus: nextClaimStatus
      };
    });

    this.saveReturns(next);
    return { updatedCount, claimTriggeredCount };
  },

  // ---------------- Dropdown Master ----------------
  getDropdowns() {
    initializeVersionIfNeeded();
    const raw = getStoredItem(STORAGE_KEYS.DROPDOWNS, INITIAL_DROPDOWNS);
    if (!raw || typeof raw !== 'object') return INITIAL_DROPDOWNS;

    // Auto-migrate legacy module-grouped structure to unified flat dropdown list
    const looksLegacy = Object.values(raw).some(v => v && typeof v === 'object' && v.fields);
    if (!looksLegacy) return raw;

    const flat = { ...INITIAL_DROPDOWNS };
    const keyMap = {
      type: { key: 'skuType', label: 'SKU Type' },
      skuStatus: { key: 'skuStatus', label: 'SKU Status' },
      uom: { key: 'uom', label: 'UOM' },
      portalName: { key: 'portalName', label: 'Portal Name' },
      assignedToWh: { key: 'assignedToWh', label: 'Assigned to (WH)' },
      processedBy: { key: 'processedBy', label: 'Processed by' },
      carrier: { key: 'carrier', label: 'Carrier' },
      returnReason: { key: 'returnReason', label: 'Return Reason' }
    };

    Object.values(raw).forEach(mod => {
      Object.entries(mod?.fields || {}).forEach(([fKey, fObj]) => {
        const target = keyMap[fKey] || { key: fKey, label: fObj.label || fKey };
        const existingOpts = flat[target.key]?.options || [];
        const incomingOpts = Array.isArray(fObj.options) ? fObj.options : [];
        flat[target.key] = {
          key: target.key,
          label: target.label,
          options: Array.from(new Set([...existingOpts, ...incomingOpts]))
        };
      });
    });

    setStoredItem(STORAGE_KEYS.DROPDOWNS, flat);
    return flat;
  },

  saveDropdowns(dropdowns) {
    setStoredItem(STORAGE_KEYS.DROPDOWNS, dropdowns);
    pushToSheetIfConnected('saveDropdowns', { dropdowns }).catch(() => {});
    return dropdowns;
  },

  // ---------------- Branding & Theme ----------------
  getBranding() {
    return getStoredItem(STORAGE_KEYS.BRANDING, {
      companyLogo: '',
      companyName: 'MIR Operations',
      companySubtitle: 'Multi-Portal US Operations'
    });
  },

  saveBranding(branding) {
    const next = {
      ...this.getBranding(),
      ...(branding || {})
    };
    setStoredItem(STORAGE_KEYS.BRANDING, next);
    const cfg = this.getSheetConfig();
    if (resolveActiveRemoteMode(cfg) === 'supabase_sql') {
      pushToSheetIfConnected('saveBranding', { branding: next }).catch(() => {});
    }
    return next;
  },

  getTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.THEME);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (_) {}
    return 'light';
  },

  saveTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, next);
    } catch (_) {}
    return next;
  },

  // ---------------- Custom Fields ----------------
  getCustomFields() {
    initializeVersionIfNeeded();
    return getStoredItem(STORAGE_KEYS.CUSTOM_FIELDS, INITIAL_CUSTOM_FIELDS);
  },

  saveCustomFields(fields) {
    setStoredItem(STORAGE_KEYS.CUSTOM_FIELDS, fields);
    pushToSheetIfConnected('saveCustomFields', { customFields: fields }).catch(() => {});
    return fields;
  },

  addCustomField(field) {
    const fields = this.getCustomFields();
    const key = field.label.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_');
    const newField = {
      ...field,
      id: `cf-${Date.now()}`,
      key
    };
    const updated = [...fields, newField];
    return this.saveCustomFields(updated);
  },

  deleteCustomField(fieldId) {
    const updated = this.getCustomFields().filter(f => f.id !== fieldId);
    return this.saveCustomFields(updated);
  },

  // ---------------- Roles & Users (CRUD Matrix) ----------------
  getRoles() {
    initializeVersionIfNeeded();
    return getStoredItem(STORAGE_KEYS.ROLES, DEFAULT_ROLES);
  },

  saveRoles(roles) {
    setStoredItem(STORAGE_KEYS.ROLES, roles);
    const cfg = this.getSheetConfig();
    pushToSheetIfConnected('saveRolesUsers', {
      rolesUsers: {
        roles,
        users: this.getUsers(),
        allowedDomains: cfg.allowedDomains,
        enforceDomainWhitelist: cfg.enforceDomainWhitelist
      }
    }).catch(() => {});
    return roles;
  },

  updateRolePermission(roleId, moduleKey, action, value) {
    const roles = this.getRoles();
    if (!roles[roleId]) return roles;
    if (!roles[roleId].permissions) roles[roleId].permissions = {};
    if (!roles[roleId].permissions[moduleKey]) {
      roles[roleId].permissions[moduleKey] = { create: false, read: false, update: false, delete: false };
    }
    roles[roleId].permissions[moduleKey][action] = value;
    return this.saveRoles(roles);
  },

  getUsers() {
    initializeVersionIfNeeded();
    return getStoredItem(STORAGE_KEYS.USERS, INITIAL_USERS);
  },

  saveUsers(users) {
    setStoredItem(STORAGE_KEYS.USERS, users);
    const cfg = this.getSheetConfig();
    pushToSheetIfConnected('saveRolesUsers', {
      rolesUsers: {
        roles: this.getRoles(),
        users,
        allowedDomains: cfg.allowedDomains,
        enforceDomainWhitelist: cfg.enforceDomainWhitelist
      }
    }).catch(() => {});
    return users;
  },

  addUser(userObj) {
    const users = this.getUsers();
    const newUser = {
      ...userObj,
      id: `u-${Date.now()}`,
      avatar: userObj.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
      modulePermissions: userObj.modulePermissions || {}
    };
    const updated = [...users, newUser];
    return this.saveUsers(updated);
  },

  updateUser(userId, patch) {
    const users = this.getUsers().map(u => (u.id === userId ? { ...u, ...patch } : u));
    return this.saveUsers(users);
  },

  getCurrentUser() {
    const users = this.getUsers();
    const saved = getStoredItem(STORAGE_KEYS.CURRENT_USER, null);
    if (saved) {
      const matched = users.find(u => u.id === saved.id);
      if (matched) return matched;
    }
    return users[0];
  },

  setCurrentUser(user) {
    setStoredItem(STORAGE_KEYS.CURRENT_USER, user);
  },

  // ---------------- Excel Exports & Sample CSV ----------------
  downloadSkuSampleCsv() {
    const csvLines = [
      'MIR SKU Code,Base Product Code,Type,SKU Description,Portal Name,Apollo SKU (Internal SKU),SKU Status,Pack Size,Pack Size Effective Date,Length,Height,Width,UOM,Weight,MSRP,MSRP Effective Date,Unit Price,Unit Effective Date,Batch No.,Launch Date',
      'A-012-1X1,A-012-1X1,Actual,Carrara Marble 1x1 Mosaic Tile (Actual Sheet),Wayfair,WFA88012 1X1A,Live,10 Sheets / Box,2026-01-01,12.5,4.0,12.5,Sheet,34.5,149.00,2026-01-01,95.00,2026-09-01,BATCH-01,2026-01-15',
      'A-012-1X1,A-012-1X1,Actual,Carrara Marble 1x1 Mosaic Tile (Actual Sheet),The Home Depot (THD),APLA88012 1X1A,Live,10 Sheets / Box,2026-01-01,12.5,4.0,12.5,Sheet,34.5,139.00,2026-01-01,92.00,2026-09-01,BATCH-01,2026-02-01',
      "A-012-1X1,A-012-1X1,Actual,Carrara Marble 1x1 Mosaic Tile (Actual Sheet),Lowe's,APLA88012 1X1A,Live,10 Sheets / Box,2026-01-01,12.5,4.0,12.5,Sheet,34.5,145.00,2026-01-01,94.00,2026-09-01,BATCH-02,2026-02-10",
      'A-012 1X1_4x5_smpl,A-012-1X1,Sample,Carrara Marble 1x1 Mosaic Sample Swatch (4x5),Wayfair,WFA88012 1X1A SAMPLE,Live,1 Piece / Envelope,2026-01-01,5.0,0.5,4.0,Sheet,0.6,9.99,2026-01-01,5.00,2026-01-01,BATCH-01,2026-01-15',
      'A-012 1X1_4x5_smpl,A-012-1X1,Sample,Carrara Marble 1x1 Mosaic Sample Swatch (4x5),Amazon US,A88012 1X1ASMPL,Live,1 Piece / Envelope,2026-01-01,5.0,0.5,4.0,Sheet,0.6,8.99,2026-01-01,4.50,2026-01-01,BATCH-01,2026-01-20',
      'A-012-1X1-PLT,A-012-1X1,Pallet,Carrara Marble 1x1 Mosaic Tile (Full Pallet),The Home Depot (THD),APLA88012 1X1A-PLT,Live,180 Sheets / Pallet,2026-02-01,48.0,36.0,40.0,Sq. ft,1250.0,1899.00,2026-02-01,1350.00,2026-09-01,BATCH-02,2026-03-01'
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MIR_SKU_Master_Sample_Template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  exportSkusToExcel(skus) {
    const exportData = skus.map((s, idx) => ({
      'Sr. No.': idx + 1,
      'MIR SKU Code': s.mirSkuCode,
      'Base Product Code': s.baseProductCode || s.mirSkuCode,
      'Type': s.type,
      'SKU Description': s.skuDescription,
      'Portal Name': s.portalName,
      'Apollo SKU (Internal SKU)': s.apolloSkuCode || s.internalSkuCode,
      'SKU Status': s.skuStatus,
      'Pack Size': s.packSize,
      'Pack Size Effective Date': s.packSizeEffectiveDate,
      'Length': s.length,
      'Height': s.height,
      'Width': s.width,
      'UOM': s.uom,
      'Weight': s.weight,
      'MSRP': s.msrp,
      'MSRP Effective Date': s.msrpEffectiveDate,
      'Unit Price': s.unitPrice,
      'Unit Effective Date': s.unitEffectiveDate,
      'Batch No.': s.batchNo || '',
      'Launch Date': s.launchDate || ''
    }));
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'SKU Master');
    XLSX.writeFile(workbook, `MIR_SKU_Master_${new Date().toISOString().slice(0, 10)}.xlsx`);
  },

  exportOrdersToExcel(orders) {
    const skus = this.getSkus();
    const rows = [];
    orders.forEach(o => {
      const lines = Array.isArray(o.lineItems) && o.lineItems.length > 0
        ? o.lineItems
        : [{ internalSku: o.internalSku, orderQty: o.orderQty, unitPrice: o.unitPrice, orderValue: o.orderValue, expectedPayment: o.expectedPayment }];

      lines.forEach(li => {
        const ev = evaluateLineVariation(li, o.portalName, skus);
        rows.push({
          'Sr. No.': o.srNo,
          'PO Number': o.poNumber,
          'SO Number': o.soNumber,
          'Order Month': o.orderMonth,
          'PO Date': o.poDate,
          'ZIP Code': o.zipCode || '',
          'Portal Name': o.portalName,
          'Internal SKU': li.internalSku,
          'Order Qty': li.orderQty,
          'Unit Price': li.unitPrice,
          'Order Value': li.orderValue,
          'Expected Payment': li.expectedPayment,
          'Master Unit Price': ev.masterUnitPrice ?? '',
          'Discount (%)': ev.discount?.label || '',
          'Discount Diff %': ev.discount?.percentDiff ?? '',
          'Order Day': o.orderDay || '',
          'Due Date': o.dueDate || '',
          'Order Due Day': o.orderDueDay || '',
          'Assigned to (WH)': o.assignedToWh || '',
          'Processed by': o.processedBy || '',
          'Order close date (FB & Chub)': o.orderCloseDate || '',
          'Close within Days': o.closeWithinDays ?? '',
          'Penalty': o.penalty ?? ''
        });
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Order Booking');
    XLSX.writeFile(workbook, `MIR_Order_Booking_${new Date().toISOString().slice(0, 10)}.xlsx`);
  },

  exportPenaltiesToExcel(orders) {
    const rows = orders.map(o => ({
      'Sr. No.': o.srNo,
      'PO Number': o.poNumber,
      'SO Number': o.soNumber || '',
      'Order Month': o.orderMonth || '',
      'Portal Name': o.portalName || '',
      'Internal SKU': o.internalSku || '',
      'Assigned to (WH)': o.assignedToWh || '',
      'PO Date': o.poDate || '',
      'Due Date': o.dueDate || '',
      'Order Close Date': o.orderCloseDate || '',
      'Days Late': o.daysLate ?? 0,
      'Order Value': o.orderValue ?? '',
      'Portal Penalty %': o.portalPenaltyPercent ?? 0,
      'Calculated Penalty': o.penalty ?? 0,
      'Platform Charged Penalty': o.platformPenaltyAmount ?? '',
      'Variance (Platform - Calc)': o.penaltyVariance ?? '',
      'Dispute Status': o.penaltyDisputeStatus || 'Pending Review',
      'Chargeback Ref #': o.platformPenaltyRef || '',
      'Notes': o.penaltyNotes || ''
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Penalty Calculation');
    XLSX.writeFile(workbook, `MIR_Penalty_Audit_${new Date().toISOString().slice(0, 10)}.xlsx`);
  },

  exportTrackingToExcel(orders) {
    const rows = [];
    orders.forEach(o => {
      const pkgs = Array.isArray(o.trackingPackages) && o.trackingPackages.length > 0
        ? o.trackingPackages
        : [{ trackingId: '', carrier: '', expectedDod: '', status: 'Pending Tracking', deliveryDate: '', comments: '' }];

      pkgs.forEach((pkg, idx) => {
        rows.push({
          'Sr. No.': pkgs.length > 1 ? `${o.srNo}.${idx + 1}` : o.srNo,
          'PO Number': o.poNumber,
          'SO Number': o.soNumber || '',
          'Portal Name': o.portalName || '',
          'ZIP Code': o.zipCode || '',
          'Forward Tracking Id': pkg.trackingId || '',
          'Carrier': pkg.carrier || '',
          'Expected DOD': pkg.expectedDod || '',
          'Delivered? or In Transit?': pkg.status || 'Pending Tracking',
          'Delivery Date': pkg.deliveryDate || '',
          'Delayed?': pkg.isDelayed ? `Yes (${pkg.daysOverdue}d overdue)` : 'No',
          'Forward Tracking Comments': pkg.comments || o.forwardTrackingComments || ''
        });
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Delivery Tracking');
    XLSX.writeFile(workbook, `MIR_Delivery_Tracking_${new Date().toISOString().slice(0, 10)}.xlsx`);
  },

  downloadReturnsSampleCsv() {
    const csvLines = [
      'Portal Name,PO Number,SO Number,Returned?,RTV Date,RTV,Internal SKU,Return Qty,F or P,EXTENDED RETURN COST,Comments',
      'The Home Depot (THD),THD-8947219,SO-2026-9041,Yes,2026-11-22,RTV-2026-5001,INT-TILE-101,1,Partial,95.00,Second RTV against same PO - box damaged',
      'The Home Depot (THD),THD-8947219,SO-2026-9041,Yes,2026-11-22,RTV-2026-5001,INT-TILE-101-S,2,Full,10.00,Same RTV covers multiple SKUs/POs',
      "Lowe's,LOW-4412085,,Yes,2026-11-23,RTV-2026-5002,INT-VINYL-204,1,Partial,62.00,Portal download RTV partial return",
      'Wayfair,WAY-7731092,,Cancelled,,,INT-SLATE-309-PLT,1,Full,0.00,Email cancellation before dispatch (no RTV doc)',
      'The Home Depot (THD),THD-UNMATCHED-9912,,Yes,2026-11-24,RTV-2026-5010,APLA88012 1X1A,2,Full,184.00,Unmatched PO example -> auto-books to Regular Merchandise for Claim'
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MIR_Returns_RTV_Sample_Template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  exportReturnsToExcel(returnsList) {
    const rows = returnsList.map((r, idx) => ({
      'Sr. No.': r.srNo ?? idx + 1,
      'Classification': r.entryType || 'Matched PO',
      'Portal Name': r.portalName || '',
      'Source Channel': r.sourceChannel || '',
      'PO Number': r.poNumber || '',
      'SO Number': r.soNumber || '',
      'Order Month': r.orderMonth || '',
      'Returned?': r.returned || 'Yes',
      'RTV Date': r.rtvDate || '',
      'RTV': r.rtvNumber || '',
      'Internal SKU': r.internalSku || '',
      'PO Qty (Ref)': r.poQty || 0,
      'Return Qty': r.returnQty || 0,
      'Over-Return?': r.isOverReturn ? `Yes (+${r.excessQty} excess)` : 'No',
      'F or P': r.fullOrPartial || '',
      'EXTENDED RETURN COST': r.extendedReturnCost ?? 0,
      'Claim Process Status': r.claimStatus || '',
      'Claim Ref': r.claimRef || '',
      'Comments': r.comments || ''
    }));
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Returns & Cancellations');
    XLSX.writeFile(workbook, `MIR_Returns_Cancellations_${new Date().toISOString().slice(0, 10)}.xlsx`);
  },

  downloadPhysicalReturnsSampleCsv() {
    const csvLines = [
      'PO Number,RTV,Internal SKU,Received WH,Received Date,Reverse Tracking #,Good Qty,Bad Qty,Physical Status,QC Inspected By,QC Notes',
      'THD-8947219,RTV-2026-4410,INT-TILE-101,CA,2026-11-21,1Z999AA10199887766,0,1,Inspected - Bad Qty Found,Alex Vance,Tile cracked in box — claim eligible',
      'LOW-4412085,RTV-LOW-8821,INT-VINYL-204,NJ,2026-11-23,774920199921,2,0,Inspected - All Good,Alex Vance,All sealed Good — restocked cleanly',
      'THD-UNMATCHED-7721,RTV-2026-4488,APLA88012 1X1A,CA,2026-11-24,1Z999AA10144556677,2,1,Inspected - Bad Qty Found,Warehouse Desk A,2 Good + 1 Damaged for Regular Merchandise claim'
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MIR_Physical_Returns_WH_QC_Sample.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  exportPhysicalReturnsToExcel(rowsList) {
    const rows = rowsList.map((r, idx) => ({
      'Sr. No.': idx + 1,
      'Classification': r.entryType,
      'Portal Name': r.portalName || '',
      'PO Number': r.poNumber || '',
      'RTV': r.rtvNumber || 'Email / No RTV',
      'Internal SKU': r.internalSku || '',
      'Returned?': r.returned || '',
      'Expected Return Qty (RTV)': r.returnQty || 0,
      'Physical Status': r.physicalStatus || '',
      'Received WH': r.receivedWh || '',
      'Received Date': r.physicalReceivedDate || '',
      'Reverse Tracking #': r.physicalTrackingId || '',
      'Good Qty': r.goodQty ?? 0,
      'Bad Qty': r.badQty ?? 0,
      'Total Physically Received': r.totalPhysicalQty ?? 0,
      'Short / Missing Qty': r.shortQty ?? 0,
      'Claim Eligibility': r.claimEligibilityLabel || '',
      'Claim Trigger Reason': r.claimReason || '',
      'Claim Status': r.claimStatus || '',
      'Extended Return Cost': r.extendedReturnCost ?? 0,
      'QC Inspected By': r.qcInspectedBy || '',
      'QC Notes': r.qcNotes || ''
    }));
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Physical Returns WH QC');
    XLSX.writeFile(workbook, `MIR_Physical_Returns_WH_${new Date().toISOString().slice(0, 10)}.xlsx`);
  },

  async clearAllTransactions({ syncRemote = true } = {}) {
    setStoredItem(STORAGE_KEYS.ORDERS, []);
    setStoredItem(STORAGE_KEYS.RETURNS, []);
    purgeLegacyLocalOperationalKeys();
    if (!syncRemote) return { ok: true, localOnly: true };
    const cfg = this.getSheetConfig();
    if (!isSheetSyncReady(cfg)) return { ok: true, skippedRemote: true };
    const res = await pushToSheetIfConnected('clearTransactions', {});
    return res;
  },

  clearAllOperationalRecords() {
    setStoredItem(STORAGE_KEYS.MIR_SKUS, []);
    setStoredItem(STORAGE_KEYS.PORTAL_LISTINGS, []);
    setStoredItem(STORAGE_KEYS.SKUS, []);
    setStoredItem(STORAGE_KEYS.ORDERS, []);
    setStoredItem(STORAGE_KEYS.RETURNS, []);
    purgeLegacyLocalOperationalKeys();
    localStorage.setItem(STORAGE_KEYS.VERSION, DB_VERSION);
    pushToSheetIfConnected('clearOperationalRecords', {}).catch(() => {});
  },

  resetToSampleData() {
    setStoredItem(STORAGE_KEYS.MIR_SKUS, INITIAL_MIR_SKUS);
    setStoredItem(STORAGE_KEYS.PORTAL_LISTINGS, INITIAL_PORTAL_LISTINGS);
    setStoredItem(STORAGE_KEYS.SKUS, INITIAL_SKUS);
    setStoredItem(STORAGE_KEYS.ORDERS, INITIAL_ORDERS);
    setStoredItem(STORAGE_KEYS.RETURNS, INITIAL_RETURNS);
    setStoredItem(STORAGE_KEYS.DROPDOWNS, INITIAL_DROPDOWNS);
    setStoredItem(STORAGE_KEYS.PORTAL_SETTINGS, INITIAL_PORTAL_SETTINGS);
    setStoredItem(STORAGE_KEYS.CUSTOM_FIELDS, INITIAL_CUSTOM_FIELDS);
    setStoredItem(STORAGE_KEYS.ROLES, DEFAULT_ROLES);
    setStoredItem(STORAGE_KEYS.USERS, INITIAL_USERS);
    localStorage.setItem(STORAGE_KEYS.VERSION, DB_VERSION);
  }
};
