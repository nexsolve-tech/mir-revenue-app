# MIR Revenue & Multi-Portal E-Commerce Operations Hub

A customized, multi-user web application designed for US multi-channel e-commerce operations (The Home Depot, Lowe's, Wayfair, Zoro, Amazon, Walmart, and CommerceHub).

---

## Key Features

1. **Dedicated Navigation Tabs**:
   - **Operations Dashboard**: Real-time KPIs, portal volume distribution, carrier breakdowns, and CommerceHub close SLA warnings.
   - **Orders & POs**: Full master operations table with multi-filters (Portal, Warehouse, Month, Status) and 49-column data viewer.
   - **Delivery Tracking**: AWB tracking, status transitions (`In Transit`, `Delivered`, `Out for Delivery`, `Delayed`), and carrier filters (UPS, FedEx, AAA Cooper).
   - **Returns & RTV**: Reverse logistics tracking, RTV numbers, return reasons, extended return costs, and warehouse QC reports.
   - **Claims & Disputes**: Loss/damage claim management, approved vs. rejected amounts, and resolution action tracking.
   - **Payment Reconciliation**: Reconciles expected payment against Fulfilled/Disbursed (FB) amounts, Credit Memos, and missing fund detection.
   - **Dynamic Fields & Portals**: Admin can add new custom fields on the fly and manage the 13+ retail portals.
   - **Team & Permissions**: Interactive CRUD (Create, Read, Update, Delete) permission switchboard per role.

2. **UI & Layout**:
   - **Collapsible Left Sidebar**: Collapses to give maximum screen area to data tables and forms.
   - **Visible Logout Button**: Located at the bottom of the left sidebar.
   - **Top-Right User Profile**: Displays user avatar image, full name, and role.
   - **Instant Role Switcher**: Located in the top header for testing CRUD permissions across Super Admin, Warehouse/Operations, Finance, and Viewer roles.

3. **Dynamic Custom Field Builder (Admin)**:
   - Admin can add any custom column (Text, Number, Date, Dropdown).
   - Fields automatically appear in manual order entry forms, tables, and Excel exports.

4. **13 Connected US Portals**:
   - The Home Depot (THD), Lowe's, Wayfair, Zoro, Amazon US, Shopify, Walmart, HDQC, Overstock (Beyond), Etsy, Target Plus, eBay US, and Houzz.

---

## How to Run Locally

```bash
# 1. Install dependencies (already installed)
npm install

# 2. Start the development server
npm run dev

# 3. Build for production
npm run build
```

Open your browser at `http://localhost:3000` to access the application.
