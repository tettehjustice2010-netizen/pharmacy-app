export const APP_VERSION = '1.1.0';

export const DEFAULT_SETTINGS = {
  pharmacy_name: 'My Pharmacy',
  currency: 'GHS',
  low_stock: '10',
  expiry_days: '60',
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;

export const CATEGORIES = [
  'Analgesic',
  'Antibiotic',
  'Antimalarial',
  'Antihypertensive',
  'Antidiabetic',
  'Vitamin / Supplement',
  'Cough & Cold',
  'Gastrointestinal',
  'Skin care',
  'Other',
] as const;

export type MedicineStatus = 'expired' | 'out' | 'expiring' | 'low' | 'ok';
export type InventoryFilter = 'all' | 'low' | 'expiring' | 'expired';

export interface Medicine {
  id: number;
  name: string;
  category: string;
  manufacturer: string;
  batch: string;
  expiry: string; // YYYY-MM-DD
  quantity: number;
  price: number;
}

export interface Sale {
  id: number;
  medicine_id: number | null;
  name: string;
  quantity: number;
  unit_price: number;
  total: number;
  sold_at: string; // YYYY-MM-DD HH:MM:SS
}

export interface PharmacySummary {
  medicines: number;
  units: number;
  value: number;
  low: number;
  expiring: number;
  expired: number;
  today_count: number;
  today_total: number;
  week_count: number;
  week_total: number;
}

interface PersistedState {
  medicines: Medicine[];
  sales: Sale[];
  settings: Record<SettingKey, string>;
  nextMedicineId: number;
  nextSaleId: number;
}

const STORAGE_KEY = 'pharmacy_manager_store_v1';

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

export function daysUntil(iso: string): number {
  const [ty, tm, td] = todayIso().split('-').map(Number);
  const [ey, em, ed] = iso.split('-').map(Number);
  const t = new Date(ty, tm - 1, td).getTime();
  const e = new Date(ey, em - 1, ed).getTime();
  return Math.round((e - t) / 86_400_000);
}

export function formatTimestamp(dt: Date): string {
  return (
    `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ` +
    `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`
  );
}

export function formatSaleStamp(soldAt: string): string {
  const [datePart, timePart = '00:00:00'] = soldAt.split(' ');
  const hhmm = timePart.slice(0, 5);
  if (datePart === todayIso()) {
    return hhmm;
  }
  const [, m, d] = datePart.split('-').map(Number);
  const mon = MONTHS_SHORT[(m || 1) - 1] ?? '';
  return `${pad2(d || 1)} ${mon}, ${hhmm}`;
}

export function formatHeaderDate(): string {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  return (
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day
  );
}

/** Accept YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, or DD.MM.YYYY and return ISO date string. */
export function parseDate(raw: string): string {
  const text = (raw || '').trim();
  if (!text) {
    throw new Error('Expiry date is required');
  }

  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (isValidYmd(y, m, d)) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  match = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(text);
  if (match) {
    const d = Number(match[1]);
    const m = Number(match[2]);
    const y = Number(match[3]);
    if (isValidYmd(y, m, d)) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  throw new Error('Use a date like 2027-03-31 or 31/03/2027');
}

export function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!match) return iso || '';
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!isValidYmd(y, m, d)) return iso;
  return `${pad2(d)} ${MONTHS_SHORT[m - 1]} ${y}`;
}

