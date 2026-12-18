// Complete 10-step workflow modules + Setup & Admin modules for CRUD permissions
export const APP_MODULES = [
  { key: 'sku_master', label: 'SKU Master', group: 'Masters & Setup', active: true },
  { key: 'order_booking', label: '1. Order Booking', group: 'Operations Flow', active: true },
  { key: 'order_fulfillment', label: '2. Order Fulfillment', group: 'Operations Flow', active: true },
  { key: 'penalty_calc', label: '3. Penalty Calculation', group: 'Operations Flow', active: true },
  { key: 'delivery_tracking', label: '4. Delivery Tracking', group: 'Operations Flow', active: true },
  { key: 'order_returns', label: '5. Order Returns & Cancellations', group: 'After-Sales', active: true },
  { key: 'physical_returns', label: '6. Physical Returns (WH)', group: 'After-Sales', active: true },
  { key: 'returns_claims', label: '7. Returns Claims & Status', group: 'After-Sales', active: false },
  { key: 'shipping_rates', label: '8. Shipping Rate Data', group: 'Finance & Margins', active: false },
  { key: 'payment_recon', label: '9. Payment Reconciliation', group: 'Finance & Margins', active: false },
  { key: 'margin_analysis', label: '10. Margin Analysis', group: 'Finance & Margins', active: false },
  { key: 'dropdown_manager', label: 'Dropdown Master', group: 'Masters & Setup', active: true },
  { key: 'field_manager', label: 'Schema & Google Sheet Sync', group: 'Masters & Setup', active: true },
  { key: 'team_permissions', label: 'Team & CRUD Permissions', group: 'Administration', active: true }
];

// Unified Dropdown Master Catalog (shared across all modules)
export const INITIAL_DROPDOWNS = {
  portalName: {
    key: 'portalName',
    label: 'Portal Name',
    options: [
      'The Home Depot (THD)',
      "Lowe's",
      'Wayfair',
      'Zoro',
      'Amazon US',
      'Shopify Store',
      'Walmart Marketplace',
      'HDQC',
      'Overstock / Beyond',
      'Etsy',
      'Target Plus',
      'eBay US',
      'Houzz'
    ]
  },
  skuType: {
    key: 'skuType',
    label: 'SKU Type',
    options: ['Sample', 'Actual', 'Pallet']
  },
  skuStatus: {
    key: 'skuStatus',
    label: 'SKU Status',
    options: ['Live', 'Discontinued', 'Discontinued with Stock']
  },
  uom: {
    key: 'uom',
    label: 'UOM',
    options: ['Sheet', 'Sq. ft']
  },
  assignedToWh: {
    key: 'assignedToWh',
    label: 'Assigned to (WH)',
    options: ['CA', 'NJ', 'TX', 'FL']
  },
  processedBy: {
    key: 'processedBy',
    label: 'Processed by',
    options: ['Alex Vance', 'Warehouse Desk A', 'Warehouse Desk B']
  },
  carrier: {
    key: 'carrier',
    label: 'Carrier',
    options: ['UPS Ground', 'UPS Freight', 'FedEx Ground', 'FedEx Freight', 'AAA Cooper', 'R+L Carriers']
  },
  returnReason: {
    key: 'returnReason',
    label: 'Return Reason',
    options: ['Customer Remorse', 'Damaged in Transit', 'Defective Item', 'Wrong Item Shipped', 'Cancelled Before Ship']
  }
};

