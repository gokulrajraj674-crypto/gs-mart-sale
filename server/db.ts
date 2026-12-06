import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const defaultDbPath = path.resolve(process.cwd(), 'data', 'gsm_mart.db');
const configuredDbPath = process.env.DB_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.DB_PATH.trim())
  : defaultDbPath;

fs.mkdirSync(path.dirname(configuredDbPath), { recursive: true });

export const db = new DatabaseSync(configuredDbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    full_name TEXT NOT NULL,
    mobile_number TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    mobile_verified INTEGER NOT NULL DEFAULT 0,
    email_verified INTEGER NOT NULL DEFAULT 0,
    role TEXT NOT NULL CHECK(role IN ('admin', 'staff')),
    permissions_json TEXT NOT NULL DEFAULT '[]',
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS otp_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    purpose TEXT NOT NULL CHECK(purpose IN ('account_update', 'password_change')),
    mobile_number TEXT NOT NULL,
    email TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    name_ta TEXT NOT NULL DEFAULT '',
    contact_person TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    gstin TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT 'Coimbatore',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    name_ta TEXT NOT NULL DEFAULT '',
    barcode TEXT NOT NULL UNIQUE,
    sku TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    purchase_price REAL NOT NULL CHECK(purchase_price >= 0),
    selling_price REAL NOT NULL CHECK(selling_price >= 0),
    gst_rate REAL NOT NULL DEFAULT 0 CHECK(gst_rate >= 0 AND gst_rate <= 28),
    quantity REAL NOT NULL DEFAULT 0 CHECK(quantity >= 0),
    unit TEXT NOT NULL DEFAULT 'pcs',
    supplier_id INTEGER,
    expiry_date TEXT NOT NULL DEFAULT '',
    min_stock_level REAL NOT NULL DEFAULT 5 CHECK(min_stock_level >= 0),
    image_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    address TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT NOT NULL UNIQUE,
    customer_id INTEGER,
    customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
    customer_phone TEXT NOT NULL DEFAULT '',
    subtotal REAL NOT NULL DEFAULT 0,
    discount_amount REAL NOT NULL DEFAULT 0,
    gst_amount REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'Cash' CHECK(payment_method IN ('Cash', 'UPI', 'Card', 'Credit')),
    payment_status TEXT NOT NULL DEFAULT 'Paid' CHECK(payment_status IN ('Paid', 'Pending')),
    sale_date TEXT NOT NULL,
    created_by INTEGER,
    created_at TEXT NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL,
    product_id INTEGER,
    product_name TEXT NOT NULL,
    product_name_ta TEXT NOT NULL DEFAULT '',
    quantity REAL NOT NULL CHECK(quantity > 0),
    unit TEXT NOT NULL,
    purchase_price REAL NOT NULL DEFAULT 0,
    unit_price REAL NOT NULL,
    gst_rate REAL NOT NULL DEFAULT 0,
    gst_amount REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_number TEXT NOT NULL UNIQUE,
    supplier_id INTEGER NOT NULL,
    supplier_invoice_no TEXT NOT NULL DEFAULT '',
    purchase_date TEXT NOT NULL,
    subtotal REAL NOT NULL DEFAULT 0,
    gst_amount REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    payment_status TEXT NOT NULL DEFAULT 'Paid' CHECK(payment_status IN ('Paid', 'Partial', 'Pending')),
    notes TEXT NOT NULL DEFAULT '',
    created_by INTEGER,
    created_at TEXT NOT NULL,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS purchase_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER NOT NULL,
    product_id INTEGER,
    product_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK(quantity > 0),
    unit TEXT NOT NULL,
    purchase_price REAL NOT NULL,
    gst_rate REAL NOT NULL DEFAULT 0,
    gst_amount REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL,
    expiry_date TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    movement_type TEXT NOT NULL CHECK(movement_type IN ('STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'SALE', 'PURCHASE')),
    quantity_change REAL NOT NULL,
    previous_qty REAL NOT NULL,
    new_qty REAL NOT NULL,
    reference_type TEXT NOT NULL DEFAULT '',
    reference_id TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    created_by INTEGER,
    created_at TEXT NOT NULL,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    username TEXT NOT NULL DEFAULT 'system',
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL DEFAULT '',
    entity_id TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );
`);

export const CATEGORY_IMAGE_MAP: Record<string, string> = {
  'Grains & Pulses': '/src/assets/images/grocery_grains_pulses_1796442383031.jpg',
  'Oils & Ghee': '/src/assets/images/grocery_oils_ghee_1796442382374.jpg',
  'Spices & Masala': '/src/assets/images/grocery_spices_masala_1796442383195.jpg',
  'Dairy & Beverages': '/src/assets/images/grocery_dairy_beverages_1796442382780.jpg',
  'Snacks & Bakery': '/src/assets/images/grocery_snacks_bakery_1796442384256.jpg',
  'Household & Care': '/src/assets/images/grocery_household_care_1796442384967.jpg',
  'Fruits & Vegetables': '/src/assets/images/grocery_grains_pulses_1796442383031.jpg',
};

const productCols = db.prepare('PRAGMA table_info(products)').all() as { name: string }[];
if (!productCols.some((c) => c.name === 'image_url')) {
  db.exec("ALTER TABLE products ADD COLUMN image_url TEXT NOT NULL DEFAULT '';");
}
for (const [cat, imgPath] of Object.entries(CATEGORY_IMAGE_MAP)) {
  db.prepare("UPDATE products SET image_url = ? WHERE category = ? AND image_url = ''").run(imgPath, cat);
}

const userCols = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
if (!userCols.some((c) => c.name === 'mobile_number')) {
  db.exec("ALTER TABLE users ADD COLUMN mobile_number TEXT NOT NULL DEFAULT '';");
}
if (!userCols.some((c) => c.name === 'email')) {
  db.exec("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT '';");
}
if (!userCols.some((c) => c.name === 'mobile_verified')) {
  db.exec('ALTER TABLE users ADD COLUMN mobile_verified INTEGER NOT NULL DEFAULT 0;');
}
if (!userCols.some((c) => c.name === 'email_verified')) {
  db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;');
}

// Migrate legacy RESTRICT foreign keys on sale_items / purchase_items so expired products can be deleted safely
const saleFks = db.prepare('PRAGMA foreign_key_list(sale_items)').all() as { table: string; on_delete: string }[];
if (saleFks.some((fk) => fk.table === 'products' && fk.on_delete === 'RESTRICT')) {
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE sale_items_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      product_id INTEGER,
      product_name TEXT NOT NULL,
      product_name_ta TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL CHECK(quantity > 0),
      unit TEXT NOT NULL,
      purchase_price REAL NOT NULL DEFAULT 0,
      unit_price REAL NOT NULL,
      gst_rate REAL NOT NULL DEFAULT 0,
      gst_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL,
      FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );
    INSERT INTO sale_items_new SELECT * FROM sale_items;
    DROP TABLE sale_items;
    ALTER TABLE sale_items_new RENAME TO sale_items;
    COMMIT;
  `);
  db.exec('PRAGMA foreign_keys = ON;');
}

