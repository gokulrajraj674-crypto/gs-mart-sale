export type Lang = 'ta' | 'en';

export type PageId =
  | 'dashboard'
  | 'sales'
  | 'products'
  | 'stock'
  | 'purchases'
  | 'suppliers'
  | 'reports'
  | 'users';

export type PermissionKey =
  | 'pos_sales'
  | 'manage_products'
  | 'manage_stock'
  | 'manage_purchases'
  | 'manage_suppliers'
  | 'view_reports';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  mobile_number?: string;
  email?: string;
  mobile_verified?: boolean;
  email_verified?: boolean;
  role: 'admin' | 'staff';
  permissions: string[];
  is_active?: boolean;
  created_at?: string;
  last_login_at?: string | null;
}

export interface Supplier {
  id: number;
  name: string;
  name_ta: string;
  contact_person: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  city: string;
  created_at: string;
  total_orders?: number;
  total_purchased?: number;
  pending_due?: number;
}

export interface Product {
  id: number;
  name: string;
  name_ta: string;
  barcode: string;
  sku: string;
  category: string;
  purchase_price: number;
  selling_price: number;
  gst_rate: number;
  quantity: number;
  unit: string;
  supplier_id: number | null;
  supplier_name?: string;
  supplier_name_ta?: string;
  expiry_date: string;
  min_stock_level: number;
  image_url?: string;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  address: string;
  created_at: string;
  total_visits?: number;
  total_spent?: number;
  last_visit?: string | null;
}

export interface Sale {
  id: number;
  invoice_number: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  subtotal: number;
  discount_amount: number;
  gst_amount: number;
  total_amount: number;
  payment_method: 'Cash' | 'UPI' | 'Card' | 'Credit';
  payment_status: 'Paid' | 'Pending';
  sale_date: string;
  created_by: number | null;
  cashier_name?: string;
  created_at: string;
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number;
  product_name: string;
  product_name_ta: string;
  quantity: number;
  unit: string;
  purchase_price: number;
  unit_price: number;
  gst_rate: number;
  gst_amount: number;
  line_total: number;
}

export interface Purchase {
  id: number;
  purchase_number: string;
  supplier_id: number;
  supplier_name?: string;
  supplier_phone?: string;
  supplier_invoice_no: string;
  purchase_date: string;
  subtotal: number;
  gst_amount: number;
  total_amount: number;
  paid_amount: number;
  payment_status: 'Paid' | 'Partial' | 'Pending';
  notes: string;
  created_by: number | null;
  recorded_by?: string;
  created_at: string;
}

export interface PurchaseItem {
  id: number;
  purchase_id: number;
  product_id: number;
  product_name: string;
  quantity: number;
  unit: string;
  purchase_price: number;
  gst_rate: number;
  gst_amount: number;
  line_total: number;
  expiry_date: string;
}

export interface StockMovement {
  id: number;
  product_id: number;
  product_name: string;
  product_name_ta: string;
  sku: string;
  unit: string;
  movement_type: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'SALE' | 'PURCHASE';
  quantity_change: number;
  previous_qty: number;
  new_qty: number;
  reference_type: string;
  reference_id: string;
  reason: string;
  user_name?: string;
  created_at: string;
}

export interface ActivityLog {
  id: number;
  user_id: number | null;
  username: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export interface DashboardData {
  today: string;
  kpis: {
    totalProducts: number;
    totalStockUnits: number;
    lowStockCount: number;
    expiringCount: number;
    todaySales: number;
    todayInvoices: number;
    monthlySales: number;
    monthlyInvoices: number;
    monthlyPurchases: number;
    inventoryCostValue: number;
    inventoryRetailValue: number;
  };
  dailySeries: { date: string; sales: number; purchases: number }[];
  lowStockItems: Product[];
  expiringItems: Product[];
  recentSales: Sale[];
}

export interface ReportData {
  range: { from: string; to: string };
  salesSummary: {
    invoiceCount: number;
    subtotal: number;
    totalDiscount: number;
    totalGst: number;
    totalRevenue: number;
    totalCogs: number;
    grossProfit: number;
    marginPct: number;
  };
  paymentBreakdown: { payment_method: string; count: number; amount: number }[];
  topProducts: {
    product_id: number;
    product_name: string;
    product_name_ta: string;
    unit: string;
    total_qty: number;
    total_sales: number;
    est_profit: number;
  }[];
  dailySales: { date: string; invoices: number; revenue: number; gst: number }[];
  purchaseSummary: {
    purchaseCount: number;
    totalAmount: number;
    totalPaid: number;
    totalPending: number;
  };
  supplierPurchases: {
    supplier_name: string;
    city: string;
    orders: number;
    total_amount: number;
    paid_amount: number;
    balance_due: number;
  }[];
  stockByCategory: {
    category: string;
    product_count: number;
    total_units: number;
    cost_value: number;
    retail_value: number;
  }[];
  lowStockProducts: Product[];
  expiringProducts: Product[];
}
