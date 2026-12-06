# GS Mart Stock MS – Grocery Shop Stock Management System

Complete full-stack grocery store inventory, GST billing, supplier purchase, and financial reporting system tailored for **GS Mart, Coimbatore, Tamil Nadu** (`Ph: 8056321467`).

## Key Capabilities
- **Bilingual UI**: Tamil (primary) and English instant switching across all screens.
- **Regional Standards**: Indian Rupee (`₹`) formatting, `Asia/Kolkata` (IST) timezone, and `DD-MM-YYYY` dates.
- **Dashboard**: Live KPIs (today's sales, monthly sales & purchases, estimated inventory cost/retail value, low-stock & expiry alerts) and 7-day sales vs. purchases chart.
- **Product & Stock Management**: Barcode/SKU catalog, GST rates (0–28%), atomic Stock-In/Stock-Out/Adjustments, low-stock alerts, and 30-day expiry tracking.
- **POS Billing & Printable GST Invoices**: Fast cart billing, discounts, CGST/SGST breakdown, Cash/UPI/Card/Credit support, and print-ready Tax Invoices.
- **Purchases & Suppliers**: Multi-item supplier purchase entry (auto-increments stock), partial/pending payment tracking, and supplier purchase histories.
- **Reports & CSV Export**: Daily, weekly, monthly, and custom date-range Sales & Profit, Purchase, and Stock Valuation reports with UTF-8 CSV download.
- **Users & Audit Trail**: Role-based access control (`admin` & `staff` with granular permissions), `scrypt` password hashing, and activity logs.

## Tech Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js 22+, Express 4, SQLite (`node:sqlite` with WAL mode & foreign keys)

## Setup & Deployment

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Variables
Copy `.env.example` or configure secrets:
- `PORT`: Server port (defaults to `3000`)
- `ADMIN_PASSCODE`: Optional override passcode for administrator sign-in
- `DB_PATH`: Optional path to SQLite database file (defaults to `./data/gsm_mart.db`)

### 3. Local Development
```bash
npm run dev
```
Starts the Express + Vite full-stack server at `http://localhost:3000`. On first visit, claim the administrator account and optionally load the Coimbatore demo grocery catalog.

### 4. Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```