const purchaseFks = db.prepare('PRAGMA foreign_key_list(purchase_items)').all() as { table: string; on_delete: string }[];
if (purchaseFks.some((fk) => fk.table === 'products' && fk.on_delete === 'RESTRICT')) {
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE purchase_items_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_id INTEGER NOT NULL,
      product_id INTEGER,
      product_name TEXT NOT NULL,
      quantity REAL NOT NULL CHECK(quantity > 0),
      unit TEXT NOT NULL,
      purchase_price REAL NOT NULL,
      gst_rate REAL NOT NULL DEFAULT 0,
      gst_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL,
      expiry_date TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );
    INSERT INTO purchase_items_new SELECT * FROM purchase_items;
    DROP TABLE purchase_items;
    ALTER TABLE purchase_items_new RENAME TO purchase_items;
    COMMIT;
  `);
  db.exec('PRAGMA foreign_keys = ON;');
}

export const ALL_PERMISSIONS = [
  'pos_sales',
  'manage_products',
  'manage_stock',
  'manage_purchases',
  'manage_suppliers',
  'view_reports',
] as const;

export type PermissionKey = (typeof ALL_PERMISSIONS)[number];

export function getISTNow(): Date {
  return new Date();
}

export function getISTDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getISTTimestamp(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}+05:30`;
}