export const INITIAL_PORTAL_SETTINGS = {
  'The Home Depot (THD)': { penaltyApplicable: true, penaltyPercent: 10, penaltyEffectiveDate: '', platformProcessingFee: 3.25 },
  "Lowe's": { penaltyApplicable: true, penaltyPercent: 10, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Wayfair': { penaltyApplicable: true, penaltyPercent: 10, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Zoro': { penaltyApplicable: false, penaltyPercent: 0, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Amazon US': { penaltyApplicable: true, penaltyPercent: 10, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Shopify Store': { penaltyApplicable: false, penaltyPercent: 0, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Walmart Marketplace': { penaltyApplicable: true, penaltyPercent: 10, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'HDQC': { penaltyApplicable: true, penaltyPercent: 10, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Overstock / Beyond': { penaltyApplicable: false, penaltyPercent: 0, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Etsy': { penaltyApplicable: false, penaltyPercent: 0, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Target Plus': { penaltyApplicable: true, penaltyPercent: 10, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'eBay US': { penaltyApplicable: false, penaltyPercent: 0, penaltyEffectiveDate: '', platformProcessingFee: 0 },
  'Houzz': { penaltyApplicable: false, penaltyPercent: 0, penaltyEffectiveDate: '', platformProcessingFee: 0 }
};

// Default Roles with full 14-module CRUD permissions
function buildFullPermissions(flag) {
  const perms = {};
  APP_MODULES.forEach(m => {
    perms[m.key] = { create: flag, read: flag, update: flag, delete: flag };
  });
  return perms;
}

export const DEFAULT_ROLES = {
  admin: {
    id: 'admin',
    name: 'Super Admin',
    description: 'Full Create, Read, Update, and Delete access across all modules and user configurations.',
    permissions: buildFullPermissions(true)
  },
  order_desk: {
    id: 'order_desk',
    name: 'Order Booking Desk',
    description: 'Books and uploads daily portal POs and manages SKU lookup.',
    permissions: {
      ...buildFullPermissions(false),
      sku_master: { create: false, read: true, update: false, delete: false },
      order_booking: { create: true, read: true, update: true, delete: false },
      order_returns: { create: true, read: true, update: true, delete: false },
      dropdown_manager: { create: false, read: true, update: false, delete: false }
    }
  },
  warehouse: {
    id: 'warehouse',
    name: 'Warehouse & Fulfillment',
    description: 'Updates fulfillment, tracking, and physical return warehouse receipts.',
    permissions: {
      ...buildFullPermissions(false),
      sku_master: { create: false, read: true, update: false, delete: false },
      order_booking: { create: false, read: true, update: false, delete: false },
      order_fulfillment: { create: true, read: true, update: true, delete: false },
      delivery_tracking: { create: true, read: true, update: true, delete: false },
      order_returns: { create: false, read: true, update: false, delete: false },
      physical_returns: { create: true, read: true, update: true, delete: false }
    }
  },
  finance: {
    id: 'finance',
    name: 'Finance & Reconciliation',
    description: 'Manages SKU pricing, penalties, shipping rates, payments, and margin analysis.',
    permissions: {
      ...buildFullPermissions(false),
      sku_master: { create: true, read: true, update: true, delete: false },
      order_booking: { create: false, read: true, update: true, delete: false },
      penalty_calc: { create: true, read: true, update: true, delete: false },
      order_returns: { create: true, read: true, update: true, delete: false },
      physical_returns: { create: false, read: true, update: false, delete: false },
      returns_claims: { create: true, read: true, update: true, delete: false },
      shipping_rates: { create: true, read: true, update: true, delete: false },
      payment_recon: { create: true, read: true, update: true, delete: false },
      margin_analysis: { create: false, read: true, update: false, delete: false }
    }
  },
  viewer: {
    id: 'viewer',
    name: 'Viewer / Auditor',
    description: 'Read-only access to operational and financial modules.',
    permissions: Object.fromEntries(
      APP_MODULES.map(m => [
        m.key,
        { create: false, read: m.key !== 'team_permissions', update: false, delete: false }
      ])
    )
  }
};

export const INITIAL_USERS = [
  {
    id: 'u-1',
    name: 'Mehul (Admin)',
    email: 'admin@mircommerce.com',
    password: 'password123',
    role: 'admin',
    title: 'Operations Director',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    modulePermissions: {}
  },
  {
    id: 'u-2',
    name: 'Priya Sharma',
    email: 'priya.orders@mircommerce.com',
    password: 'password123',
    role: 'order_desk',
    title: 'Order Booking Coordinator',
    avatar: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80',
    modulePermissions: {}
  },
  {
    id: 'u-3',
    name: 'Alex Vance',
    email: 'alex.wh@mircommerce.com',
    password: 'password123',
    role: 'warehouse',
    title: 'Warehouse Lead',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    modulePermissions: {}
  },
  {
    id: 'u-4',
    name: 'Sarah Jenkins',
    email: 'sarah.fin@mircommerce.com',
    password: 'password123',
    role: 'finance',
    title: 'Financial Reconciler',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    modulePermissions: {}
  },
  {
    id: 'u-5',
    name: 'David Ross',
    email: 'david.audit@mircommerce.com',
    password: 'password123',
    role: 'viewer',
    title: 'Compliance Auditor',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
    modulePermissions: {}
  }
];

export const INITIAL_CUSTOM_FIELDS = [
  {
    id: 'cf-1',
    key: 'landed_cost',
    label: 'Landed Cost (Optional Ref)',
    type: 'number',
    section: 'sku_master',
    defaultValue: '',
    required: false
  },
  {
    id: 'cf-2',
    key: 'buyer_zip',
    label: 'Destination ZIP',
    type: 'text',
    section: 'order_booking',
    defaultValue: '',
    required: false
  }
];

// Clean starter datasets (all records cleared for production & final testing)
export const INITIAL_MIR_SKUS = [];
export const INITIAL_PORTAL_LISTINGS = [];
export const INITIAL_SKUS = [];
export const INITIAL_ORDERS = [];
export const INITIAL_RETURNS = [];