function defaultState(): PersistedState {
  return {
    medicines: [],
    sales: [],
    settings: { ...DEFAULT_SETTINGS },
    nextMedicineId: 1,
    nextSaleId: 1,
  };
}

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export class PharmacyStore {
  private state: PersistedState;

  constructor() {
    this.state = this.load();
  }

  private load(): PersistedState {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        medicines: Array.isArray(parsed.medicines) ? parsed.medicines : [],
        sales: Array.isArray(parsed.sales) ? parsed.sales : [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings ?? {}),
        },
        nextMedicineId:
          typeof parsed.nextMedicineId === 'number' && parsed.nextMedicineId >= 1
            ? parsed.nextMedicineId
            : 1,
        nextSaleId:
          typeof parsed.nextSaleId === 'number' && parsed.nextSaleId >= 1
            ? parsed.nextSaleId
            : 1,
      };
    } catch {
      return defaultState();
    }
  }

  private persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota or private-mode failures; in-memory state still works.
    }
  }

  // ---------------------------------------------------------------- settings
  setting(key: SettingKey): string {
    return this.state.settings[key] ?? DEFAULT_SETTINGS[key];
  }

  intSetting(key: SettingKey): number {
    const n = Number.parseInt(this.setting(key), 10);
    if (Number.isNaN(n)) {
      return Number.parseInt(DEFAULT_SETTINGS[key], 10);
    }
    return Math.max(0, n);
  }

  saveSettings(
    pharmacyName: string,
    currency: string,
    lowStockRaw: string,
    expiryDaysRaw: string
  ): void {
    const cleanName = pharmacyName.trim() || DEFAULT_SETTINGS.pharmacy_name;
    const cleanCurrency = currency.trim() || DEFAULT_SETTINGS.currency;
    if (!/^-?\d+$/.test(lowStockRaw.trim()) || !/^-?\d+$/.test(expiryDaysRaw.trim())) {
      throw new Error('Thresholds must be whole numbers');
    }
    const lowStock = Number.parseInt(lowStockRaw.trim(), 10);
    const expiryDays = Number.parseInt(expiryDaysRaw.trim(), 10);
    if (lowStock < 0 || expiryDays < 0) {
      throw new Error('Thresholds cannot be negative');
    }
    this.state.settings = {
      pharmacy_name: cleanName,
      currency: cleanCurrency,
      low_stock: String(lowStock),
      expiry_days: String(expiryDays),
    };
    this.persist();
  }

  // --------------------------------------------------------------- medicines
  private static clean(
    name: string,
    category: string,
    manufacturer: string,
    batch: string,
    expiry: string,
    quantityRaw: string | number,
    priceRaw: string | number
  ): Omit<Medicine, 'id'> {
    const cleanName = (name || '').trim();
    if (!cleanName) {
      throw new Error('Medicine name is required');
    }
    const cleanExpiry = parseDate(expiry);

    const qtyStr = String(quantityRaw ?? '').trim() || '0';
    if (!/^-?\d+$/.test(qtyStr)) {
      throw new Error('Quantity must be a whole number');
    }
    const quantity = Number.parseInt(qtyStr, 10);

    const priceStr = String(priceRaw ?? '').trim() || '0';
    const price = Number(priceStr);
    if (!Number.isFinite(price)) {
      throw new Error('Price must be a number, e.g. 12.50');
    }

    if (quantity < 0) {
      throw new Error('Quantity cannot be negative');
    }
    if (price < 0) {
      throw new Error('Price cannot be negative');
    }

    return {
      name: cleanName,
      category: (category || 'Other').trim() || 'Other',
      manufacturer: (manufacturer || '').trim(),
      batch: (batch || '').trim(),
      expiry: cleanExpiry,
      quantity,
      price: roundMoney(price),
    };
  }

  add(
    name: string,
    category: string,
    manufacturer: string,
    batch: string,
    expiry: string,
    quantity: string | number,
    price: string | number
  ): number {
    const values = PharmacyStore.clean(
      name,
      category,
      manufacturer,
      batch,
      expiry,
      quantity,
      price
    );
    const id = this.state.nextMedicineId++;
    this.state.medicines.push({ id, ...values });
    this.persist();
    return id;
  }

  update(
    medicineId: number,
    name: string,
    category: string,
    manufacturer: string,
    batch: string,
    expiry: string,
    quantity: string | number,
    price: string | number
  ): void {
    const values = PharmacyStore.clean(
      name,
      category,
      manufacturer,
      batch,
      expiry,
      quantity,
      price
    );
    const idx = this.state.medicines.findIndex((m) => m.id === medicineId);
    if (idx === -1) return;
    this.state.medicines[idx] = { id: medicineId, ...values };
    this.persist();
  }

  get(medicineId: number): Medicine | null {
    return this.state.medicines.find((m) => m.id === medicineId) ?? null;
  }

  restock(medicineId: number, quantityRaw: string | number): void {
    const str = String(quantityRaw ?? '').trim();
    if (!/^-?\d+$/.test(str)) {
      throw new Error('Quantity must be a whole number');
    }
    const quantity = Number.parseInt(str, 10);
    if (quantity <= 0) {
      throw new Error('Quantity must be greater than zero');
    }
    const med = this.get(medicineId);
    if (!med) return;
    med.quantity += quantity;
    this.persist();
  }

  sell(medicineId: number, quantityRaw: string | number): number {
    const str = String(quantityRaw ?? '').trim();
    if (!/^-?\d+$/.test(str)) {
      throw new Error('Quantity must be a whole number');
    }
    const quantity = Number.parseInt(str, 10);
    if (quantity <= 0) {
      throw new Error('Quantity must be greater than zero');
    }
    const med = this.get(medicineId);
    if (!med) {
      throw new Error('Medicine not found');
    }
    if (quantity > med.quantity) {
      throw new Error(`Only ${med.quantity} in stock`);
    }
    const total = roundMoney(quantity * med.price);
    med.quantity -= quantity;
    this.state.sales.push({
      id: this.state.nextSaleId++,
      medicine_id: medicineId,
      name: med.name,
      quantity,
      unit_price: med.price,
      total,
      sold_at: formatTimestamp(new Date()),
    });
    this.persist();
    return total;
  }

  delete(medicineId: number): void {
    this.state.medicines = this.state.medicines.filter((m) => m.id !== medicineId);
    this.persist();
  }

  status(med: Medicine): MedicineStatus {
    const today = todayIso();
    const soon = addDaysIso(today, this.intSetting('expiry_days'));
    if (med.expiry < today) return 'expired';
    if (med.quantity <= 0) return 'out';
    if (med.expiry <= soon) return 'expiring';
    if (med.quantity <= this.intSetting('low_stock')) return 'low';
    return 'ok';
  }

  list(query = '', filter: InventoryFilter = 'all'): Medicine[] {
    const q = query.trim().toLowerCase();
    let rows = this.state.medicines.slice();
    if (q) {
      rows = rows.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.manufacturer.toLowerCase().includes(q) ||
          m.batch.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q)
      );
    }
    rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    if (filter === 'all') return rows;
    if (filter === 'low') {
      return rows.filter((m) => {
        const s = this.status(m);
        return s === 'low' || s === 'out';
      });
    }
    return rows.filter((m) => this.status(m) === filter);
  }

  // ------------------------------------------------------------------- sales
  sales(limit = 200): Sale[] {
    return this.state.sales
      .slice()
      .sort((a, b) => {
        if (a.sold_at !== b.sold_at) return b.sold_at.localeCompare(a.sold_at);
        return b.id - a.id;
      })
      .slice(0, limit);
  }

  salesSince(dayIso: string): { count: number; total: number } {
    let count = 0;
    let total = 0;
    for (const s of this.state.sales) {
      if (s.sold_at >= dayIso) {
        count += 1;
        total += s.total;
      }
    }
    return { count, total: roundMoney(total) };
  }

  // ----------------------------------------------------------------- summary
  summary(): PharmacySummary {
    const rows = this.state.medicines;
    const statuses = rows.map((r) => this.status(r));
    const today = todayIso();
    const now = new Date();
    const mondayOffset = (now.getDay() + 6) % 7; // Python weekday(): Mon=0..Sun=6
    const weekStart = addDaysIso(today, -mondayOffset);

    const todaySales = this.salesSince(today);
    const weekSales = this.salesSince(weekStart);

    return {
      medicines: rows.length,
      units: rows.reduce((sum, r) => sum + r.quantity, 0),
      value: roundMoney(rows.reduce((sum, r) => sum + r.quantity * r.price, 0)),
      low: statuses.filter((s) => s === 'low' || s === 'out').length,
      expiring: statuses.filter((s) => s === 'expiring').length,
      expired: statuses.filter((s) => s === 'expired').length,
      today_count: todaySales.count,
      today_total: todaySales.total,
      week_count: weekSales.count,
      week_total: weekSales.total,
    };
  }

  alerts(): Array<{ status: MedicineStatus; med: Medicine }> {
    const order: Record<MedicineStatus, number> = {
      expired: 0,
      out: 1,
      expiring: 2,
      low: 3,
      ok: 4,
    };
    const items = this.state.medicines
      .map((med) => ({ status: this.status(med), med }))
      .filter((item) => item.status !== 'ok');
    items.sort((a, b) => {
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      return a.med.expiry.localeCompare(b.med.expiry);
    });
    return items;
  }

  loadSampleData(): void {
    const today = todayIso();
    const samples: Array<[string, string, string, string, number, number, number]> = [
      ['Paracetamol 500mg', 'Analgesic', 'Ernest Chemists', 'PC2401', 420, 120, 0.5],
      ['Amoxicillin 500mg', 'Antibiotic', 'Kinapharma', 'AM8812', 300, 8, 2.2],
      ['Artemether/Lumefantrine', 'Antimalarial', 'Danadams', 'AL0931', 45, 36, 25.0],
      ['Amlodipine 5mg', 'Antihypertensive', 'Tobinco', 'AD5520', 540, 60, 1.8],
      ['Metformin 500mg', 'Antidiabetic', 'Letap Pharmaceuticals', 'MF1207', -5, 40, 1.2],
      ['Vitamin C 1000mg', 'Vitamin / Supplement', 'M&G Pharmaceuticals', 'VC3304', 700, 95, 0.9],
      ['Cough syrup 100ml', 'Cough & Cold', 'Ayrton Drug', 'CS7701', 210, 4, 18.5],
      ['ORS sachets', 'Gastrointestinal', 'Ernest Chemists', 'OR6605', 365, 150, 1.5],
    ];
    for (const [name, category, maker, batch, days, qty, price] of samples) {
      this.add(name, category, maker, batch, addDaysIso(today, days), qty, price);
    }
  }
}