export function addDaysToISTDate(baseYmd: string, offsetDays: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function logActivity(
  userId: number | null,
  username: string,
  action: string,
  entityType: string,
  entityId: string | number,
  details: string
): void {
  db.prepare(
    `INSERT INTO activity_logs (user_id, username, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(userId, username, action, entityType, String(entityId), details, getISTTimestamp());
}

export function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function seedDemoData(adminUserId: number): void {
  const existingProducts = db.prepare('SELECT COUNT(*) as cnt FROM products').get() as { cnt: number };
  if (existingProducts.cnt > 0) return;

  const today = getISTDateString();
  const nowTs = getISTTimestamp();

  const suppliersData = [
    {
      name: 'Kovai Agro Traders',
      name_ta: 'கோவை அக்ரோ டிரேடர்ஸ்',
      contact_person: 'Muruganandam S',
      phone: '9842211450',
      email: 'sales@kovaiagro.in',
      gstin: '33AABCK4512F1Z8',
      address: '48 Market Road, Town Hall',
      city: 'Coimbatore',
    },
    {
      name: 'Pollachi Coconut & Oil Mills',
      name_ta: 'பொள்ளாச்சி எண்ணெய் ஆலை',
      contact_person: 'Karthikeyan R',
      phone: '9443055210',
      email: 'orders@pollachioils.in',
      gstin: '33AAECP8821M1Z2',
      address: '112 Udumalpet Main Road',
      city: 'Pollachi, Coimbatore',
    },
    {
      name: 'Erode Spices & Masala Wholesale',
      name_ta: 'ஈரோடு மசாலா மொத்த வியாபாரம்',
      contact_person: 'Selvakumar P',
      phone: '9894077123',
      email: 'dispatch@erodespices.in',
      gstin: '33AAFCE2291K1Z5',
      address: '19 Turmeric Mandi Street',
      city: 'Erode',
    },
    {
      name: 'RS Puram FMCG Distributors',
      name_ta: 'ஆர்.எஸ்.புரம் எப்.எம்.சி.ஜி விநியோகம்',
      contact_person: 'Lakshmi Narayanan',
      phone: '9789433210',
      email: 'billing@rspuramfmcg.in',
      gstin: '33AABCR9940N1Z1',
      address: '204 Diwan Bahadur Road, RS Puram',
      city: 'Coimbatore',
    },
  ];

  const insertSupplier = db.prepare(
    `INSERT INTO suppliers (name, name_ta, contact_person, phone, email, gstin, address, city, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const supplierIds: number[] = [];
  for (const s of suppliersData) {
    const res = insertSupplier.run(
      s.name,
      s.name_ta,
      s.contact_person,
      s.phone,
      s.email,
      s.gstin,
      s.address,
      s.city,
      nowTs
    );
    supplierIds.push(Number(res.lastInsertRowid));
  }

  const demoProducts = [
    {
      name: 'Ponni Boiled Rice (25kg Bag)',
      name_ta: 'பொன்னி புழுங்கல் அரிசி (25 கிலோ)',
      barcode: '890100100101',
      sku: 'GSM-GRN-001',
      category: 'Grains & Pulses',
      purchase_price: 1280,
      selling_price: 1450,
      gst_rate: 0,
      quantity: 28,
      unit: 'bag',
      supplier_id: supplierIds[0],
      expiry_date: addDaysToISTDate(today, 240),
      min_stock_level: 8,
    },
    {
      name: 'Tata Sampann Toor Dal (1kg)',
      name_ta: 'டாடா துவரம் பருப்பு (1 கிலோ)',
      barcode: '890100100102',
      sku: 'GSM-GRN-002',
      category: 'Grains & Pulses',
      purchase_price: 148,
      selling_price: 175,
      gst_rate: 0,
      quantity: 45,
      unit: 'pack',
      supplier_id: supplierIds[0],
      expiry_date: addDaysToISTDate(today, 180),
      min_stock_level: 12,
    },
    {
      name: 'Udhaiyam Urad Dal (1kg)',
      name_ta: 'உதயம் உளுத்தம் பருப்பு (1 கிலோ)',
      barcode: '890100100103',
      sku: 'GSM-GRN-003',
      category: 'Grains & Pulses',
      purchase_price: 136,
      selling_price: 162,
      gst_rate: 0,
      quantity: 7,
      unit: 'pack',
      supplier_id: supplierIds[0],
      expiry_date: addDaysToISTDate(today, 150),
      min_stock_level: 10,
    },
    {
      name: 'Idhayam Gingelly Oil (1L)',
      name_ta: 'இதயம் நல்லெண்ணெய் (1 லிட்டர்)',
      barcode: '890100100201',
      sku: 'GSM-OIL-001',
      category: 'Oils & Ghee',
      purchase_price: 365,
      selling_price: 410,
      gst_rate: 5,
      quantity: 22,
      unit: 'L',
      supplier_id: supplierIds[1],
      expiry_date: addDaysToISTDate(today, 210),
      min_stock_level: 8,
    },
    {
      name: 'Gold Winner Sunflower Oil (1L)',
      name_ta: 'கோல்ட் வின்னர் சன்பிளவர் ஆயில் (1லி)',
      barcode: '890100100202',
      sku: 'GSM-OIL-002',
      category: 'Oils & Ghee',
      purchase_price: 132,
      selling_price: 155,
      gst_rate: 5,
      quantity: 64,
      unit: 'L',
      supplier_id: supplierIds[1],
      expiry_date: addDaysToISTDate(today, 190),
      min_stock_level: 15,
    },
    {
      name: 'Aavin Pure Cow Ghee (500ml)',
      name_ta: 'ஆவின் பசு நெய் (500 மி.லி)',
      barcode: '890100100203',
      sku: 'GSM-OIL-003',
      category: 'Oils & Ghee',
      purchase_price: 315,
      selling_price: 360,
      gst_rate: 12,
      quantity: 6,
      unit: 'pcs',
      supplier_id: supplierIds[3],
      expiry_date: addDaysToISTDate(today, 18),
      min_stock_level: 8,
    },
    {
      name: 'Sakthi Turmeric Powder (200g)',
      name_ta: 'சக்தி மஞ்சள் தூள் (200 கிராம்)',
      barcode: '890100100301',
      sku: 'GSM-SPC-001',
      category: 'Spices & Masala',
      purchase_price: 48,
      selling_price: 62,
      gst_rate: 5,
      quantity: 52,
      unit: 'pack',
      supplier_id: supplierIds[2],
      expiry_date: addDaysToISTDate(today, 300),
      min_stock_level: 12,
    },
    {
      name: 'Aachi Sambar Powder (200g)',
      name_ta: 'ஆச்சி சாம்பார் பொடி (200 கிராம்)',
      barcode: '890100100302',
      sku: 'GSM-SPC-002',
      category: 'Spices & Masala',
      purchase_price: 64,
      selling_price: 80,
      gst_rate: 5,
      quantity: 38,
      unit: 'pack',
      supplier_id: supplierIds[2],
      expiry_date: addDaysToISTDate(today, 270),
      min_stock_level: 10,
    },
    {
      name: 'Tata Iodized Salt (1kg)',
      name_ta: 'டாடா அயோடின் உப்பு (1 கிலோ)',
      barcode: '890100100303',
      sku: 'GSM-SPC-003',
      category: 'Spices & Masala',
      purchase_price: 21,
      selling_price: 28,
      gst_rate: 0,
      quantity: 90,
      unit: 'pack',
      supplier_id: supplierIds[3],
      expiry_date: addDaysToISTDate(today, 540),
      min_stock_level: 20,
    },
    {
      name: 'Parry Pure Cane Sugar (1kg)',
      name_ta: 'பாரி சர்க்கரை (1 கிலோ)',
      barcode: '890100100401',
      sku: 'GSM-GRN-004',
      category: 'Grains & Pulses',
      purchase_price: 42,
      selling_price: 50,
      gst_rate: 5,
      quantity: 74,
      unit: 'kg',
      supplier_id: supplierIds[0],
      expiry_date: addDaysToISTDate(today, 365),
      min_stock_level: 20,
    },
    {
      name: 'Aavin Standardized Milk (500ml)',
      name_ta: 'ஆவின் பால் (500 மி.லி)',
      barcode: '890100100501',
      sku: 'GSM-DRY-001',
      category: 'Dairy & Beverages',
      purchase_price: 22,
      selling_price: 26,
      gst_rate: 0,
      quantity: 35,
      unit: 'pack',
      supplier_id: supplierIds[3],
      expiry_date: addDaysToISTDate(today, 2),
      min_stock_level: 15,
    },
    {
      name: 'Narasus Udhayam Coffee (200g)',
      name_ta: 'நரசுஸ் உதயம் காபி (200 கிராம்)',
      barcode: '890100100502',
      sku: 'GSM-DRY-002',
      category: 'Dairy & Beverages',
      purchase_price: 112,
      selling_price: 135,
      gst_rate: 12,
      quantity: 4,
      unit: 'pack',
      supplier_id: supplierIds[3],
      expiry_date: addDaysToISTDate(today, 180),
      min_stock_level: 10,
    },
    {
      name: 'Britannia Good Day Butter (100g)',
      name_ta: 'பிரிட்டானியா குட் டே பிஸ்கட் (100கி)',
      barcode: '890100100601',
      sku: 'GSM-SNK-001',
      category: 'Snacks & Bakery',
      purchase_price: 17,
      selling_price: 22,
      gst_rate: 18,
      quantity: 58,
      unit: 'pack',
      supplier_id: supplierIds[3],
      expiry_date: addDaysToISTDate(today, 140),
      min_stock_level: 15,
    },
    {
      name: 'Surf Excel Quick Wash (1kg)',
      name_ta: 'சர்ப் எக்செல் டிடர்ஜென்ட் (1 கிலோ)',
      barcode: '890100100701',
      sku: 'GSM-HHD-001',
      category: 'Household & Care',
      purchase_price: 185,
      selling_price: 225,
      gst_rate: 18,
      quantity: 19,
      unit: 'pack',
      supplier_id: supplierIds[3],
      expiry_date: addDaysToISTDate(today, 500),
      min_stock_level: 6,
    },
  ];

  const insertProduct = db.prepare(
    `INSERT INTO products
      (name, name_ta, barcode, sku, category, purchase_price, selling_price, gst_rate, quantity, unit, supplier_id, expiry_date, min_stock_level, image_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const insertMovement = db.prepare(
    `INSERT INTO stock_movements
      (product_id, movement_type, quantity_change, previous_qty, new_qty, reference_type, reference_id, reason, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const productIds: number[] = [];
  for (const p of demoProducts) {
    const imgUrl = CATEGORY_IMAGE_MAP[p.category] ?? '';
    const res = insertProduct.run(
      p.name,
      p.name_ta,
      p.barcode,
      p.sku,
      p.category,
      p.purchase_price,
      p.selling_price,
      p.gst_rate,
      p.quantity,
      p.unit,
      p.supplier_id,
      p.expiry_date,
      p.min_stock_level,
      imgUrl,
      nowTs,
      nowTs
    );
    const pid = Number(res.lastInsertRowid);
    productIds.push(pid);
    insertMovement.run(pid, 'STOCK_IN', p.quantity, 0, p.quantity, 'OPENING_STOCK', 'INIT', 'Initial opening inventory', adminUserId, nowTs);
  }

  // Seed 2 realistic customers
  const c1 = Number(
    db
      .prepare('INSERT INTO customers (name, phone, address, created_at) VALUES (?, ?, ?, ?)')
      .run('Senthil Kumar R', '9842290112', 'Gandhipuram, Coimbatore', nowTs).lastInsertRowid
  );
  const c2 = Number(
    db
      .prepare('INSERT INTO customers (name, phone, address, created_at) VALUES (?, ?, ?, ?)')
      .run('Meenakshi Sundaram', '9443188765', 'Peelamedu, Coimbatore', nowTs).lastInsertRowid
  );

  // Seed 2 realistic supplier purchases over the last 6 days
  const pur1Date = addDaysToISTDate(today, -5);
  const pur1Id = Number(
    db
      .prepare(
        `INSERT INTO purchases (purchase_number, supplier_id, supplier_invoice_no, purchase_date, subtotal, gst_amount, total_amount, paid_amount, payment_status, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'PUR-2026-0001',
        supplierIds[0],
        'KAT-INV-8841',
        pur1Date,
        12800 + 2960,
        0,
        15760,
        15760,
        'Paid',
        'Monthly rice and dal restock',
        adminUserId,
        `${pur1Date}T10:30:00+05:30`
      ).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, unit, purchase_price, gst_rate, gst_amount, line_total, expiry_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(pur1Id, productIds[0], demoProducts[0].name, 10, 'bag', 1280, 0, 0, 12800, demoProducts[0].expiry_date);
  db.prepare(
    `INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, unit, purchase_price, gst_rate, gst_amount, line_total, expiry_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(pur1Id, productIds[1], demoProducts[1].name, 20, 'pack', 148, 0, 0, 2960, demoProducts[1].expiry_date);

  const pur2Date = addDaysToISTDate(today, -2);
  const pur2Id = Number(
    db
      .prepare(
        `INSERT INTO purchases (purchase_number, supplier_id, supplier_invoice_no, purchase_date, subtotal, gst_amount, total_amount, paid_amount, payment_status, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'PUR-2026-0002',
        supplierIds[1],
        'POM-2026-319',
        pur2Date,
        3650 + 2640,
        314.5,
        6604.5,
        4000,
        'Partial',
        'Cooking oils delivery',
        adminUserId,
        `${pur2Date}T14:15:00+05:30`
      ).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, unit, purchase_price, gst_rate, gst_amount, line_total, expiry_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(pur2Id, productIds[3], demoProducts[3].name, 10, 'L', 365, 5, 182.5, 3832.5, demoProducts[3].expiry_date);
  db.prepare(
    `INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, unit, purchase_price, gst_rate, gst_amount, line_total, expiry_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(pur2Id, productIds[4], demoProducts[4].name, 20, 'L', 132, 5, 132, 2772, demoProducts[4].expiry_date);

  // Seed 4 realistic sales across recent days & today for chart and report readiness
  const sampleSales = [
    {
      inv: 'GSM-2026-0001',
      offset: -4,
      custId: c1,
      custName: 'Senthil Kumar R',
      custPhone: '9842290112',
      method: 'UPI',
      items: [
        { idx: 0, qty: 1 },
        { idx: 3, qty: 2 },
        { idx: 6, qty: 3 },
      ],
    },
    {
      inv: 'GSM-2026-0002',
      offset: -3,
      custId: null,
      custName: 'Walk-in Customer',
      custPhone: '',
      method: 'Cash',
      items: [
        { idx: 1, qty: 2 },
        { idx: 4, qty: 3 },
        { idx: 8, qty: 2 },
      ],
    },
    {
      inv: 'GSM-2026-0003',
      offset: -1,
      custId: c2,
      custName: 'Meenakshi Sundaram',
      custPhone: '9443188765',
      method: 'Card',
      items: [
        { idx: 0, qty: 1 },
        { idx: 13, qty: 2 },
        { idx: 7, qty: 3 },
      ],
    },
    {
      inv: 'GSM-2026-0004',
      offset: 0,
      custId: c1,
      custName: 'Senthil Kumar R',
      custPhone: '9842290112',
      method: 'UPI',
      items: [
        { idx: 4, qty: 2 },
        { idx: 10, qty: 4 },
        { idx: 12, qty: 3 },
      ],
    },
  ];

  for (const s of sampleSales) {
    const sDate = addDaysToISTDate(today, s.offset);
    let subtotal = 0;
    let gstTotal = 0;
    const computedItems = s.items.map((it) => {
      const p = demoProducts[it.idx];
      const base = Number((p.selling_price * it.qty).toFixed(2));
      const gst = Number(((base * p.gst_rate) / 100).toFixed(2));
      subtotal += base;
      gstTotal += gst;
      return {
        pid: productIds[it.idx],
        p,
        qty: it.qty,
        gst,
        lineTotal: Number((base + gst).toFixed(2)),
      };
    });
    const totalAmount = Number((subtotal + gstTotal).toFixed(2));
    const saleRes = db
      .prepare(
        `INSERT INTO sales (invoice_number, customer_id, customer_name, customer_phone, subtotal, discount_amount, gst_amount, total_amount, payment_method, payment_status, sale_date, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        s.inv,
        s.custId,
        s.custName,
        s.custPhone,
        subtotal,
        0,
        gstTotal,
        totalAmount,
        s.method,
        'Paid',
        sDate,
        adminUserId,
        `${sDate}T11:20:00+05:30`
      );
    const saleId = Number(saleRes.lastInsertRowid);
    for (const ci of computedItems) {
      db.prepare(
        `INSERT INTO sale_items (sale_id, product_id, product_name, product_name_ta, quantity, unit, purchase_price, unit_price, gst_rate, gst_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        saleId,
        ci.pid,
        ci.p.name,
        ci.p.name_ta,
        ci.qty,
        ci.p.unit,
        ci.p.purchase_price,
        ci.p.selling_price,
        ci.p.gst_rate,
        ci.gst,
        ci.lineTotal
      );
    }
  }
}
