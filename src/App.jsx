import React, { useState, useEffect, useMemo } from 'react';
import { storageService, isSheetSyncReady } from './services/storage';
import { googleSheetsApi } from './services/googleSheetsApi';
import { supabaseDbApi } from './services/supabaseDbApi';
import { syncTrackingPackages } from './services/carrierTrackingApi';
import { APP_MODULES } from './data/initialData';
import { getEffectivePermissions } from './utils/permissions';
import { evaluateOrderVariations } from './utils/skuComparison';

import Header from './components/Header';
import Sidebar from './components/Sidebar';
import LoginPage from './components/LoginPage';
import WorkflowGuideBar from './components/WorkflowGuideBar';
import SkuDrawerModal from './components/SkuDrawerModal';
import OrderFormModal from './components/OrderFormModal';
import ExcelUploadModal from './components/ExcelUploadModal';
import FulfillmentDrawerModal from './components/FulfillmentDrawerModal';
import FulfillmentUploadModal from './components/FulfillmentUploadModal';
import PenaltyDrawerModal from './components/PenaltyDrawerModal';
import PenaltyUploadModal from './components/PenaltyUploadModal';
import TrackingDrawerModal from './components/TrackingDrawerModal';
import TrackingUploadModal from './components/TrackingUploadModal';
import ReturnsDrawerModal from './components/ReturnsDrawerModal';
import ReturnsUploadModal from './components/ReturnsUploadModal';
import PhysicalReturnModal from './components/PhysicalReturnModal';
import PhysicalReturnUploadModal from './components/PhysicalReturnUploadModal';

import DashboardView from './views/DashboardView';
import SkuMasterView from './views/SkuMasterView';
import OrdersView from './views/OrdersView';
import OrderFulfillmentView from './views/OrderFulfillmentView';
import PenaltyCalculationView from './views/PenaltyCalculationView';
import TrackingView from './views/TrackingView';
import ReturnsView from './views/ReturnsView';
import PhysicalReturnsView from './views/PhysicalReturnsView';
import DropdownManagerView from './views/DropdownManagerView';
import CustomFieldsView from './views/CustomFieldsView';
import TeamPermissionsView from './views/TeamPermissionsView';
import UpcomingModuleView from './views/UpcomingModuleView';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState({});

  const [mirSkus, setMirSkus] = useState([]);
  const [portalListings, setPortalListings] = useState([]);
  const [skus, setSkus] = useState([]);
  const [orders, setOrders] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [dropdowns, setDropdowns] = useState({});
  const [portalSettings, setPortalSettings] = useState({});
  const [customFields, setCustomFields] = useState([]);
  const [sheetConfig, setSheetConfig] = useState({});
  const [trackingApiConfig, setTrackingApiConfig] = useState({});
  const [importTemplates, setImportTemplates] = useState({});
  const [branding, setBranding] = useState(() => storageService.getBranding());
  const [theme, setTheme] = useState(() => storageService.getTheme());

  const [activeTab, setActiveTab] = useState('order_booking');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);
  const [isPullingSheet, setIsPullingSheet] = useState(false);
  const [isSyncingTrackingApi, setIsSyncingTrackingApi] = useState(false);
  const [orderImportSeq, setOrderImportSeq] = useState(0);

  // Drawers / Modals
  const [skuDrawerState, setSkuDrawerState] = useState({
    open: false,
    mode: 'mir',
    mir: null,
    listing: null
  });

  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);

  const [isFulfillmentModalOpen, setIsFulfillmentModalOpen] = useState(false);
  const [editingFulfillmentOrder, setEditingFulfillmentOrder] = useState(null);
  const [isFulfillmentUploadOpen, setIsFulfillmentUploadOpen] = useState(false);

  const [isPenaltyModalOpen, setIsPenaltyModalOpen] = useState(false);
  const [editingPenaltyOrder, setEditingPenaltyOrder] = useState(null);
  const [isPenaltyUploadOpen, setIsPenaltyUploadOpen] = useState(false);

  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
  const [editingTrackingOrder, setEditingTrackingOrder] = useState(null);
  const [isTrackingUploadOpen, setIsTrackingUploadOpen] = useState(false);

  const [returnsDrawerState, setReturnsDrawerState] = useState({
    open: false,
    entry: null,
    poOrder: null
  });
  const [isReturnsUploadOpen, setIsReturnsUploadOpen] = useState(false);

  const [physicalQcDrawerEntry, setPhysicalQcDrawerEntry] = useState(null);
  const [isPhysicalUploadOpen, setIsPhysicalUploadOpen] = useState(false);

  const [uploadModalState, setUploadModalState] = useState({ open: false, mode: 'orders' });

  const refreshSkuState = () => {
    setMirSkus(storageService.getMirSkus());
    setPortalListings(storageService.getPortalListings());
    setSkus(storageService.getSkus());
  };

  useEffect(() => {
    let mounted = true;
    storageService.clearLegacyLocalOperationalStores();
    setUsers(storageService.getUsers());
    setRoles(storageService.getRoles());
    refreshSkuState();
    setOrders(storageService.getOrders());
    setReturnsList(storageService.getReturns());
    setDropdowns(storageService.getDropdowns());
    setPortalSettings(storageService.getPortalSettings());
    setCustomFields(storageService.getCustomFields());
    setSheetConfig(storageService.getSheetConfig());
    setTrackingApiConfig(storageService.getTrackingApiConfig());
    setImportTemplates(storageService.getImportTemplates());
    setBranding(storageService.getBranding());
    setCurrentUser(storageService.getCurrentUser());

    (async () => {
      const cfg = await storageService.hydrateSheetConfigFromServer();
      if (!mounted) return;
      setSheetConfig(cfg);
      if (isSheetSyncReady(cfg)) {
        setIsPullingSheet(true);
        try {
          await storageService.pullAllFromGoogleSheet();
          if (!mounted) return;
          refreshSkuState();
          setOrders(storageService.getOrders());
          setReturnsList(storageService.getReturns());
          setDropdowns(storageService.getDropdowns());
          setPortalSettings(storageService.getPortalSettings());
          setCustomFields(storageService.getCustomFields());
          setRoles(storageService.getRoles());
          setUsers(storageService.getUsers());
          setBranding(storageService.getBranding());
          setSheetConfig(storageService.getSheetConfig());
        } catch (err) {
          console.error('Auto-pull from Google Sheet failed:', err);
          if (mounted) {
            setSheetConfig(storageService.saveSheetConfig({ lastSyncError: err.message }));
          }
        } finally {
          if (mounted) setIsPullingSheet(false);
        }
      }
    })();

    const unsubscribe = storageService.subscribeSheetSync(({ sheetConfig: nextCfg, isAutoSyncing: autoBusy }) => {
      setSheetConfig(nextCfg);
      setIsAutoSyncing(autoBusy);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Global search filters for Orders and SKUs
  const searchedOrders = useMemo(() => {
    if (!globalSearch.trim()) return orders;
    const q = globalSearch.toLowerCase();
    return orders.filter(o =>
      o.poNumber?.toLowerCase().includes(q) ||
      o.soNumber?.toLowerCase().includes(q) ||
      o.internalSku?.toLowerCase().includes(q) ||
      o.portalName?.toLowerCase().includes(q) ||
      o.orderMonth?.toLowerCase().includes(q) ||
      o.zipCode?.toLowerCase().includes(q) ||
      o.forwardTrackingId?.toLowerCase().includes(q)
    );
  }, [orders, globalSearch]);

  const searchedMirSkus = useMemo(() => {
    if (!globalSearch.trim()) return mirSkus;
    const q = globalSearch.toLowerCase();
    return mirSkus.filter(m =>
      m.mirSkuCode?.toLowerCase().includes(q) ||
      m.baseProductCode?.toLowerCase().includes(q) ||
      m.skuDescription?.toLowerCase().includes(q) ||
      portalListings.some(
        l =>
          l.mirSkuCode?.toLowerCase() === m.mirSkuCode?.toLowerCase() &&
          (l.apolloSkuCode?.toLowerCase().includes(q) || l.portalName?.toLowerCase().includes(q))
      )
    );
  }, [mirSkus, portalListings, globalSearch]);

  const searchedPortalListings = useMemo(() => {
    if (!globalSearch.trim()) return portalListings;
    const q = globalSearch.toLowerCase();
    return portalListings.filter(l =>
      l.mirSkuCode?.toLowerCase().includes(q) ||
      l.apolloSkuCode?.toLowerCase().includes(q) ||
      l.portalName?.toLowerCase().includes(q)
    );
  }, [portalListings, globalSearch]);

  const searchedSkus = useMemo(() => {
    if (!globalSearch.trim()) return skus;
    const q = globalSearch.toLowerCase();
    return skus.filter(s =>
      s.mirSkuCode?.toLowerCase().includes(q) ||
      s.baseProductCode?.toLowerCase().includes(q) ||
      s.internalSkuCode?.toLowerCase().includes(q) ||
      s.skuDescription?.toLowerCase().includes(q) ||
      s.portalName?.toLowerCase().includes(q)
    );
  }, [skus, globalSearch]);

  const searchedReturns = useMemo(() => {
    if (!globalSearch.trim()) return returnsList;
    const q = globalSearch.toLowerCase();
    return returnsList.filter(r =>
      r.poNumber?.toLowerCase().includes(q) ||
      r.soNumber?.toLowerCase().includes(q) ||
      r.rtvNumber?.toLowerCase().includes(q) ||
      r.internalSku?.toLowerCase().includes(q) ||
      r.portalName?.toLowerCase().includes(q) ||
      r.comments?.toLowerCase().includes(q)
    );
  }, [returnsList, globalSearch]);

  const counts = useMemo(() => {
    const variations = orders.filter(o => evaluateOrderVariations(o, skus).hasVariation).length;
    const returnsAlerts = returnsList.filter(
      r => r.entryType === 'Regular Merchandise' || r.isOverReturn
    ).length;
    const pendingWhQc = returnsList.filter(
      r =>
        r.returned === 'Yes' &&
        (r.physicalStatus === 'Awaiting Receipt' || r.physicalStatus === 'Received - Pending QC')
    ).length;
    return {
      skus: mirSkus.length,
      orders: orders.length,
      variations,
      returns: returnsList.length,
      returnsAlerts,
      pendingWhQc
    };
  }, [mirSkus, skus, orders, returnsList]);

  // Auth handlers
  const handleLogin = (user) => {
    setCurrentUser(user);
    storageService.setCurrentUser(user);
  };

  const handleLogout = () => {
    setCurrentUser(null);
  };

  const handleSwitchUser = (user) => {
    setCurrentUser(user);
    storageService.setCurrentUser(user);
  };

  // 2-Level SKU Master handlers
  const handleSaveMirSku = (mirData, inlineListings = []) => {
    if (skuDrawerState.mir) {
      storageService.updateMirSku(skuDrawerState.mir.id, mirData);
    } else {
      storageService.addMirSku(mirData);
    }

    const mirCode = String(mirData.mirSkuCode || '').trim();
    if (mirCode) {
      const otherListings = storageService.getPortalListings().filter(
        l => String(l.mirSkuCode || '').trim().toLowerCase() !== mirCode.toLowerCase()
      );
      const validInline = inlineListings
        .filter(l => String(l.apolloSkuCode || '').trim() !== '')
        .map(l => ({
          ...l,
          mirSkuCode: mirCode,
          updatedAt: new Date().toISOString()
        }));
      storageService.savePortalListings([...validInline, ...otherListings]);
    }

    refreshSkuState();
    setSheetConfig(storageService.getSheetConfig());
    setSkuDrawerState({ open: false, mode: 'mir', mir: null, listing: null });
  };

  const handleSavePortalListing = (listingData) => {
    if (skuDrawerState.listing) {
      storageService.updatePortalListing(skuDrawerState.listing.id, listingData);
    } else {
      storageService.addPortalListing(listingData);
    }
    refreshSkuState();
    setSheetConfig(storageService.getSheetConfig());
    setSkuDrawerState({ open: false, mode: 'listing', mir: null, listing: null });
  };

  const handleDeleteMirSku = (mirId) => {
    if (!window.confirm('Delete this MIR SKU and its linked Portal Apollo listings?')) return;
    storageService.deleteMirSku(mirId);
    refreshSkuState();
  };

  const handleDeletePortalListing = (listingId) => {
    if (!window.confirm('Delete this Portal Apollo listing?')) return;
    storageService.deletePortalListing(listingId);
    refreshSkuState();
  };

  const handleBulkImportSkus = (list, updateExisting) => {
    const res = storageService.bulkUpsertSkus(list, updateExisting);
    refreshSkuState();
    alert(`SKU Master import complete: ${res.addedCount} added, ${res.updatedCount} updated, ${res.skippedCount} skipped.`);
  };

  // Order Booking handlers
  const handleSaveOrder = (orderData) => {
    if (editingOrder) {
      storageService.updateOrder(editingOrder.id, orderData);
    } else {
      storageService.addOrder(orderData);
    }
    setOrders(storageService.getOrders());
    setReturnsList(storageService.getReturns());
    setSheetConfig(storageService.getSheetConfig());
    setIsOrderModalOpen(false);
    setEditingOrder(null);
  };

  const handleDeleteOrder = (orderId) => {
    if (!window.confirm('Delete this booked order?')) return;
    storageService.deleteOrder(orderId);
    setOrders(storageService.getOrders());
    setReturnsList(storageService.getReturns());
  };

  const handleBulkImportOrders = (groupedOrders) => {
    const res = storageService.bulkImportOrders(groupedOrders);
    setOrders(storageService.getOrders());
    setReturnsList(storageService.getReturns());
    setGlobalSearch('');
    setOrderImportSeq(n => n + 1);
    alert(`Order Booking import complete: ${res.addedCount} new POs added, ${res.skippedCount} duplicate/empty rows skipped.`);
  };

  // Dropdown, Custom Fields, Roles & Users handlers
  const handleSaveDropdowns = (updated) => {
    storageService.saveDropdowns(updated);
    setDropdowns(storageService.getDropdowns());
  };

  const handleAddCustomField = (field) => {
    storageService.addCustomField(field);
    setCustomFields(storageService.getCustomFields());
  };

  const handleDeleteCustomField = (id) => {
    storageService.deleteCustomField(id);
    setCustomFields(storageService.getCustomFields());
  };

  const handleUpdateRolePermission = (roleId, moduleKey, action, value) => {
    storageService.updateRolePermission(roleId, moduleKey, action, value);
    setRoles({ ...storageService.getRoles() });
  };

  const handleUpdateUser = (userId, patch) => {
    storageService.updateUser(userId, patch);
    const updatedUsers = storageService.getUsers();
    setUsers(updatedUsers);
    if (currentUser?.id === userId) {
      const updatedCurrent = updatedUsers.find(u => u.id === userId);
      if (updatedCurrent) setCurrentUser(updatedCurrent);
    }
  };

  const handleAddUser = (userObj) => {
    storageService.addUser(userObj);
    setUsers(storageService.getUsers());
  };

  // Google Sheet handlers
  const handleSaveSheetConfig = (cfg) => {
    storageService.saveSheetConfig(cfg);
    setSheetConfig(storageService.getSheetConfig());
  };

  const handleSyncSheet = async () => {
    setIsSyncing(true);
    try {
      await storageService.syncAllToGoogleSheet();
      setSheetConfig(storageService.getSheetConfig());
    } catch (err) {
      alert(`Google Sheet sync failed: ${err.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullFromSheet = async () => {
    setIsPullingSheet(true);
    try {
      await storageService.pullAllFromGoogleSheet();
      refreshSkuState();
      setOrders(storageService.getOrders());
      setReturnsList(storageService.getReturns());
      setDropdowns(storageService.getDropdowns());
      setPortalSettings(storageService.getPortalSettings());
      setCustomFields(storageService.getCustomFields());
      setRoles(storageService.getRoles());
      setUsers(storageService.getUsers());
      setBranding(storageService.getBranding());
      setSheetConfig(storageService.getSheetConfig());
    } catch (err) {
      alert(`Failed to pull live data from Google Sheet: ${err.message}`);
    } finally {
      setIsPullingSheet(false);
    }
  };

  const handleClearAllTransactions = async () => {
    if (
      !window.confirm(
        'Delete ALL Orders, Fulfillment, Penalty, Tracking, and Returns transactions from the live Google Sheet? (SKU Master, Dropdowns, Portal Rules & Users will be kept.)'
      )
    ) {
      return;
    }
    setIsSyncing(true);
    try {
      await storageService.clearAllTransactions({ syncRemote: true });
      setOrders([]);
      setReturnsList([]);
      setSheetConfig(storageService.getSheetConfig());
      alert('All transactions deleted from the live Google Sheet. SKU Master and settings remain intact.');
    } catch (err) {
      alert(`Failed to clear transactions in Google Sheet: ${err.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveTemplate = (key, mapping) => {
    storageService.saveImportTemplate(key, mapping);
    setImportTemplates({ ...storageService.getImportTemplates() });
  };

  const handleSaveBranding = (nextBranding) => {
    const saved = storageService.saveBranding(nextBranding);
    setBranding(saved);
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    storageService.saveTheme(next);
    setTheme(next);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
  };

  if (!currentUser) {
    return (
      <LoginPage
        onLogin={handleLogin}
        users={users}
        roles={roles}
        sheetConfig={sheetConfig}
        branding={branding}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  const activeModuleMeta = APP_MODULES.find(m => m.key === activeTab);
  const pageTitle = activeTab === 'dashboard' ? 'Overview' : activeModuleMeta?.label || 'Workspace';

  const portalList = dropdowns?.portalName?.options || [];

  const skuPerms = getEffectivePermissions(currentUser, roles, 'sku_master');
  const orderPerms = getEffectivePermissions(currentUser, roles, 'order_booking');
  const fulfillmentPerms = getEffectivePermissions(currentUser, roles, 'order_fulfillment');
  const penaltyPerms = getEffectivePermissions(currentUser, roles, 'penalty_calc');
  const trackingPerms = getEffectivePermissions(currentUser, roles, 'delivery_tracking');
  const returnsPerms = getEffectivePermissions(currentUser, roles, 'order_returns');
  const physicalReturnsPerms = getEffectivePermissions(currentUser, roles, 'physical_returns');

  const handleSavePortalSettings = (nextSettings) => {
    storageService.savePortalSettings(nextSettings);
    setPortalSettings(storageService.getPortalSettings());
    setOrders(storageService.getOrders());
  };

  const handleSaveFulfillment = (orderId, patch) => {
    storageService.updateOrder(orderId, patch);
    setOrders(storageService.getOrders());
    setIsFulfillmentModalOpen(false);
    setEditingFulfillmentOrder(null);
  };

  const handleApplyFulfillmentUpload = (updates, targetPortal) => {
    const res = storageService.applyFulfillmentUpdates(updates, targetPortal);
    setOrders(storageService.getOrders());
    alert(`Fulfillment VLOOKUP sync complete: ${res.updatedOrdersCount} POs updated.`);
  };

  const handleSavePenalty = (orderId, patch) => {
    storageService.updateOrder(orderId, patch);
    setOrders(storageService.getOrders());
    setIsPenaltyModalOpen(false);
    setEditingPenaltyOrder(null);
  };

  const handleApplyPenaltyUpload = (updates, targetPortal) => {
    const res = storageService.applyPenaltyFileUpdates(updates, targetPortal);
    setOrders(storageService.getOrders());
    alert(`Platform penalty import complete: ${res.updatedCount} POs matched and updated.`);
  };

  const handleSaveTracking = (orderId, patch) => {
    storageService.updateOrder(orderId, patch);
    setOrders(storageService.getOrders());
    setIsTrackingModalOpen(false);
    setEditingTrackingOrder(null);
  };

  const handleApplyTrackingUpload = (updates, targetPortal) => {
    const res = storageService.applyTrackingUpload(updates, targetPortal);
    setOrders(storageService.getOrders());
    alert(`Forward tracking import complete: ${res.updatedCount} orders updated.`);
  };

  const handleSyncActiveShipments = async (targetOrders) => {
    const activePkgs = [];
    targetOrders.forEach(o => {
      (o.trackingPackages || []).forEach(pkg => {
        if (pkg.trackingId && String(pkg.status || '').toLowerCase() !== 'delivered') {
          activePkgs.push(pkg);
        }
      });
    });

    if (activePkgs.length === 0) {
      alert('No non-delivered Tracking IDs found in the current view to sync.');
      return;
    }

    setIsSyncingTrackingApi(true);
    try {
      const apiRes = await syncTrackingPackages(activePkgs, trackingApiConfig, sheetConfig);
      const saved = storageService.applyApiTrackingResults(apiRes.results);
      setOrders(storageService.getOrders());
      const skippedLine = saved.skippedManualCount
        ? `\n• ${saved.skippedManualCount} non-API freight/LTL shipment(s) skipped (${saved.skippedCarriers.join(', ')} — use the Track ↗ link on those rows)`
        : '';
      const errSummary = saved.errors?.length
        ? `\n\nCarrier Lookup Warnings (${saved.errors.length}):\n${saved.errors.slice(0, 8).join('\n')}`
        : '';
      alert(
        `Carrier API Sync:\n• ${saved.syncedPackagesCount} UPS / FedEx tracking ID(s) updated${skippedLine}${errSummary}`
      );
    } catch (err) {
      alert(`Tracking API sync failed: ${err.message}`);
    } finally {
      setIsSyncingTrackingApi(false);
    }
  };

  const handleSyncSinglePackage = async (pkgs) => {
    const apiRes = await syncTrackingPackages(pkgs, trackingApiConfig, sheetConfig);
    return apiRes.results;
  };

  const handleSaveTrackingApiConfig = (cfg) => {
    storageService.saveTrackingApiConfig(cfg);
    setTrackingApiConfig(storageService.getTrackingApiConfig());
  };

  // Order Returns & Cancellations handlers (Module 5)
  const handleSaveReturnEntries = (entriesList) => {
    storageService.addReturnEntries(entriesList);
    setReturnsList(storageService.getReturns());
    setReturnsDrawerState({ open: false, entry: null, poOrder: null });
  };

  const handleUpdateReturnEntry = (returnId, patch) => {
    storageService.updateReturnEntry(returnId, patch);
    setReturnsList(storageService.getReturns());
    setReturnsDrawerState({ open: false, entry: null, poOrder: null });
  };

  const handleDeleteReturnEntry = (returnId) => {
    if (!window.confirm('Delete this return / cancellation entry?')) return;
    storageService.deleteReturnEntry(returnId);
    setReturnsList(storageService.getReturns());
  };

  const handleApplyReturnsUpload = (rowsList, targetPortal, sourceChannel) => {
    const res = storageService.applyReturnsUpload(rowsList, targetPortal, sourceChannel);
    setReturnsList(storageService.getReturns());
    alert(
      `Returns / RTV upload complete:\n• ${res.addedCount} total lines imported\n• ${res.matchedCount} matched to Booked POs\n• ${res.regularMerchandiseCount} booked under Regular Merchandise (for Claims)${
        res.overReturnCount > 0 ? `\n• ${res.overReturnCount} Over-Return (> PO Qty) alert(s) flagged` : ''
      }`
    );
  };

  const handleReconcileUnmatchedReturns = () => {
    const res = storageService.reconcileReturnsWithOrders();
    setReturnsList(storageService.getReturns());
    alert(
      res.linkedCount > 0
        ? `Re-Match complete: ${res.linkedCount} Regular Merchandise item(s) matched and linked to booked POs.`
        : 'All unmatched Regular Merchandise items were checked — no newly booked matching POs found yet.'
    );
  };

  const handleQuickUpdateClaimStatus = (returnId, nextStatus) => {
    storageService.updateReturnEntry(returnId, {
      claimStatus: nextStatus,
      claimStatusManual: true
    });
    setReturnsList(storageService.getReturns());
  };

  const handleSavePhysicalQc = (returnId, qcPatch) => {
    storageService.updatePhysicalInspection(returnId, qcPatch);
    setReturnsList(storageService.getReturns());
    setPhysicalQcDrawerEntry(null);
  };

  const handleApplyPhysicalQcUpload = (rowsList, targetWh) => {
    const res = storageService.applyPhysicalReturnQcUpload(rowsList, targetWh);
    setReturnsList(storageService.getReturns());
    alert(
      `WH Physical QC upload complete:\n• ${res.updatedCount} return line(s) inspected & updated\n• ${res.claimTriggeredCount} routed to "Ready for Claim"`
    );
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 font-sans text-slate-900">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        counts={counts}
        currentUser={currentUser}
        roles={roles}
        onLogout={handleLogout}
        branding={branding}
      />

      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        <Header
          currentUser={currentUser}
          roles={roles}
          onSwitchUser={handleSwitchUser}
          users={users}
          searchTerm={globalSearch}
          onSearchChange={setGlobalSearch}
          activeTabTitle={pageTitle}
          sheetConfig={sheetConfig}
          onSyncSheet={handleSyncSheet}
          onPullSheet={handlePullFromSheet}
          isSyncing={isSyncing || isAutoSyncing}
          isPulling={isPullingSheet}
          onOpenSheetSetup={() => setActiveTab('field_manager')}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />

        <main className="flex-1 overflow-y-auto p-5 lg:p-6">
          {typeof window !== 'undefined' && window.location?.hostname?.endsWith('github.io') && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <span>
                You opened the static GitHub Pages URL (<code className="font-mono">github.io</code>), which cannot run Cloud SQL <code className="font-mono">/api/db/*</code> routes. Use the live Vercel app instead:
              </span>
              <a
                href="https://mir-revenue-app.vercel.app"
                className="rounded-md bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-700"
              >
                Switch to Live App →
              </a>
            </div>
          )}
          {isPullingSheet && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800">
              <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              <span>
                {sheetConfig?.supabaseConnected
                  ? 'Fetching live records from Supabase Cloud SQL...'
                  : 'Fetching live records from Cloud / Google Sheet...'}
              </span>
            </div>
          )}
          {!isPullingSheet && sheetConfig?.lastSyncError && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
              <span>Cloud sync warning: {sheetConfig.lastSyncError}</span>
              <button
                type="button"
                onClick={handlePullFromSheet}
                className="rounded-md border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100"
              >
                Retry Pull
              </button>
            </div>
          )}
          <WorkflowGuideBar
            activeTab={activeTab}
            orders={orders}
            skus={skus}
            returnsList={returnsList}
            onNavigate={setActiveTab}
          />
          {activeTab === 'dashboard' && (
            <DashboardView
              skus={skus}
              orders={orders}
              returnsList={returnsList}
              sheetConfig={sheetConfig}
              currentUser={currentUser}
              onNavigate={setActiveTab}
              onEditOrder={(order) => {
                setEditingOrder(order);
                setIsOrderModalOpen(true);
              }}
            />
          )}

          {activeTab === 'sku_master' && (
            <SkuMasterView
              mirSkus={searchedMirSkus}
              portalListings={searchedPortalListings}
              joinedSkus={searchedSkus}
              dropdowns={dropdowns}
              customFields={customFields}
              currentUser={currentUser}
              roles={roles}
              onAddMirSku={() =>
                setSkuDrawerState({ open: true, mode: 'mir', mir: null, listing: null })
              }
              onEditMirSku={(mir) =>
                setSkuDrawerState({ open: true, mode: 'mir', mir, listing: null })
              }
              onDeleteMirSku={handleDeleteMirSku}
              onAddListing={(mir) =>
                setSkuDrawerState({ open: true, mode: 'listing', mir, listing: null })
              }
              onEditListing={(lst) =>
                setSkuDrawerState({ open: true, mode: 'listing', mir: null, listing: lst })
              }
              onDeleteListing={handleDeletePortalListing}
              onOpenBulkUpload={() => setUploadModalState({ open: true, mode: 'skus' })}
              onDownloadSampleCsv={() => storageService.downloadSkuSampleCsv()}
              onExportSkus={(list) => storageService.exportSkusToExcel(list)}
              hasGlobalSearch={Boolean(globalSearch.trim())}
              onResetGlobalSearch={() => setGlobalSearch('')}
            />
          )}

          {activeTab === 'order_booking' && (
            <OrdersView
              orders={searchedOrders}
              skus={skus}
              dropdowns={dropdowns}
              customFields={customFields}
              currentUser={currentUser}
              roles={roles}
              resetFiltersKey={orderImportSeq}
              onAddOrder={() => {
                setEditingOrder(null);
                setIsOrderModalOpen(true);
              }}
              onEditOrder={(order) => {
                setEditingOrder(order);
                setIsOrderModalOpen(true);
              }}
              onDeleteOrder={handleDeleteOrder}
              onOpenBulkUpload={() => setUploadModalState({ open: true, mode: 'orders' })}
              onExportOrders={(list) => storageService.exportOrdersToExcel(list)}
              hasGlobalSearch={Boolean(globalSearch.trim())}
              onResetGlobalSearch={() => setGlobalSearch('')}
            />
          )}

          {activeTab === 'order_fulfillment' && (
            <OrderFulfillmentView
              orders={searchedOrders}
              dropdowns={dropdowns}
              portalSettings={portalSettings}
              onSavePortalSettings={handleSavePortalSettings}
              currentUser={currentUser}
              roles={roles}
              onEditFulfillment={(order) => {
                setEditingFulfillmentOrder(order);
                setIsFulfillmentModalOpen(true);
              }}
              onOpenUpload={() => setIsFulfillmentUploadOpen(true)}
              onExportOrders={(list) => storageService.exportOrdersToExcel(list)}
              hasGlobalSearch={Boolean(globalSearch.trim())}
              onResetGlobalSearch={() => setGlobalSearch('')}
            />
          )}

          {activeTab === 'penalty_calc' && (
            <PenaltyCalculationView
              orders={searchedOrders}
              dropdowns={dropdowns}
              currentUser={currentUser}
              roles={roles}
              onEditPenalty={(order) => {
                setEditingPenaltyOrder(order);
                setIsPenaltyModalOpen(true);
              }}
              onOpenPenaltyUpload={() => setIsPenaltyUploadOpen(true)}
              onExportPenalties={(list) => storageService.exportPenaltiesToExcel(list)}
              hasGlobalSearch={Boolean(globalSearch.trim())}
              onResetGlobalSearch={() => setGlobalSearch('')}
            />
          )}

          {activeTab === 'delivery_tracking' && (
            <TrackingView
              orders={searchedOrders}
              dropdowns={dropdowns}
              trackingApiConfig={trackingApiConfig}
              onSaveTrackingApiConfig={handleSaveTrackingApiConfig}
              currentUser={currentUser}
              roles={roles}
              onEditTracking={(order) => {
                setEditingTrackingOrder(order);
                setIsTrackingModalOpen(true);
              }}
              onOpenTrackingUpload={() => setIsTrackingUploadOpen(true)}
              onSyncActiveShipments={handleSyncActiveShipments}
              onExportTracking={(list) => storageService.exportTrackingToExcel(list)}
              isSyncingApi={isSyncingTrackingApi}
              hasGlobalSearch={Boolean(globalSearch.trim())}
              onResetGlobalSearch={() => setGlobalSearch('')}
            />
          )}

          {activeTab === 'order_returns' && (
            <ReturnsView
              returns={searchedReturns}
              orders={orders}
              dropdowns={dropdowns}
              currentUser={currentUser}
              roles={roles}
              onAddReturn={() => setReturnsDrawerState({ open: true, entry: null, poOrder: null })}
              onAddReturnForPo={(poOrder) => setReturnsDrawerState({ open: true, entry: null, poOrder })}
              onEditReturn={(entry) => setReturnsDrawerState({ open: true, entry, poOrder: null })}
              onDeleteReturn={handleDeleteReturnEntry}
              onQuickUpdateClaimStatus={handleQuickUpdateClaimStatus}
              onOpenPhysicalQc={(entry) => setPhysicalQcDrawerEntry(entry)}
              onOpenReturnsUpload={() => setIsReturnsUploadOpen(true)}
              onDownloadSampleCsv={() => storageService.downloadReturnsSampleCsv()}
              onExportReturns={(list) => storageService.exportReturnsToExcel(list)}
              onReconcileUnmatched={handleReconcileUnmatchedReturns}
              hasGlobalSearch={Boolean(globalSearch.trim())}
              onResetGlobalSearch={() => setGlobalSearch('')}
            />
          )}

          {activeTab === 'physical_returns' && (
            <PhysicalReturnsView
              returns={searchedReturns}
              dropdowns={dropdowns}
              currentUser={currentUser}
              roles={roles}
              onInspectPhysicalReturn={(entry) => setPhysicalQcDrawerEntry(entry)}
              onQuickUpdateClaimStatus={handleQuickUpdateClaimStatus}
              onOpenPhysicalUpload={() => setIsPhysicalUploadOpen(true)}
              onDownloadSampleCsv={() => storageService.downloadPhysicalReturnsSampleCsv()}
              onExportPhysicalReturns={(list) => storageService.exportPhysicalReturnsToExcel(list)}
              hasGlobalSearch={Boolean(globalSearch.trim())}
              onResetGlobalSearch={() => setGlobalSearch('')}
            />
          )}

          {activeTab === 'dropdown_manager' && (
            <DropdownManagerView
              dropdowns={dropdowns}
              onSaveDropdowns={handleSaveDropdowns}
              portalSettings={portalSettings}
              onSavePortalSettings={handleSavePortalSettings}
              currentUser={currentUser}
              roles={roles}
            />
          )}

          {activeTab === 'field_manager' && (
            <CustomFieldsView
              customFields={customFields}
              onAddCustomField={handleAddCustomField}
              onDeleteCustomField={handleDeleteCustomField}
              sheetConfig={sheetConfig}
              onSaveSheetConfig={handleSaveSheetConfig}
              onSaveServerSheetCredentials={(payload) => storageService.saveServerSheetCredentials(payload)}
              onSaveServerDbCredentials={(payload) => storageService.saveServerDbCredentials(payload)}
              onMigrateSheetToDb={async () => {
                const res = await storageService.migrateSheetToSupabase();
                setSheetConfig(storageService.getSheetConfig());
                return res;
              }}
              onTestPing={(url, mode) =>
                mode === 'supabase_sql'
                  ? supabaseDbApi.ping()
                  : mode === 'apps_script'
                  ? googleSheetsApi.ping(url)
                  : googleSheetsApi.pingServiceAccount()
              }
              onPushAllToSheet={() => storageService.syncAllToGoogleSheet()}
              onPullFromSheet={handlePullFromSheet}
              onClearTransactions={handleClearAllTransactions}
              onClearAllRecords={() => {
                if (!window.confirm('Clear all SKU Master, Order Booking, Fulfillment, Penalty, Tracking, and Returns records for clean testing? (Masters, Dropdowns, Users & API settings are preserved.)')) return;
                storageService.clearAllOperationalRecords();
                refreshSkuState();
                setOrders(storageService.getOrders());
                setReturnsList(storageService.getReturns());
                alert('All operational records cleared. Workspace is ready for clean testing.');
              }}
              branding={branding}
              onSaveBranding={handleSaveBranding}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              currentUser={currentUser}
              roles={roles}
            />
          )}

          {activeTab === 'team_permissions' && (
            <TeamPermissionsView
              users={users}
              roles={roles}
              currentUser={currentUser}
              onUpdateRolePermission={handleUpdateRolePermission}
              onUpdateUser={handleUpdateUser}
              onAddUser={handleAddUser}
              sheetConfig={sheetConfig}
            />
          )}

          {activeModuleMeta && activeModuleMeta.active === false && (
            <UpcomingModuleView
              moduleInfo={activeModuleMeta}
              onBackToOrders={() => setActiveTab('order_booking')}
            />
          )}
        </main>
      </div>

      <SkuDrawerModal
        isOpen={skuDrawerState.open}
        mode={skuDrawerState.mode}
        onClose={() => setSkuDrawerState({ open: false, mode: 'mir', mir: null, listing: null })}
        onSaveMir={handleSaveMirSku}
        onSaveListing={handleSavePortalListing}
        initialMir={skuDrawerState.mir}
        initialListing={skuDrawerState.listing}
        mirSkus={mirSkus}
        portalListings={portalListings}
        dropdowns={dropdowns}
        customFields={customFields}
        canEdit={
          skuDrawerState.mir || skuDrawerState.listing
            ? skuPerms.update
            : skuPerms.create
        }
      />

      <OrderFormModal
        isOpen={isOrderModalOpen}
        onClose={() => {
          setIsOrderModalOpen(false);
          setEditingOrder(null);
        }}
        onSave={handleSaveOrder}
        initialOrder={editingOrder}
        skus={skus}
        dropdowns={dropdowns}
        portalSettings={portalSettings}
        customFields={customFields}
        canEdit={editingOrder ? orderPerms.update : orderPerms.create}
      />

      <ExcelUploadModal
        isOpen={uploadModalState.open}
        onClose={() => setUploadModalState(prev => ({ ...prev, open: false }))}
        mode={uploadModalState.mode}
        portals={portalList}
        skus={skus}
        existingOrders={orders}
        portalSettings={portalSettings}
        savedTemplates={importTemplates}
        onSaveTemplate={handleSaveTemplate}
        onDownloadSkuSampleCsv={() => storageService.downloadSkuSampleCsv()}
        onImportOrders={handleBulkImportOrders}
        onImportSkus={handleBulkImportSkus}
      />

      <FulfillmentDrawerModal
        isOpen={isFulfillmentModalOpen}
        onClose={() => {
          setIsFulfillmentModalOpen(false);
          setEditingFulfillmentOrder(null);
        }}
        onSave={handleSaveFulfillment}
        initialOrder={editingFulfillmentOrder}
        dropdowns={dropdowns}
        portalSettings={portalSettings}
        canEdit={fulfillmentPerms.update}
      />

      <FulfillmentUploadModal
        isOpen={isFulfillmentUploadOpen}
        onClose={() => setIsFulfillmentUploadOpen(false)}
        orders={orders}
        portals={portalList}
        portalSettings={portalSettings}
        onApplyUpdates={handleApplyFulfillmentUpload}
      />

      <PenaltyDrawerModal
        isOpen={isPenaltyModalOpen}
        onClose={() => {
          setIsPenaltyModalOpen(false);
          setEditingPenaltyOrder(null);
        }}
        onSave={handleSavePenalty}
        initialOrder={editingPenaltyOrder}
        canEdit={penaltyPerms.update}
      />

      <PenaltyUploadModal
        isOpen={isPenaltyUploadOpen}
        onClose={() => setIsPenaltyUploadOpen(false)}
        orders={orders}
        portals={portalList}
        onApplyPenaltyUpdates={handleApplyPenaltyUpload}
      />

      <TrackingDrawerModal
        isOpen={isTrackingModalOpen}
        onClose={() => {
          setIsTrackingModalOpen(false);
          setEditingTrackingOrder(null);
        }}
        onSave={handleSaveTracking}
        initialOrder={editingTrackingOrder}
        dropdowns={dropdowns}
        onSyncSinglePackage={handleSyncSinglePackage}
        canEdit={trackingPerms.update}
      />

      <TrackingUploadModal
        isOpen={isTrackingUploadOpen}
        onClose={() => setIsTrackingUploadOpen(false)}
        orders={orders}
        portals={portalList}
        onApplyTrackingUpload={handleApplyTrackingUpload}
      />

      <ReturnsDrawerModal
        isOpen={returnsDrawerState.open}
        onClose={() => setReturnsDrawerState({ open: false, entry: null, poOrder: null })}
        onSaveEntries={handleSaveReturnEntries}
        onUpdateEntry={handleUpdateReturnEntry}
        initialEntry={returnsDrawerState.entry}
        initialPoOrder={returnsDrawerState.poOrder}
        orders={orders}
        skus={skus}
        dropdowns={dropdowns}
        existingReturns={returnsList}
        canEdit={returnsDrawerState.entry ? returnsPerms.update : returnsPerms.create}
      />

      <ReturnsUploadModal
        isOpen={isReturnsUploadOpen}
        onClose={() => setIsReturnsUploadOpen(false)}
        orders={orders}
        portals={portalList}
        onApplyReturnsUpload={handleApplyReturnsUpload}
        onDownloadSampleCsv={() => storageService.downloadReturnsSampleCsv()}
      />

      <PhysicalReturnModal
        isOpen={Boolean(physicalQcDrawerEntry)}
        onClose={() => setPhysicalQcDrawerEntry(null)}
        onSaveQc={handleSavePhysicalQc}
        initialEntry={physicalQcDrawerEntry}
        dropdowns={dropdowns}
        canEdit={physicalReturnsPerms.update}
      />

      <PhysicalReturnUploadModal
        isOpen={isPhysicalUploadOpen}
        onClose={() => setIsPhysicalUploadOpen(false)}
        returns={returnsList}
        warehouses={dropdowns?.assignedToWh?.options || ['CA', 'NJ', 'TX', 'FL']}
        onApplyQcUpload={handleApplyPhysicalQcUpload}
        onDownloadSampleCsv={() => storageService.downloadPhysicalReturnsSampleCsv()}
      />
    </div>
  );
}
