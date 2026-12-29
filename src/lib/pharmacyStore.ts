import {
  ACTION_LABELS,
  PermissionDeniedError,
  ROLES,
  can as roleCan,
  hashPin,
  lockoutSeconds,
  validatePinFormat,
  verifyPinHash,
  type Action,
  type Role,
} from './security';

export const APP_VERSION = '3.3.0';

export const DEFAULT_SETTINGS = {
  pharmacy_name: 'My Pharmacy',
  currency: 'GHS',
  phone: '',
  address: '',
  low_stock: '10',
  expiry_days: '60',
  admin_pin_hash: '',
  /** Discounts above this % of the subtotal need an Admin's approval (staff mode). */
  discount_limit_pct: '10',
  /** Lock the app after this many idle minutes when staff accounts are on (0 = never). */
  auto_lock_minutes: '5',
  receipt_footer: 'Thank you. Get well soon!',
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

export const PAYMENT_METHODS = ['Cash', 'Mobile Money', 'Card', 'Transfer', 'Credit'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const REPAYMENT_METHODS = ['Cash', 'Mobile Money', 'Card', 'Transfer'] as const;
export type RepaymentMethod = (typeof REPAYMENT_METHODS)[number];

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Utilities',
  'Transport',
  'Salaries',
  'Supplies',
  'Other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const ADJUSTMENT_REASONS = [
  'Stock count',
  'Damaged',
  'Expired write-off',
  'Returned to supplier',
  'Other',
] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

export type MedicineStatus = 'expired' | 'out' | 'expiring' | 'low' | 'ok';
export type InventoryFilter = 'all' | 'low' | 'expiring' | 'expired';
export type StockLogType = 'initial' | 'restock' | 'adjustment' | 'sale' | 'refund';
export type ReportPeriod = 'today' | 'week' | 'month' | 'all';
export type POStatus = 'ordered' | 'received' | 'cancelled';

export interface MedicineBatch {
  id: number;
  batch_no: string;
  expiry: string; // YYYY-MM-DD
  quantity: number;
  cost_price: number;
}

export interface Medicine {
  id: number;
  name: string;
  category: string;
  manufacturer: string;
  supplier: string;
  barcode: string;
  batch: string; // summary: soonest active batch_no
  expiry: string; // summary: soonest active expiry YYYY-MM-DD
  quantity: number; // summary: total across batches
  reorder_level: number | null; // null => use global low_stock setting
  cost_price: number; // summary: weighted avg or soonest batch cost
  price: number; // selling unit price
  batches: MedicineBatch[];
}

export interface BatchAllocation {
  batch_id: number;
  batch_no: string;
  expiry: string;
  quantity: number;
  unit_cost: number;
}

export interface ReceiptItem {
  medicine_id: number | null;
  name: string;
  quantity: number;
  unit_cost: number;
  unit_price: number;
  total: number;
  cost_total: number;
  profit: number;
  batch_allocations?: BatchAllocation[];
}

export interface Receipt {
  id: number;
  receipt_no: string;
  items: ReceiptItem[];
  subtotal: number;
  discount: number;
  total: number;
  cost_total: number;
  profit: number;
  payment_method: PaymentMethod;
  customer_id: number | null;
  customer_name: string;
  note: string;
  sold_at: string; // YYYY-MM-DD HH:MM:SS
  refunded: boolean;
  refunded_at: string | null;
  refund_reason: string;
  /** Cash handed over by the customer (0 if not recorded). */
  cash_tendered: number;
  change_due: number;
  /** Staff member who made the sale ('' when staff accounts are off). */
  served_by: string;
  /** Admin who approved a discount above the limit ('' if none needed). */
  discount_approved_by: string;
}

export interface StaffUser {
  id: number;
  name: string;
  role: Role;
  pin_hash: string;
  pin_salt: string;
  active: boolean;
  failed_attempts: number;
  locked_until: number | null; // epoch ms
  created_at: string;
  last_login_at: string | null;
}

export type PublicUser = Omit<StaffUser, 'pin_hash' | 'pin_salt'>;

export interface AuditEntry {
  id: number;
  at: string; // YYYY-MM-DD HH:MM:SS
  user_id: number | null;
  user_name: string;
  action: string;
  details: string;
}

export const AUDIT_LIMIT = 5000;

export interface StockLogEntry {
  id: number;
  medicine_id: number | null;
  medicine_name: string;
  type: StockLogType;
  delta: number;
  balance_after: number;
  note: string;
  created_at: string; // YYYY-MM-DD HH:MM:SS
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  note: string;
  balance: number;
  created_at: string;
}

export interface CreditPayment {
  id: number;
  customer_id: number;
  customer_name: string;
  amount: number;
  method: RepaymentMethod;
  note: string;
  paid_at: string;
}

export interface PurchaseOrderItem {
  medicine_id: number;
  name: string;
  quantity: number;
  unit_cost: number;
}

export interface PurchaseOrder {
  id: number;
  po_no: string;
  supplier: string;
  items: PurchaseOrderItem[];
  total_cost: number;
  status: POStatus;
  note: string;
  created_at: string;
  received_at: string | null;
}

export interface Expense {
  id: number;
  category: ExpenseCategory;
  amount: number;
  payment_method: RepaymentMethod;
  note: string;
  spent_at: string; // YYYY-MM-DD HH:MM:SS
}

export interface CashReconciliation {
  id: number;
  date: string; // YYYY-MM-DD
  opening_float: number;
  cash_sales: number;
  cash_credit_payments: number;
  cash_expenses: number;
  cash_refunds: number;
  expected_cash: number;
  counted_cash: number;
  variance: number;
  note: string;
  closed_at: string;
}

export interface DailyCashSummary {
  date: string;
  cash_sales: number;
  cash_credit_payments: number;
  cash_expenses: number;
  cash_refunds: number;
  net_cash_flow: number;
  other_sales: number;
  credit_sales: number;
}

export interface TrendPoint {
  label: string;
  key: string;
  revenue: number;
  cost: number;
  profit: number;
  receipts: number;
}

export interface ReorderSuggestion {
  med: Medicine;
  supplier: string;
  reorder_level: number;
  suggested_qty: number;
  est_unit_cost: number;
}

export interface PharmacySummary {
  medicines: number;
  units: number;
  value: number;
  cost_value: number;
  low: number;
  expiring: number;
  expired: number;
  credit_outstanding: number;
  open_pos: number;
  today_count: number;
  today_total: number;
  today_profit: number;
  week_count: number;
  week_total: number;
  week_profit: number;
  month_count: number;
  month_total: number;
  month_profit: number;
}

export interface ProfitReport {
  period: ReportPeriod;
  receipt_count: number;
  refund_count: number;
  refund_total: number;
  units_sold: number;
  revenue: number;
  cost: number;
  discounts: number;
  profit: number;
  margin: number;
  by_payment: Array<{ method: PaymentMethod; count: number; total: number }>;
  top_medicines: Array<{ name: string; quantity: number; revenue: number; profit: number }>;
}

export interface BackupPayload {
  app: 'pharmacy-manager';
  version: 3;
  exported_at: string;
  data: PersistedState;
}

export interface PersistedState {
  version: 3;
  medicines: Medicine[];
  receipts: Receipt[];
  stock_logs: StockLogEntry[];
  customers: Customer[];
  credit_payments: CreditPayment[];
  purchase_orders: PurchaseOrder[];
  expenses: Expense[];
  reconciliations: CashReconciliation[];
  users: StaffUser[];
  audit_logs: AuditEntry[];
  settings: Record<SettingKey, string>;
  nextMedicineId: number;
  nextBatchId: number;
  nextReceiptId: number;
  nextLogId: number;
  nextCustomerId: number;
  nextCreditPaymentId: number;
  nextPoId: number;
  nextExpenseId: number;
  nextReconciliationId: number;
  nextUserId: number;
  nextAuditId: number;
}

interface LegacySale {
  id: number;
  medicine_id: number | null;
  name: string;
  quantity: number;
  unit_price: number;
  total: number;
  sold_at: string;
}

const STORAGE_KEY = 'pharmacy_manager_store_v1';
/** Window event fired when saving to device storage fails or recovers. */
export const STORAGE_ERROR_EVENT = 'my-pharmacy-storage-error';

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function monthStartIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`;
}

export function weekStartIso(): string {
  const now = new Date();
  const mondayOffset = (now.getDay() + 6) % 7;
  return addDaysIso(todayIso(), -mondayOffset);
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

export function formatReceiptDateTime(soldAt: string): string {
  const [datePart, timePart = '00:00:00'] = soldAt.split(' ');
  return `${formatDate(datePart)} · ${timePart.slice(0, 5)}`;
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

export function formatReceiptNo(id: number): string {
  return `PM-${String(id).padStart(4, '0')}`;
}

export function formatPoNo(id: number): string {
  return `PO-${String(id).padStart(4, '0')}`;
}

/** Deterministic salted hash for offline local convenience PIN (not server security). */
export function hashLocalPin(pin: string): string {
  const clean = pin.trim();
  if (!clean) return '';
  const input = `pharmacy_mgr_pin_v1::${clean}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `h_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds !== 1 ? 's' : ''}`;
  const m = Math.ceil(seconds / 60);
  return `${m} minute${m !== 1 ? 's' : ''}`;
}

export function csvEscape(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Keep top-level medicine summary fields synced with its batches (FEFO). */
function syncMedicineFromBatches(med: Medicine): void {
  med.batches.sort((a, b) => a.expiry.localeCompare(b.expiry) || a.id - b.id);
  const totalQty = med.batches.reduce((sum, b) => sum + Math.max(0, b.quantity), 0);
  med.quantity = totalQty;

  const active = med.batches.filter((b) => b.quantity > 0);
  const today = todayIso();
  const sellable = active.filter((b) => b.expiry >= today);
  const pick = sellable[0] ?? active[0] ?? med.batches[0];

  if (pick) {
    med.expiry = pick.expiry;
    med.batch = pick.batch_no;
  }

  if (totalQty > 0) {
    const weightedCost =
      active.reduce((sum, b) => sum + b.quantity * b.cost_price, 0) / totalQty;
    med.cost_price = roundMoney(weightedCost);
  } else if (pick) {
    med.cost_price = roundMoney(pick.cost_price);
  }
}

function defaultState(): PersistedState {
  return {
    version: 3,
    medicines: [],
    receipts: [],
    stock_logs: [],
    customers: [],
    credit_payments: [],
    purchase_orders: [],
    expenses: [],
    reconciliations: [],
    users: [],
    audit_logs: [],
    settings: { ...DEFAULT_SETTINGS },
    nextMedicineId: 1,
    nextBatchId: 1,
    nextReceiptId: 1,
    nextLogId: 1,
    nextCustomerId: 1,
    nextCreditPaymentId: 1,
    nextPoId: 1,
    nextExpenseId: 1,
    nextReconciliationId: 1,
    nextUserId: 1,
    nextAuditId: 1,
  };
}

function normalizeState(parsed: Record<string, unknown>): PersistedState {
  let nextBatchId = Math.max(1, Number(parsed.nextBatchId) || 1);

  const medicinesRaw = Array.isArray(parsed.medicines) ? parsed.medicines : [];
  const medicines: Medicine[] = medicinesRaw
    .map((m) => {
      const raw = m as Partial<Medicine>;
      const fallbackQty = Number.isFinite(Number(raw.quantity))
        ? Math.max(0, Math.round(Number(raw.quantity)))
        : 0;
      const fallbackCost = Number.isFinite(Number(raw.cost_price))
        ? roundMoney(Math.max(0, Number(raw.cost_price)))
        : 0;
      const fallbackExpiry = String(raw.expiry ?? todayIso());
      const fallbackBatchNo = String(raw.batch ?? '');

      let batches: MedicineBatch[] = [];
      if (Array.isArray(raw.batches) && raw.batches.length > 0) {
        batches = raw.batches.map((b) => {
          const bid = Number(b.id) || nextBatchId++;
          if (bid >= nextBatchId) nextBatchId = bid + 1;
          return {
            id: bid,
            batch_no: String(b.batch_no ?? ''),
            expiry: String(b.expiry ?? fallbackExpiry),
            quantity: Number.isFinite(Number(b.quantity))
              ? Math.max(0, Math.round(Number(b.quantity)))
              : 0,
            cost_price: Number.isFinite(Number(b.cost_price))
              ? roundMoney(Math.max(0, Number(b.cost_price)))
              : fallbackCost,
          };
        });
      } else {
        batches = [
          {
            id: nextBatchId++,
            batch_no: fallbackBatchNo,
            expiry: fallbackExpiry,
            quantity: fallbackQty,
            cost_price: fallbackCost,
          },
        ];
      }

      const med: Medicine = {
        id: Number(raw.id) || 0,
        name: String(raw.name ?? ''),
        category: String(raw.category ?? 'Other') || 'Other',
        manufacturer: String(raw.manufacturer ?? ''),
        supplier: String(raw.supplier ?? ''),
        barcode: String(raw.barcode ?? ''),
        batch: fallbackBatchNo,
        expiry: fallbackExpiry,
        quantity: fallbackQty,
        reorder_level:
          raw.reorder_level === null || raw.reorder_level === undefined
            ? null
            : Number.isFinite(Number(raw.reorder_level))
            ? Math.max(0, Math.round(Number(raw.reorder_level)))
            : null,
        cost_price: fallbackCost,
        price: Number.isFinite(Number(raw.price))
          ? roundMoney(Math.max(0, Number(raw.price)))
          : 0,
        batches,
      };
      syncMedicineFromBatches(med);
      return med;
    })
    .filter((m) => m.id > 0 && m.name.trim().length > 0);

  let receipts: Receipt[] = [];
  if (Array.isArray(parsed.receipts)) {
    receipts = (parsed.receipts as Receipt[])
      .map((r) => ({
        id: Number(r.id) || 0,
        receipt_no: r.receipt_no || formatReceiptNo(Number(r.id) || 0),
        items: Array.isArray(r.items)
          ? r.items.map((it) => ({
              medicine_id: it.medicine_id ?? null,
              name: String(it.name ?? ''),
              quantity: Number(it.quantity) || 0,
              unit_cost: roundMoney(Number(it.unit_cost) || 0),
              unit_price: roundMoney(Number(it.unit_price) || 0),
              total: roundMoney(Number(it.total) || 0),
              cost_total: roundMoney(Number(it.cost_total) || 0),
              profit: roundMoney(Number(it.profit) || 0),
              batch_allocations: Array.isArray(it.batch_allocations)
                ? it.batch_allocations
                : undefined,
            }))
          : [],
        subtotal: roundMoney(Number(r.subtotal) || 0),
        discount: roundMoney(Number(r.discount) || 0),
        total: roundMoney(Number(r.total) || 0),
        cost_total: roundMoney(Number(r.cost_total) || 0),
        profit: roundMoney(Number(r.profit) || 0),
        payment_method: PAYMENT_METHODS.includes(r.payment_method)
          ? r.payment_method
          : 'Cash',
        customer_id: r.customer_id ?? null,
        customer_name: String(r.customer_name ?? ''),
        note: String(r.note ?? ''),
        sold_at: String(r.sold_at ?? formatTimestamp(new Date())),
        refunded: Boolean(r.refunded),
        refunded_at: r.refunded_at ? String(r.refunded_at) : null,
        refund_reason: String(r.refund_reason ?? ''),
        cash_tendered: roundMoney(Math.max(0, Number(r.cash_tendered) || 0)),
        change_due: roundMoney(Math.max(0, Number(r.change_due) || 0)),
        served_by: String(r.served_by ?? ''),
        discount_approved_by: String(r.discount_approved_by ?? ''),
      }))
      .filter((r) => r.id > 0 && r.items.length > 0);
  } else if (Array.isArray(parsed.sales)) {
    receipts = (parsed.sales as LegacySale[])
      .map((s) => {
        const id = Number(s.id) || 0;
        const total = roundMoney(Number(s.total) || 0);
        return {
          id,
          receipt_no: formatReceiptNo(id),
          items: [
            {
              medicine_id: s.medicine_id ?? null,
              name: String(s.name ?? ''),
              quantity: Number(s.quantity) || 0,
              unit_cost: 0,
              unit_price: roundMoney(Number(s.unit_price) || 0),
              total,
              cost_total: 0,
              profit: total,
            },
          ],
          subtotal: total,
          discount: 0,
          total,
          cost_total: 0,
          profit: total,
          payment_method: 'Cash' as PaymentMethod,
          customer_id: null,
          customer_name: '',
          note: '',
          sold_at: String(s.sold_at ?? formatTimestamp(new Date())),
          refunded: false,
          refunded_at: null,
          refund_reason: '',
          cash_tendered: 0,
          change_due: 0,
          served_by: '',
          discount_approved_by: '',
        };
      })
      .filter((r) => r.id > 0);
  }

  const stock_logs: StockLogEntry[] = (
    Array.isArray(parsed.stock_logs) ? (parsed.stock_logs as StockLogEntry[]) : []
  )
    .map((l) => ({
      id: Number(l.id) || 0,
      medicine_id: l.medicine_id ?? null,
      medicine_name: String(l.medicine_name ?? ''),
      type: l.type,
      delta: Number(l.delta) || 0,
      balance_after: Number(l.balance_after) || 0,
      note: String(l.note ?? ''),
      created_at: String(l.created_at ?? formatTimestamp(new Date())),
    }))
    .filter((l) => l.id > 0);

  const customers: Customer[] = (
    Array.isArray(parsed.customers) ? (parsed.customers as Customer[]) : []
  )
    .map((c) => ({
      id: Number(c.id) || 0,
      name: String(c.name ?? ''),
      phone: String(c.phone ?? ''),
      note: String(c.note ?? ''),
      balance: roundMoney(Math.max(0, Number(c.balance) || 0)),
      created_at: String(c.created_at ?? formatTimestamp(new Date())),
    }))
    .filter((c) => c.id > 0 && c.name.trim().length > 0);

  const credit_payments: CreditPayment[] = (
    Array.isArray(parsed.credit_payments)
      ? (parsed.credit_payments as CreditPayment[])
      : []
  )
    .map((p) => ({
      id: Number(p.id) || 0,
      customer_id: Number(p.customer_id) || 0,
      customer_name: String(p.customer_name ?? ''),
      amount: roundMoney(Math.max(0, Number(p.amount) || 0)),
      method: REPAYMENT_METHODS.includes(p.method) ? p.method : 'Cash',
      note: String(p.note ?? ''),
      paid_at: String(p.paid_at ?? formatTimestamp(new Date())),
    }))
    .filter((p) => p.id > 0);

  const purchase_orders: PurchaseOrder[] = (
    Array.isArray(parsed.purchase_orders)
      ? (parsed.purchase_orders as PurchaseOrder[])
      : []
  )
    .map((po): PurchaseOrder => ({
      id: Number(po.id) || 0,
      po_no: po.po_no || formatPoNo(Number(po.id) || 0),
      supplier: String(po.supplier ?? 'Unassigned'),
      items: Array.isArray(po.items) ? po.items : [],
      total_cost: roundMoney(Number(po.total_cost) || 0),
      status:
        po.status === 'received' || po.status === 'cancelled'
          ? po.status
          : 'ordered',
      note: String(po.note ?? ''),
      created_at: String(po.created_at ?? formatTimestamp(new Date())),
      received_at: po.received_at ? String(po.received_at) : null,
    }))
    .filter((po) => po.id > 0);

  const expenses: Expense[] = (
    Array.isArray(parsed.expenses) ? (parsed.expenses as Expense[]) : []
  )
    .map((e) => ({
      id: Number(e.id) || 0,
      category: EXPENSE_CATEGORIES.includes(e.category) ? e.category : 'Other',
      amount: roundMoney(Math.max(0, Number(e.amount) || 0)),
      payment_method: REPAYMENT_METHODS.includes(e.payment_method)
        ? e.payment_method
        : 'Cash',
      note: String(e.note ?? ''),
      spent_at: String(e.spent_at ?? formatTimestamp(new Date())),
    }))
    .filter((e) => e.id > 0);

  const reconciliations: CashReconciliation[] = (
    Array.isArray(parsed.reconciliations)
      ? (parsed.reconciliations as CashReconciliation[])
      : []
  )
    .map((rc) => ({
      id: Number(rc.id) || 0,
      date: String(rc.date ?? todayIso()),
      opening_float: roundMoney(Number(rc.opening_float) || 0),
      cash_sales: roundMoney(Number(rc.cash_sales) || 0),
      cash_credit_payments: roundMoney(Number(rc.cash_credit_payments) || 0),
      cash_expenses: roundMoney(Number(rc.cash_expenses) || 0),
      cash_refunds: roundMoney(Number(rc.cash_refunds) || 0),
      expected_cash: roundMoney(Number(rc.expected_cash) || 0),
      counted_cash: roundMoney(Number(rc.counted_cash) || 0),
      variance: roundMoney(Number(rc.variance) || 0),
      note: String(rc.note ?? ''),
      closed_at: String(rc.closed_at ?? formatTimestamp(new Date())),
    }))
    .filter((rc) => rc.id > 0);

  const users: StaffUser[] = (Array.isArray(parsed.users) ? (parsed.users as StaffUser[]) : [])
    .map((u) => ({
      id: Number(u.id) || 0,
      name: String(u.name ?? '').trim(),
      role: (ROLES as readonly string[]).includes(u.role) ? u.role : 'Staff',
      pin_hash: String(u.pin_hash ?? ''),
      pin_salt: String(u.pin_salt ?? ''),
      active: u.active !== false,
      failed_attempts: Math.max(0, Number(u.failed_attempts) || 0),
      locked_until: u.locked_until ? Number(u.locked_until) || null : null,
      created_at: String(u.created_at ?? formatTimestamp(new Date())),
      last_login_at: u.last_login_at ? String(u.last_login_at) : null,
    }))
    .filter((u) => u.id > 0 && u.name.length > 0 && u.pin_hash.length > 0);

  const audit_logs: AuditEntry[] = (
    Array.isArray(parsed.audit_logs) ? (parsed.audit_logs as AuditEntry[]) : []
  )
    .map((a) => ({
      id: Number(a.id) || 0,
      at: String(a.at ?? formatTimestamp(new Date())),
      user_id: a.user_id === null || a.user_id === undefined ? null : Number(a.user_id) || null,
      user_name: String(a.user_name ?? ''),
      action: String(a.action ?? ''),
      details: String(a.details ?? ''),
    }))
    .filter((a) => a.id > 0 && a.action.length > 0);

  const settingsObj =
    parsed.settings && typeof parsed.settings === 'object'
      ? (parsed.settings as Partial<Record<SettingKey, string>>)
      : {};

  return {
    version: 3,
    medicines,
    receipts,
    stock_logs,
    customers,
    credit_payments,
    purchase_orders,
    expenses,
    reconciliations,
    users,
    audit_logs,
    settings: {
      ...DEFAULT_SETTINGS,
      ...Object.fromEntries(
        Object.entries(settingsObj).map(([k, v]) => [k, String(v ?? '')])
      ),
    } as Record<SettingKey, string>,
    nextMedicineId: Math.max(
      Number(parsed.nextMedicineId) || 1,
      medicines.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextBatchId,
    nextReceiptId: Math.max(
      Number(parsed.nextReceiptId) || Number(parsed.nextSaleId) || 1,
      receipts.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextLogId: Math.max(
      Number(parsed.nextLogId) || 1,
      stock_logs.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextCustomerId: Math.max(
      Number(parsed.nextCustomerId) || 1,
      customers.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextCreditPaymentId: Math.max(
      Number(parsed.nextCreditPaymentId) || 1,
      credit_payments.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextPoId: Math.max(
      Number(parsed.nextPoId) || 1,
      purchase_orders.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextExpenseId: Math.max(
      Number(parsed.nextExpenseId) || 1,
      expenses.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextReconciliationId: Math.max(
      Number(parsed.nextReconciliationId) || 1,
      reconciliations.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextUserId: Math.max(
      Number(parsed.nextUserId) || 1,
      users.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
    nextAuditId: Math.max(
      Number(parsed.nextAuditId) || 1,
      audit_logs.reduce((m, x) => Math.max(m, x.id), 0) + 1
    ),
  };
}

export interface MedicineInput {
  name: string;
  category: string;
  manufacturer: string;
  supplier: string;
  barcode: string;
  batch: string;
  expiry: string;
  quantity: string | number;
  reorder_level: string | number | null;
  cost_price: string | number;
  price: string | number;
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
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        return normalizeState(parsed);
      } catch {
        // Never silently overwrite unreadable records: keep a copy so they can be recovered.
        try {
          window.localStorage.setItem(`${STORAGE_KEY}_corrupt_${Date.now()}`, raw);
        } catch {
          /* storage full — nothing more we can do here */
        }
        return defaultState();
      }
    } catch {
      return defaultState();
    }
  }

  /** True when the most recent save to device storage failed (e.g. storage full). */
  lastSaveFailed = false;

  private persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      if (this.lastSaveFailed) {
        this.lastSaveFailed = false;
        window.dispatchEvent(new CustomEvent(STORAGE_ERROR_EVENT, { detail: { failed: false } }));
      }
    } catch (err) {
      // Storage full or blocked: tell the UI so the user can back up before records are lost.
      this.lastSaveFailed = true;
      try {
        window.dispatchEvent(
          new CustomEvent(STORAGE_ERROR_EVENT, { detail: { failed: true, message: String(err) } })
        );
      } catch {
        /* no window events available (tests) */
      }
    }
  }

  private recordLog(
    medicineId: number | null,
    medicineName: string,
    type: StockLogType,
    delta: number,
    balanceAfter: number,
    note: string
  ): void {
    this.state.stock_logs.push({
      id: this.state.nextLogId++,
      medicine_id: medicineId,
      medicine_name: medicineName,
      type,
      delta,
      balance_after: balanceAfter,
      note: note.trim(),
      created_at: formatTimestamp(new Date()),
    });
  }


  // ------------------------------------------------------ staff & sessions
  /** Signed-in staff member (in memory only; never persisted). */
  private currentUserId: number | null = null;
  /** Admin/Manager who approved a one-off protected action on this device. */
  private elevatedUserId: number | null = null;

  /** Staff accounts are on once at least one account exists. Otherwise the app runs in single-user mode. */
  staffMode(): boolean {
    return this.state.users.some((u) => u.active);
  }

  users(): PublicUser[] {
    return this.state.users
      .map(({ pin_hash: _h, pin_salt: _s, ...u }) => ({ ...u }))
      .sort(
        (a, b) =>
          Number(b.active) - Number(a.active) ||
          ROLES.indexOf(a.role) - ROLES.indexOf(b.role) ||
          a.name.localeCompare(b.name)
      );
  }

  currentUser(): PublicUser | null {
    if (this.currentUserId === null) return null;
    return this.users().find((u) => u.id === this.currentUserId && u.active) ?? null;
  }

  approver(): PublicUser | null {
    if (this.elevatedUserId === null) return null;
    return this.users().find((u) => u.id === this.elevatedUserId && u.active) ?? null;
  }

  /** True if the signed-in user (or a current approver) may perform `action`. Always true in single-user mode. */
  can(action: Action): boolean {
    if (!this.staffMode()) return true;
    const cur = this.currentUser();
    if (cur && roleCan(cur.role, action)) return true;
    const ap = this.approver();
    return !!ap && roleCan(ap.role, action);
  }

  /** Users who could approve `action` on someone else's behalf. */
  approversFor(action: Action): PublicUser[] {
    return this.users().filter((u) => u.active && roleCan(u.role, action));
  }

  private assertCan(action: Action): void {
    if (this.can(action)) return;
    const role = this.currentUser()?.role ?? 'Staff';
    throw new PermissionDeniedError(role, action);
  }

  private actorName(): string {
    const cur = this.currentUser();
    const ap = this.approver();
    if (!cur) return '';
    return ap && ap.id !== cur.id ? `${cur.name} (approved by ${ap.name})` : cur.name;
  }

  audit(action: string, details = ''): void {
    if (!this.staffMode() && !['staff_enabled', 'backup_restored'].includes(action)) {
      // In single-user mode the activity log still records the most sensitive actions.
      if (!['refund', 'medicine_deleted', 'price_changed', 'stock_adjusted', 'settings_saved', 'backup_exported', 'day_closed', 'expense_deleted', 'discount_given'].includes(action)) {
        return;
      }
    }
    const cur = this.currentUser();
    this.state.audit_logs.push({
      id: this.state.nextAuditId++,
      at: formatTimestamp(new Date()),
      user_id: cur?.id ?? null,
      user_name: this.actorName() || (this.staffMode() ? 'Unknown' : 'Owner'),
      action,
      details: details.trim(),
    });
    if (this.state.audit_logs.length > AUDIT_LIMIT) {
      this.state.audit_logs.splice(0, this.state.audit_logs.length - AUDIT_LIMIT);
    }
  }

  auditLog(params?: { query?: string; limit?: number }): AuditEntry[] {
    const q = (params?.query ?? '').trim().toLowerCase();
    let rows = this.state.audit_logs.slice().reverse();
    if (q) {
      rows = rows.filter(
        (a) =>
          a.action.toLowerCase().includes(q) ||
          a.user_name.toLowerCase().includes(q) ||
          a.details.toLowerCase().includes(q)
      );
    }
    return rows.slice(0, params?.limit ?? 300);
  }

  exportAuditCsv(): string {
    this.assertCan('view_audit_log');
    const header = ['Date/Time', 'User', 'Action', 'Details'];
    const lines = this.auditLog({ limit: AUDIT_LIMIT }).map((a) =>
      [a.at, a.user_name, a.action, a.details].map(csvEscape).join(',')
    );
    return [header.map(csvEscape).join(','), ...lines].join('\n');
  }

  private findUser(userId: number): StaffUser {
    const u = this.state.users.find((x) => x.id === userId);
    if (!u) throw new Error('Staff account not found');
    return u;
  }

  private activeAdmins(): StaffUser[] {
    return this.state.users.filter((u) => u.active && u.role === 'Admin');
  }

  /**
   * Create a staff account. The very first account must be an Admin (the owner); creating it turns
   * staff mode on, signs the owner in and replaces the old single shared PIN.
   */
  async createUser(name: string, role: Role, pin: string): Promise<PublicUser> {
    const cleanName = name.trim();
    if (!cleanName) throw new Error('Name is required');
    const first = !this.staffMode();
    if (first && role !== 'Admin') throw new Error('The first account must be the owner (Admin)');
    if (!first) this.assertCan('manage_users');
    if (this.state.users.some((u) => u.active && u.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error('Someone already has that name');
    }
    validatePinFormat(pin);
    const { hash, salt } = await hashPin(pin);
    const user: StaffUser = {
      id: this.state.nextUserId++,
      name: cleanName,
      role,
      pin_hash: hash,
      pin_salt: salt,
      active: true,
      failed_attempts: 0,
      locked_until: null,
      created_at: formatTimestamp(new Date()),
      last_login_at: first ? formatTimestamp(new Date()) : null,
    };
    this.state.users.push(user);
    if (first) {
      this.state.settings.admin_pin_hash = '';
      this.currentUserId = user.id;
      this.audit('staff_enabled', `Owner account created for ${cleanName}`);
    } else {
      this.audit('user_created', `${cleanName} (${role})`);
    }
    this.persist();
    return this.users().find((u) => u.id === user.id)!;
  }

  updateUser(userId: number, changes: { role?: Role; active?: boolean; name?: string }): void {
    this.assertCan('manage_users');
    const u = this.findUser(userId);
    const nextRole = changes.role ?? u.role;
    const nextActive = changes.active ?? u.active;
    const losingAdmin = u.role === 'Admin' && u.active && (nextRole !== 'Admin' || !nextActive);
    if (losingAdmin && this.activeAdmins().length <= 1) {
      throw new Error('Keep at least one active Admin account');
    }
    const notes: string[] = [];
    if (changes.name !== undefined && changes.name.trim() && changes.name.trim() !== u.name) {
      notes.push(`renamed ${u.name} → ${changes.name.trim()}`);
      u.name = changes.name.trim();
    }
    if (nextRole !== u.role) notes.push(`role ${u.role} → ${nextRole}`);
    if (nextActive !== u.active) notes.push(nextActive ? 'reactivated' : 'deactivated');
    u.role = nextRole;
    u.active = nextActive;
    if (!u.active && this.currentUserId === u.id) this.currentUserId = null;
    if (notes.length) this.audit('user_updated', `${u.name}: ${notes.join(', ')}`);
    this.persist();
  }

  async resetUserPin(userId: number, newPin: string): Promise<void> {
    const u = this.findUser(userId);
    if (this.currentUserId !== userId) this.assertCan('manage_users');
    validatePinFormat(newPin);
    const { hash, salt } = await hashPin(newPin);
    u.pin_hash = hash;
    u.pin_salt = salt;
    u.failed_attempts = 0;
    u.locked_until = null;
    this.audit('pin_changed', u.name);
    this.persist();
  }

  /** Seconds until this account can try again (0 = not locked). */
  lockRemaining(userId: number, now = Date.now()): number {
    const u = this.state.users.find((x) => x.id === userId);
    if (!u?.locked_until) return 0;
    return Math.max(0, Math.ceil((u.locked_until - now) / 1000));
  }

  /** Check a PIN with lockout after repeated failures. Does not change the session. */
  async checkUserPin(userId: number, pin: string, purpose = 'login'): Promise<PublicUser> {
    const u = this.findUser(userId);
    if (!u.active) throw new Error('This account is turned off');
    const wait = this.lockRemaining(userId);
    if (wait > 0) throw new Error(`Too many wrong PINs. Try again in ${formatWait(wait)}.`);
    const ok = await verifyPinHash(pin, u.pin_hash, u.pin_salt);
    if (!ok) {
      u.failed_attempts += 1;
      const lock = lockoutSeconds(u.failed_attempts);
      u.locked_until = lock > 0 ? Date.now() + lock * 1000 : null;
      this.audit(`${purpose}_failed`, `${u.name} (attempt ${u.failed_attempts})`);
      this.persist();
      throw new Error(
        lock > 0 ? `Wrong PIN. Locked for ${formatWait(lock)}.` : 'Wrong PIN. Please try again.'
      );
    }
    u.failed_attempts = 0;
    u.locked_until = null;
    return this.users().find((x) => x.id === u.id)!;
  }

  async login(userId: number, pin: string): Promise<PublicUser> {
    const user = await this.checkUserPin(userId, pin, 'login');
    const u = this.findUser(userId);
    u.last_login_at = formatTimestamp(new Date());
    this.currentUserId = userId;
    this.elevatedUserId = null;
    this.audit('login', user.name);
    this.persist();
    return user;
  }

  logout(reason: 'manual' | 'auto' = 'manual'): void {
    const cur = this.currentUser();
    if (cur) {
      this.audit(reason === 'auto' ? 'auto_lock' : 'logout', cur.name);
      this.persist();
    }
    this.currentUserId = null;
    this.elevatedUserId = null;
  }

  /** Let an Admin/Manager approve a protected action for the signed-in user until `clearApproval()`. */
  async approve(approverId: number, pin: string, action: Action): Promise<PublicUser> {
    const ap = await this.checkUserPin(approverId, pin, 'approval');
    if (!roleCan(ap.role, action)) {
      throw new Error(`${ap.name} (${ap.role}) cannot ${ACTION_LABELS[action]}`);
    }
    this.elevatedUserId = ap.id;
    this.audit('approval', `${ap.name} approved: ${ACTION_LABELS[action]}`);
    this.persist();
    return ap;
  }

  clearApproval(): void {
    this.elevatedUserId = null;
  }

  /** Largest discount the current user may give without approval. */
  discountLimit(subtotal: number): number {
    if (this.can('approve_discount')) return subtotal;
    return roundMoney((subtotal * this.intSetting('discount_limit_pct')) / 100);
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

  saveSettings(input: {
    pharmacy_name: string;
    currency: string;
    phone: string;
    address: string;
    low_stock: string;
    expiry_days: string;
    discount_limit_pct?: string;
    auto_lock_minutes?: string;
    receipt_footer?: string;
  }): void {
    this.assertCan('edit_settings');
    const cleanName = input.pharmacy_name.trim() || DEFAULT_SETTINGS.pharmacy_name;
    const cleanCurrency = input.currency.trim() || DEFAULT_SETTINGS.currency;
    if (
      !/^-?\d+$/.test(input.low_stock.trim()) ||
      !/^-?\d+$/.test(input.expiry_days.trim())
    ) {
      throw new Error('Thresholds must be whole numbers');
    }
    const lowStock = Number.parseInt(input.low_stock.trim(), 10);
    const expiryDays = Number.parseInt(input.expiry_days.trim(), 10);
    if (lowStock < 0 || expiryDays < 0) {
      throw new Error('Thresholds cannot be negative');
    }
    this.state.settings = {
      ...this.state.settings,
      pharmacy_name: cleanName,
      currency: cleanCurrency,
      phone: input.phone.trim(),
      address: input.address.trim(),
      low_stock: String(lowStock),
      expiry_days: String(expiryDays),
    };
    const extraInts: Array<['discount_limit_pct' | 'auto_lock_minutes', string | undefined, number]> = [
      ['discount_limit_pct', input.discount_limit_pct, 100],
      ['auto_lock_minutes', input.auto_lock_minutes, 240],
    ];
    for (const [key, raw, max] of extraInts) {
      if (raw === undefined) continue;
      const v = raw.trim() === '' ? 0 : Number.parseInt(raw.trim(), 10);
      if (!Number.isInteger(v) || v < 0 || v > max) {
        throw new Error(`${key === 'discount_limit_pct' ? 'Discount limit' : 'Auto-lock'} must be between 0 and ${max}`);
      }
      this.state.settings[key] = String(v);
    }
    if (input.receipt_footer !== undefined) {
      this.state.settings.receipt_footer = input.receipt_footer.trim().slice(0, 120);
    }
    this.audit('settings_saved', `Name: ${cleanName}, low stock ${lowStock}, expiry warning ${expiryDays} days`);
    this.persist();
  }

  // --------------------------------------------------------------- local PIN
  hasPin(): boolean {
    return this.state.settings.admin_pin_hash.length > 0;
  }

  verifyPin(pin: string): boolean {
    if (!this.hasPin()) return true;
    return hashLocalPin(pin) === this.state.settings.admin_pin_hash;
  }

  setPin(pin: string): void {
    const clean = pin.trim();
    if (!/^\d{4,6}$/.test(clean)) {
      throw new Error('PIN must be 4 to 6 digits');
    }
    this.state.settings.admin_pin_hash = hashLocalPin(clean);
    this.persist();
  }

  clearPin(): void {
    this.state.settings.admin_pin_hash = '';
    this.persist();
  }

  // --------------------------------------------------------------- medicines
  private static clean(input: MedicineInput) {
    const cleanName = (input.name || '').trim();
    if (!cleanName) {
      throw new Error('Medicine name is required');
    }
    const cleanExpiry = parseDate(input.expiry);

    const qtyStr = String(input.quantity ?? '').trim() || '0';
    if (!/^-?\d+$/.test(qtyStr)) {
      throw new Error('Quantity must be a whole number');
    }
    const quantity = Number.parseInt(qtyStr, 10);
    if (quantity < 0) {
      throw new Error('Quantity cannot be negative');
    }

    let reorder_level: number | null = null;
    const reorderStr =
      input.reorder_level === null || input.reorder_level === undefined
        ? ''
        : String(input.reorder_level).trim();
    if (reorderStr !== '') {
      if (!/^-?\d+$/.test(reorderStr)) {
        throw new Error('Reorder level must be a whole number');
      }
      reorder_level = Number.parseInt(reorderStr, 10);
      if (reorder_level < 0) {
        throw new Error('Reorder level cannot be negative');
      }
    }

    const costStr = String(input.cost_price ?? '').trim() || '0';
    const cost_price = Number(costStr);
    if (!Number.isFinite(cost_price) || cost_price < 0) {
      throw new Error('Cost price must be a non-negative number');
    }

    const priceStr = String(input.price ?? '').trim() || '0';
    const price = Number(priceStr);
    if (!Number.isFinite(price) || price < 0) {
      throw new Error('Selling price must be a non-negative number');
    }

    return {
      name: cleanName,
      category: (input.category || 'Other').trim() || 'Other',
      manufacturer: (input.manufacturer || '').trim(),
      supplier: (input.supplier || '').trim(),
      barcode: (input.barcode || '').trim(),
      batch: (input.batch || '').trim(),
      expiry: cleanExpiry,
      quantity,
      reorder_level,
      cost_price: roundMoney(cost_price),
      price: roundMoney(price),
    };
  }

  add(input: MedicineInput): number {
    this.assertCan('create_medicine');
    const values = PharmacyStore.clean(input);
    const id = this.state.nextMedicineId++;
    const med: Medicine = {
      id,
      ...values,
      batches: [
        {
          id: this.state.nextBatchId++,
          batch_no: values.batch,
          expiry: values.expiry,
          quantity: values.quantity,
          cost_price: values.cost_price,
        },
      ],
    };
    syncMedicineFromBatches(med);
    this.state.medicines.push(med);
    if (values.quantity > 0) {
      this.recordLog(
        id,
        values.name,
        'initial',
        values.quantity,
        values.quantity,
        values.batch ? `Opening stock (Batch ${values.batch})` : 'Opening stock'
      );
    }
    this.persist();
    return id;
  }

  update(medicineId: number, input: MedicineInput): void {
    this.assertCan('edit_medicine');
    const values = PharmacyStore.clean(input);
    const med = this.get(medicineId);
    if (!med) return;
    if (values.price !== med.price) {
      this.assertCan('edit_price');
      this.audit(
        'price_changed',
        `${med.name}: ${med.price.toFixed(2)} → ${values.price.toFixed(2)}`
      );
    }

    med.name = values.name;
    med.category = values.category;
    med.manufacturer = values.manufacturer;
    med.supplier = values.supplier;
    med.barcode = values.barcode;
    med.reorder_level = values.reorder_level;
    med.price = values.price;

    // Only modify batch details automatically when there is a single batch.
    if (med.batches.length <= 1) {
      const prevQty = med.quantity;
      med.batches = [
        {
          id: med.batches[0]?.id ?? this.state.nextBatchId++,
          batch_no: values.batch,
          expiry: values.expiry,
          quantity: values.quantity,
          cost_price: values.cost_price,
        },
      ];
      syncMedicineFromBatches(med);
      const delta = values.quantity - prevQty;
      if (delta !== 0) {
        this.recordLog(
          medicineId,
          values.name,
          'adjustment',
          delta,
          med.quantity,
          'Updated via medicine edit'
        );
      }
    } else {
      syncMedicineFromBatches(med);
    }
    this.persist();
  }

  get(medicineId: number): Medicine | null {
    return this.state.medicines.find((m) => m.id === medicineId) ?? null;
  }

  findByBarcode(barcode: string): Medicine | null {
    const q = barcode.trim().toLowerCase();
    if (!q) return null;
    return (
      this.state.medicines.find((m) => m.barcode && m.barcode.toLowerCase() === q) ??
      null
    );
  }

  effectiveReorderLevel(med: Medicine): number {
    return med.reorder_level !== null ? med.reorder_level : this.intSetting('low_stock');
  }

  /** Total non-expired units available to sell across all batches. */
  sellableQuantity(med: Medicine): number {
    const today = todayIso();
    return med.batches
      .filter((b) => b.quantity > 0 && b.expiry >= today)
      .reduce((sum, b) => sum + b.quantity, 0);
  }

  restock(
    medicineId: number,
    quantityRaw: string | number,
    opts?: { batch_no?: string; expiry?: string; cost_price?: string; note?: string }
  ): void {
    this.assertCan('receive_stock');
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

    const batchNo = (opts?.batch_no ?? '').trim();
    const expiry = opts?.expiry?.trim() ? parseDate(opts.expiry) : med.expiry;
    const costStr = (opts?.cost_price ?? '').trim();
    const unitCost =
      costStr !== '' && Number.isFinite(Number(costStr)) && Number(costStr) >= 0
        ? roundMoney(Number(costStr))
        : med.cost_price;

    // Match existing batch with same batch_no & expiry, otherwise create a new batch!
    const existing = med.batches.find(
      (b) => b.batch_no.toLowerCase() === batchNo.toLowerCase() && b.expiry === expiry
    );
    if (existing) {
      existing.quantity += quantity;
      if (costStr !== '') existing.cost_price = unitCost;
    } else {
      med.batches.push({
        id: this.state.nextBatchId++,
        batch_no: batchNo,
        expiry,
        quantity,
        cost_price: unitCost,
      });
    }

    syncMedicineFromBatches(med);
    const label = batchNo ? `Batch ${batchNo} (${formatDate(expiry)})` : `Exp ${formatDate(expiry)}`;
    const noteText = opts?.note?.trim()
      ? `${opts.note.trim()} · ${label}`
      : med.supplier
      ? `Supplier: ${med.supplier} · ${label}`
      : `Restocked · ${label}`;
    this.recordLog(med.id, med.name, 'restock', quantity, med.quantity, noteText);
    this.persist();
  }

  adjustStock(
    medicineId: number,
    mode: 'add' | 'remove',
    quantityRaw: string | number,
    reason: AdjustmentReason,
    note = '',
    batchId?: number
  ): number {
    this.assertCan('adjust_stock');
    const str = String(quantityRaw ?? '').trim();
    if (!/^-?\d+$/.test(str)) {
      throw new Error('Quantity must be a whole number');
    }
    const qty = Number.parseInt(str, 10);
    if (qty <= 0) {
      throw new Error('Quantity must be greater than zero');
    }
    const med = this.get(medicineId);
    if (!med) {
      throw new Error('Medicine not found');
    }

    if (mode === 'add') {
      const target =
        (batchId ? med.batches.find((b) => b.id === batchId) : undefined) ??
        med.batches[med.batches.length - 1];
      if (target) {
        target.quantity += qty;
      } else {
        med.batches.push({
          id: this.state.nextBatchId++,
          batch_no: med.batch,
          expiry: med.expiry,
          quantity: qty,
          cost_price: med.cost_price,
        });
      }
    } else {
      if (batchId) {
        const target = med.batches.find((b) => b.id === batchId);
        if (!target || target.quantity < qty) {
          throw new Error(`Not enough units in selected batch`);
        }
        target.quantity -= qty;
      } else {
        if (med.quantity < qty) {
          throw new Error(`Cannot remove more than ${med.quantity} units in stock`);
        }
        let rem = qty;
        for (const b of med.batches) {
          if (rem <= 0) break;
          const take = Math.min(b.quantity, rem);
          b.quantity -= take;
          rem -= take;
        }
      }
    }

    // Prune completely empty extra batches while preserving at least one batch record.
    if (med.batches.length > 1) {
      const nonEmpty = med.batches.filter((b) => b.quantity > 0);
      if (nonEmpty.length > 0) med.batches = nonEmpty;
    }

    syncMedicineFromBatches(med);
    const delta = mode === 'add' ? qty : -qty;
    const combinedNote = note.trim() ? `${reason} — ${note.trim()}` : reason;
    this.recordLog(med.id, med.name, 'adjustment', delta, med.quantity, combinedNote);
    this.audit('stock_adjusted', `${med.name}: ${delta > 0 ? '+' : ''}${delta} (${combinedNote})`);
    this.persist();
    return delta;
  }

  delete(medicineId: number): void {
    this.assertCan('delete_medicine');
    const med = this.get(medicineId);
    if (med) this.audit('medicine_deleted', `${med.name} (${med.quantity} units)`);
    this.state.medicines = this.state.medicines.filter((m) => m.id !== medicineId);
    this.persist();
  }

  status(med: Medicine): MedicineStatus {
    const today = todayIso();
    const soon = addDaysIso(today, this.intSetting('expiry_days'));
    const active = med.batches.filter((b) => b.quantity > 0);
    if (active.length === 0) {
      return med.expiry < today ? 'expired' : 'out';
    }
    const sellable = active.filter((b) => b.expiry >= today);
    if (sellable.length === 0) return 'expired';
    if (sellable.some((b) => b.expiry <= soon)) return 'expiring';
    const sellableTotal = sellable.reduce((s, b) => s + b.quantity, 0);
    if (sellableTotal <= this.effectiveReorderLevel(med)) return 'low';
    return 'ok';
  }

  list(query = '', filter: InventoryFilter = 'all'): Medicine[] {
    const q = query.trim().toLowerCase();
    let rows = this.state.medicines.slice();
    if (q) {
      rows = rows.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.barcode.toLowerCase().includes(q) ||
          m.manufacturer.toLowerCase().includes(q) ||
          m.supplier.toLowerCase().includes(q) ||
          m.batch.toLowerCase().includes(q) ||
          m.batches.some((b) => b.batch_no.toLowerCase().includes(q)) ||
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

  // ------------------------------------------------------ checkout & refunds
  checkout(params: {
    items: Array<{ medicineId: number; quantity: number }>;
    payment_method: PaymentMethod;
    customer_id?: number | null;
    discountRaw?: string;
    note?: string;
    /** Cash handed over by the customer, used to work out change. Optional. */
    cashTenderedRaw?: string;
  }): Receipt {
    this.assertCan('sell');
    if (params.items.length === 0) {
      throw new Error('Add at least one medicine to the cart');
    }

    let customer: Customer | null = null;
    if (params.payment_method === 'Credit') {
      if (!params.customer_id) {
        throw new Error('Select or add a customer for Credit sales');
      }
      customer = this.state.customers.find((c) => c.id === params.customer_id) ?? null;
      if (!customer) {
        throw new Error('Selected customer not found');
      }
    }

    const discountStr = (params.discountRaw ?? '').trim() || '0';
    const discount = Number(discountStr);
    if (!Number.isFinite(discount) || discount < 0) {
      throw new Error('Discount must be a non-negative number');
    }

    const today = todayIso();
    const verified: Array<{ med: Medicine; quantity: number }> = [];
    for (const line of params.items) {
      if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
        throw new Error('Quantities must be whole numbers greater than zero');
      }
      const med = this.get(line.medicineId);
      if (!med) {
        throw new Error('One of the medicines in your cart was not found');
      }
      const sellable = this.sellableQuantity(med);
      if (sellable <= 0) {
        throw new Error(`${med.name} has no unexpired stock available`);
      }
      if (line.quantity > sellable) {
        throw new Error(`Only ${sellable} sellable unit(s) of ${med.name} in stock`);
      }
      verified.push({ med, quantity: line.quantity });
    }

    const subtotal = roundMoney(
      verified.reduce((sum, v) => sum + v.quantity * v.med.price, 0)
    );
    if (discount > subtotal) {
      throw new Error('Discount cannot exceed subtotal');
    }
    let discountApprovedBy = '';
    if (discount > 0 && this.staffMode()) {
      const limit = this.discountLimit(subtotal);
      if (discount > limit + 0.0001) {
        throw new Error(
          `Discounts above ${this.intSetting('discount_limit_pct')}% need an Admin's approval`
        );
      }
      const cur = this.currentUser();
      const ap = this.approver();
      if (cur && !roleCan(cur.role, 'approve_discount') && ap) discountApprovedBy = ap.name;
    }

    const preTotal = roundMoney(subtotal - discount);
    const tenderedStr = (params.cashTenderedRaw ?? '').trim();
    let cashTendered = 0;
    if (tenderedStr !== '' && params.payment_method === 'Cash') {
      cashTendered = Number(tenderedStr);
      if (!Number.isFinite(cashTendered) || cashTendered < 0) {
        throw new Error('Cash received must be a non-negative number');
      }
      if (cashTendered + 0.0001 < preTotal) {
        throw new Error(`Cash received is short by ${roundMoney(preTotal - cashTendered).toFixed(2)}`);
      }
      cashTendered = roundMoney(cashTendered);
    }

    const receiptId = this.state.nextReceiptId++;
    const receiptNo = formatReceiptNo(receiptId);

    const receiptItems: ReceiptItem[] = verified.map(({ med, quantity }) => {
      // FEFO allocation across non-expired batches sorted by earliest expiry!
      const ordered = med.batches
        .filter((b) => b.quantity > 0 && b.expiry >= today)
        .sort((a, b) => a.expiry.localeCompare(b.expiry) || a.id - b.id);

      let rem = quantity;
      let costSum = 0;
      const allocations: BatchAllocation[] = [];
      for (const b of ordered) {
        if (rem <= 0) break;
        const take = Math.min(b.quantity, rem);
        b.quantity -= take;
        costSum += take * b.cost_price;
        allocations.push({
          batch_id: b.id,
          batch_no: b.batch_no,
          expiry: b.expiry,
          quantity: take,
          unit_cost: b.cost_price,
        });
        rem -= take;
      }

      if (med.batches.length > 1) {
        const nonEmpty = med.batches.filter((b) => b.quantity > 0);
        if (nonEmpty.length > 0) med.batches = nonEmpty;
      }
      syncMedicineFromBatches(med);

      const total = roundMoney(quantity * med.price);
      const cost_total = roundMoney(costSum);
      const unit_cost = roundMoney(cost_total / quantity);
      const profit = roundMoney(total - cost_total);

      const batchTag = allocations
        .map((a) => (a.batch_no ? `${a.batch_no}×${a.quantity}` : `${a.expiry}×${a.quantity}`))
        .join(', ');
      this.recordLog(
        med.id,
        med.name,
        'sale',
        -quantity,
        med.quantity,
        `Sold on ${receiptNo}${batchTag ? ` (${batchTag})` : ''}`
      );
      return {
        medicine_id: med.id,
        name: med.name,
        quantity,
        unit_cost,
        unit_price: med.price,
        total,
        cost_total,
        profit,
        batch_allocations: allocations,
      };
    });

    const total = roundMoney(subtotal - discount);
    const cost_total = roundMoney(receiptItems.reduce((sum, i) => sum + i.cost_total, 0));
    const profit = roundMoney(total - cost_total);

    if (customer) {
      customer.balance = roundMoney(customer.balance + total);
    }

    const receipt: Receipt = {
      id: receiptId,
      receipt_no: receiptNo,
      items: receiptItems,
      subtotal,
      discount: roundMoney(discount),
      total,
      cost_total,
      profit,
      payment_method: params.payment_method,
      customer_id: customer?.id ?? null,
      customer_name: customer?.name ?? '',
      note: (params.note ?? '').trim(),
      sold_at: formatTimestamp(new Date()),
      refunded: false,
      refunded_at: null,
      refund_reason: '',
      cash_tendered: cashTendered,
      change_due: cashTendered > 0 ? roundMoney(cashTendered - total) : 0,
      served_by: this.currentUser()?.name ?? '',
      discount_approved_by: discountApprovedBy,
    };

    this.state.receipts.push(receipt);
    if (receipt.discount > 0) {
      const pct = subtotal > 0 ? ((receipt.discount / subtotal) * 100).toFixed(1) : '0';
      this.audit(
        'discount_given',
        `${receiptNo}: ${receipt.discount.toFixed(2)} off ${subtotal.toFixed(2)} (${pct}%)${
          discountApprovedBy ? `, approved by ${discountApprovedBy}` : ''
        }`
      );
    }
    this.persist();
    return receipt;
  }

  refundReceipt(receiptId: number, reason = ''): Receipt {
    this.assertCan('refund');
    const receipt = this.state.receipts.find((r) => r.id === receiptId);
    if (!receipt) throw new Error('Receipt not found');
    if (receipt.refunded) throw new Error('This receipt has already been refunded');

    const cleanReason = reason.trim() || 'Customer refund';
    receipt.refunded = true;
    receipt.refunded_at = formatTimestamp(new Date());
    receipt.refund_reason = cleanReason;

    // Reverse customer credit balance if this was a Credit receipt.
    if (receipt.payment_method === 'Credit' && receipt.customer_id !== null) {
      const cust = this.state.customers.find((c) => c.id === receipt.customer_id);
      if (cust) {
        cust.balance = roundMoney(Math.max(0, cust.balance - receipt.total));
      }
    }

    for (const item of receipt.items) {
      if (item.medicine_id !== null) {
        const med = this.get(item.medicine_id);
        if (med) {
          if (item.batch_allocations && item.batch_allocations.length > 0) {
            for (const alloc of item.batch_allocations) {
              const existing = med.batches.find(
                (b) => b.id === alloc.batch_id || (b.batch_no === alloc.batch_no && b.expiry === alloc.expiry)
              );
              if (existing) {
                existing.quantity += alloc.quantity;
              } else {
                med.batches.push({
                  id: this.state.nextBatchId++,
                  batch_no: alloc.batch_no,
                  expiry: alloc.expiry,
                  quantity: alloc.quantity,
                  cost_price: alloc.unit_cost,
                });
              }
            }
          } else if (med.batches[0]) {
            med.batches[0].quantity += item.quantity;
          }
          syncMedicineFromBatches(med);
          this.recordLog(
            med.id,
            med.name,
            'refund',
            item.quantity,
            med.quantity,
            `Refund ${receipt.receipt_no} — ${cleanReason}`
          );
          continue;
        }
      }
      this.recordLog(
        null,
        item.name,
        'refund',
        item.quantity,
        0,
        `Refund ${receipt.receipt_no} (medicine removed)`
      );
    }

    this.audit('refund', `${receipt.receipt_no}: ${receipt.total.toFixed(2)} — ${cleanReason}`);
    this.persist();
    return receipt;
  }

  // ------------------------------------------------------- customer credit
  customers(): Customer[] {
    return this.state.customers
      .slice()
      .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  }

  creditPayments(customerId?: number): CreditPayment[] {
    let rows = this.state.credit_payments.slice();
    if (customerId !== undefined) {
      rows = rows.filter((p) => p.customer_id === customerId);
    }
    return rows.sort((a, b) => b.paid_at.localeCompare(a.paid_at) || b.id - a.id);
  }

  totalCreditOutstanding(): number {
    return roundMoney(this.state.customers.reduce((sum, c) => sum + c.balance, 0));
  }

  addCustomer(name: string, phone = '', note = ''): Customer {
    this.assertCan('add_customer');
    const cleanName = name.trim();
    if (!cleanName) throw new Error('Customer name is required');
    const customer: Customer = {
      id: this.state.nextCustomerId++,
      name: cleanName,
      phone: phone.trim(),
      note: note.trim(),
      balance: 0,
      created_at: formatTimestamp(new Date()),
    };
    this.state.customers.push(customer);
    this.persist();
    return customer;
  }

  recordCreditPayment(
    customerId: number,
    amountRaw: string,
    method: RepaymentMethod,
    note = ''
  ): CreditPayment {
    this.assertCan('record_credit_payment');
    const cust = this.state.customers.find((c) => c.id === customerId);
    if (!cust) throw new Error('Customer not found');
    const amount = Number(amountRaw.trim());
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Enter a payment amount greater than zero');
    }
    if (amount > cust.balance + 0.009) {
      throw new Error(`Amount exceeds balance of ${cust.balance.toFixed(2)}`);
    }
    const cleanAmount = roundMoney(Math.min(amount, cust.balance));
    cust.balance = roundMoney(Math.max(0, cust.balance - cleanAmount));
    const payment: CreditPayment = {
      id: this.state.nextCreditPaymentId++,
      customer_id: cust.id,
      customer_name: cust.name,
      amount: cleanAmount,
      method,
      note: note.trim(),
      paid_at: formatTimestamp(new Date()),
    };
    this.state.credit_payments.push(payment);
    this.audit('credit_payment', `${cust.name}: ${cleanAmount.toFixed(2)} by ${method}`);
    this.persist();
    return payment;
  }

  // ------------------------------------------------ purchase orders / reorder
  reorderSuggestions(): ReorderSuggestion[] {
    return this.state.medicines
      .filter((m) => {
        const s = this.status(m);
        return s === 'low' || s === 'out';
      })
      .map((med) => {
        const rl = Math.max(1, this.effectiveReorderLevel(med));
        const suggested = Math.max(rl * 2 - this.sellableQuantity(med), rl);
        return {
          med,
          supplier: med.supplier.trim() || 'Unassigned supplier',
          reorder_level: this.effectiveReorderLevel(med),
          suggested_qty: suggested,
          est_unit_cost: med.cost_price,
        };
      })
      .sort((a, b) => a.supplier.localeCompare(b.supplier) || a.med.name.localeCompare(b.med.name));
  }

  purchaseOrders(): PurchaseOrder[] {
    return this.state.purchase_orders
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
  }

  createPurchaseOrder(params: {
    supplier: string;
    items: PurchaseOrderItem[];
    note?: string;
  }): PurchaseOrder {
    this.assertCan('manage_purchase_orders');
    const valid = params.items.filter((i) => i.quantity > 0);
    if (valid.length === 0) throw new Error('Select at least one medicine to order');
    const id = this.state.nextPoId++;
    const po: PurchaseOrder = {
      id,
      po_no: formatPoNo(id),
      supplier: params.supplier.trim() || 'Unassigned supplier',
      items: valid.map((i) => ({
        ...i,
        unit_cost: roundMoney(Math.max(0, i.unit_cost)),
      })),
      total_cost: roundMoney(valid.reduce((s, i) => s + i.quantity * i.unit_cost, 0)),
      status: 'ordered',
      note: (params.note ?? '').trim(),
      created_at: formatTimestamp(new Date()),
      received_at: null,
    };
    this.state.purchase_orders.push(po);
    this.persist();
    return po;
  }

  receivePurchaseOrder(
    poId: number,
    batchDetails: Record<number, { batch_no: string; expiry: string; unit_cost: string }>
  ): PurchaseOrder {
    this.assertCan('manage_purchase_orders');
    const po = this.state.purchase_orders.find((p) => p.id === poId);
    if (!po) throw new Error('Purchase order not found');
    if (po.status !== 'ordered') throw new Error('Purchase order is already closed');

    for (const item of po.items) {
      const med = this.get(item.medicine_id);
      if (!med) continue;
      const d = batchDetails[item.medicine_id];
      const expiryIso = d?.expiry?.trim()
        ? parseDate(d.expiry)
        : addDaysIso(todayIso(), 365);
      this.restock(med.id, item.quantity, {
        batch_no: d?.batch_no?.trim() || '',
        expiry: expiryIso,
        cost_price: d?.unit_cost?.trim() || String(item.unit_cost),
        note: `Received ${po.po_no} (${po.supplier})`,
      });
    }

    po.status = 'received';
    po.received_at = formatTimestamp(new Date());
    this.persist();
    return po;
  }

  cancelPurchaseOrder(poId: number): void {
    this.assertCan('manage_purchase_orders');
    const po = this.state.purchase_orders.find((p) => p.id === poId);
    if (!po || po.status !== 'ordered') return;
    po.status = 'cancelled';
    this.persist();
  }

  // ------------------------------------------- expenses & cash reconciliation
  expenses(limit = 200): Expense[] {
    return this.state.expenses
      .slice()
      .sort((a, b) => b.spent_at.localeCompare(a.spent_at) || b.id - a.id)
      .slice(0, limit);
  }

  addExpense(params: {
    category: ExpenseCategory;
    amountRaw: string;
    payment_method: RepaymentMethod;
    note?: string;
  }): Expense {
    this.assertCan('manage_cash');
    const amount = Number(params.amountRaw.trim());
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Expense amount must be greater than zero');
    }
    const exp: Expense = {
      id: this.state.nextExpenseId++,
      category: params.category,
      amount: roundMoney(amount),
      payment_method: params.payment_method,
      note: (params.note ?? '').trim(),
      spent_at: formatTimestamp(new Date()),
    };
    this.state.expenses.push(exp);
    this.persist();
    return exp;
  }

  deleteExpense(expenseId: number): void {
    this.assertCan('manage_cash');
    const exp = this.state.expenses.find((e) => e.id === expenseId);
    if (exp) this.audit('expense_deleted', `${exp.category}: ${exp.amount.toFixed(2)}${exp.note ? ` (${exp.note})` : ''}`);
    this.state.expenses = this.state.expenses.filter((e) => e.id !== expenseId);
    this.persist();
  }

  dailyCashSummary(dateIso = todayIso()): DailyCashSummary {
    const isDay = (stamp: string) => stamp.slice(0, 10) === dateIso;
    let cash_sales = 0;
    let other_sales = 0;
    let credit_sales = 0;
    let cash_refunds = 0;

    for (const r of this.state.receipts) {
      if (isDay(r.sold_at)) {
        if (r.payment_method === 'Cash') cash_sales += r.total;
        else if (r.payment_method === 'Credit') credit_sales += r.total;
        else other_sales += r.total;
      }
      if (r.refunded && r.refunded_at && isDay(r.refunded_at) && r.payment_method === 'Cash') {
        cash_refunds += r.total;
      }
    }

    const cash_credit_payments = this.state.credit_payments
      .filter((p) => isDay(p.paid_at) && p.method === 'Cash')
      .reduce((sum, p) => sum + p.amount, 0);

    const cash_expenses = this.state.expenses
      .filter((e) => isDay(e.spent_at) && e.payment_method === 'Cash')
      .reduce((sum, e) => sum + e.amount, 0);

    return {
      date: dateIso,
      cash_sales: roundMoney(cash_sales),
      cash_credit_payments: roundMoney(cash_credit_payments),
      cash_expenses: roundMoney(cash_expenses),
      cash_refunds: roundMoney(cash_refunds),
      net_cash_flow: roundMoney(
        cash_sales + cash_credit_payments - cash_expenses - cash_refunds
      ),
      other_sales: roundMoney(other_sales),
      credit_sales: roundMoney(credit_sales),
    };
  }

  reconciliations(): CashReconciliation[] {
    return this.state.reconciliations
      .slice()
      .sort((a, b) => b.closed_at.localeCompare(a.closed_at) || b.id - a.id);
  }

  closeDay(params: {
    date: string;
    openingFloatRaw: string;
    countedCashRaw: string;
    note?: string;
  }): CashReconciliation {
    this.assertCan('manage_cash');
    const opening = Number((params.openingFloatRaw.trim() || '0'));
    const counted = Number(params.countedCashRaw.trim());
    if (!Number.isFinite(opening) || opening < 0) {
      throw new Error('Opening float must be a non-negative number');
    }
    if (!Number.isFinite(counted) || counted < 0) {
      throw new Error('Counted cash must be a non-negative number');
    }
    const cs = this.dailyCashSummary(params.date);
    const expected = roundMoney(opening + cs.net_cash_flow);
    const variance = roundMoney(counted - expected);
    const rec: CashReconciliation = {
      id: this.state.nextReconciliationId++,
      date: params.date,
      opening_float: roundMoney(opening),
      cash_sales: cs.cash_sales,
      cash_credit_payments: cs.cash_credit_payments,
      cash_expenses: cs.cash_expenses,
      cash_refunds: cs.cash_refunds,
      expected_cash: expected,
      counted_cash: roundMoney(counted),
      variance,
      note: (params.note ?? '').trim(),
      closed_at: formatTimestamp(new Date()),
    };
    this.state.reconciliations.push(rec);
    this.audit('day_closed', `${rec.date}: expected ${expected.toFixed(2)}, counted ${rec.counted_cash.toFixed(2)}, variance ${variance.toFixed(2)}`);
    this.persist();
    return rec;
  }

  // ----------------------------------------------------------------- queries
  receipts(limit = 300): Receipt[] {
    return this.state.receipts
      .slice()
      .sort((a, b) => b.sold_at.localeCompare(a.sold_at) || b.id - a.id)
      .slice(0, limit);
  }

  getReceipt(receiptId: number): Receipt | null {
    return this.state.receipts.find((r) => r.id === receiptId) ?? null;
  }

  stockLogs(params?: {
    medicineId?: number;
    type?: StockLogType | 'all';
    limit?: number;
  }): StockLogEntry[] {
    let rows = this.state.stock_logs.slice();
    if (params?.medicineId !== undefined) {
      rows = rows.filter((l) => l.medicine_id === params.medicineId);
    }
    if (params?.type && params.type !== 'all') {
      rows = rows.filter((l) => l.type === params.type);
    }
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
    return rows.slice(0, params?.limit ?? 300);
  }

  private totalsSince(dayIso: string): { count: number; total: number; profit: number } {
    let count = 0;
    let total = 0;
    let profit = 0;
    for (const r of this.state.receipts) {
      if (r.refunded) continue;
      if (r.sold_at >= dayIso) {
        count += 1;
        total += r.total;
        profit += r.profit;
      }
    }
    return { count, total: roundMoney(total), profit: roundMoney(profit) };
  }

  summary(): PharmacySummary {
    const rows = this.state.medicines;
    const statuses = rows.map((r) => this.status(r));
    const today = todayIso();
    const weekStart = weekStartIso();
    const monthStart = monthStartIso();

    const todaySales = this.totalsSince(today);
    const weekSales = this.totalsSince(weekStart);
    const monthSales = this.totalsSince(monthStart);

    return {
      medicines: rows.length,
      units: rows.reduce((sum, r) => sum + r.quantity, 0),
      value: roundMoney(rows.reduce((sum, r) => sum + r.quantity * r.price, 0)),
      cost_value: roundMoney(
        rows.reduce(
          (sum, r) =>
            sum + r.batches.reduce((bs, b) => bs + b.quantity * b.cost_price, 0),
          0
        )
      ),
      low: statuses.filter((s) => s === 'low' || s === 'out').length,
      expiring: statuses.filter((s) => s === 'expiring').length,
      expired: statuses.filter((s) => s === 'expired').length,
      credit_outstanding: this.totalCreditOutstanding(),
      open_pos: this.state.purchase_orders.filter((p) => p.status === 'ordered').length,
      today_count: todaySales.count,
      today_total: todaySales.total,
      today_profit: todaySales.profit,
      week_count: weekSales.count,
      week_total: weekSales.total,
      week_profit: weekSales.profit,
      month_count: monthSales.count,
      month_total: monthSales.total,
      month_profit: monthSales.profit,
    };
  }

  dailyTrend(days = 14): TrendPoint[] {
    const today = todayIso();
    const map = new Map<string, TrendPoint>();
    for (let i = days - 1; i >= 0; i--) {
      const key = addDaysIso(today, -i);
      const [, m, d] = key.split('-').map(Number);
      map.set(key, {
        key,
        label: `${pad2(d)} ${MONTHS_SHORT[m - 1]}`,
        revenue: 0,
        cost: 0,
        profit: 0,
        receipts: 0,
      });
    }
    for (const r of this.state.receipts) {
      if (r.refunded) continue;
      const point = map.get(r.sold_at.slice(0, 10));
      if (!point) continue;
      point.revenue = roundMoney(point.revenue + r.total);
      point.cost = roundMoney(point.cost + r.cost_total);
      point.profit = roundMoney(point.profit + r.profit);
      point.receipts += 1;
    }
    return Array.from(map.values());
  }

  monthlyTrend(months = 6): TrendPoint[] {
    const now = new Date();
    const map = new Map<string, TrendPoint>();
    for (let i = months - 1; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`;
      map.set(key, {
        key,
        label: `${MONTHS_SHORT[dt.getMonth()]} ${String(dt.getFullYear()).slice(-2)}`,
        revenue: 0,
        cost: 0,
        profit: 0,
        receipts: 0,
      });
    }
    for (const r of this.state.receipts) {
      if (r.refunded) continue;
      const point = map.get(r.sold_at.slice(0, 7));
      if (!point) continue;
      point.revenue = roundMoney(point.revenue + r.total);
      point.cost = roundMoney(point.cost + r.cost_total);
      point.profit = roundMoney(point.profit + r.profit);
      point.receipts += 1;
    }
    return Array.from(map.values());
  }

  profitReport(period: ReportPeriod): ProfitReport {
    const cutoff =
      period === 'today'
        ? todayIso()
        : period === 'week'
        ? weekStartIso()
        : period === 'month'
        ? monthStartIso()
        : '';

    const inRange = this.state.receipts.filter((r) => !cutoff || r.sold_at >= cutoff);
    const active = inRange.filter((r) => !r.refunded);
    const refunded = inRange.filter((r) => r.refunded);

    const revenue = roundMoney(active.reduce((s, r) => s + r.total, 0));
    const cost = roundMoney(active.reduce((s, r) => s + r.cost_total, 0));
    const discounts = roundMoney(active.reduce((s, r) => s + r.discount, 0));
    const profit = roundMoney(revenue - cost);
    const margin = revenue > 0 ? roundMoney((profit / revenue) * 100) : 0;
    const units_sold = active.reduce(
      (sum, r) => sum + r.items.reduce((s, it) => s + it.quantity, 0),
      0
    );

    const payMap = new Map<PaymentMethod, { count: number; total: number }>();
    for (const method of PAYMENT_METHODS) {
      payMap.set(method, { count: 0, total: 0 });
    }
    for (const r of active) {
      const entry = payMap.get(r.payment_method) ?? { count: 0, total: 0 };
      entry.count += 1;
      entry.total = roundMoney(entry.total + r.total);
      payMap.set(r.payment_method, entry);
    }

    const medMap = new Map<string, { name: string; quantity: number; revenue: number; profit: number }>();
    for (const r of active) {
      const ratio = r.subtotal > 0 ? r.total / r.subtotal : 1;
      for (const it of r.items) {
        const key = it.name.toLowerCase();
        const cur = medMap.get(key) ?? { name: it.name, quantity: 0, revenue: 0, profit: 0 };
        const effectiveRev = roundMoney(it.total * ratio);
        cur.quantity += it.quantity;
        cur.revenue = roundMoney(cur.revenue + effectiveRev);
        cur.profit = roundMoney(cur.profit + (effectiveRev - it.cost_total));
        medMap.set(key, cur);
      }
    }

    const top_medicines = Array.from(medMap.values())
      .sort((a, b) => b.profit - a.profit || b.revenue - a.revenue)
      .slice(0, 10);

    return {
      period,
      receipt_count: active.length,
      refund_count: refunded.length,
      refund_total: roundMoney(refunded.reduce((s, r) => s + r.total, 0)),
      units_sold,
      revenue,
      cost,
      discounts,
      profit,
      margin,
      by_payment: PAYMENT_METHODS.map((method) => ({
        method,
        ...(payMap.get(method) ?? { count: 0, total: 0 }),
      })).filter((p) => p.count > 0),
      top_medicines,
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

  // ------------------------------------------------ backup, restore & export
  exportBackupJson(): string {
    const payload: BackupPayload = {
      app: 'pharmacy-manager',
      version: 3,
      exported_at: formatTimestamp(new Date()),
      data: this.state,
    };
    return JSON.stringify(payload, null, 2);
  }

  parseBackupJson(rawText: string): {
    state: PersistedState;
    exportedAt: string;
    counts: { medicines: number; receipts: number; logs: number };
  } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error('This file is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Backup file format is invalid.');
    }
    const obj = parsed as Record<string, unknown>;
    const rawData =
      obj.data && typeof obj.data === 'object'
        ? (obj.data as Record<string, unknown>)
        : obj;
    if (!Array.isArray(rawData.medicines)) {
      throw new Error('Backup file is missing medicine records.');
    }
    const state = normalizeState(rawData);
    return {
      state,
      exportedAt: typeof obj.exported_at === 'string' ? obj.exported_at : 'Unknown date',
      counts: {
        medicines: state.medicines.length,
        receipts: state.receipts.length,
        logs: state.stock_logs.length,
      },
    };
  }

  restoreState(newState: PersistedState, source = 'file'): void {
    this.assertCan('restore_backup');
    const by = this.actorName() || 'Owner';
    const keepUser = this.currentUserId;
    this.state = newState;
    // Stay signed in only if the same account exists in the restored data.
    this.currentUserId =
      keepUser !== null && newState.users.some((u) => u.id === keepUser && u.active) ? keepUser : null;
    this.elevatedUserId = null;
    this.state.audit_logs.push({
      id: this.state.nextAuditId++,
      at: formatTimestamp(new Date()),
      user_id: this.currentUserId,
      user_name: by,
      action: 'backup_restored',
      details: `Restored from ${source}`,
    });
    this.persist();
  }

  /** Record that a backup was downloaded (plain or encrypted). */
  noteBackupExported(encrypted: boolean): void {
    this.assertCan('backup');
    this.audit('backup_exported', encrypted ? 'Encrypted backup file' : 'Unencrypted backup file');
    this.persist();
  }

  counts(): { medicines: number; receipts: number } {
    return { medicines: this.state.medicines.length, receipts: this.state.receipts.length };
  }

  exportMedicinesCsv(): string {
    this.assertCan('export_data');
    const header = [
      'Name',
      'Barcode',
      'Category',
      'Manufacturer',
      'Supplier',
      'Batches',
      'Soonest Expiry',
      'Total Quantity',
      'Reorder Level',
      'Avg Cost Price',
      'Selling Price',
      'Status',
    ];
    const lines = this.list('', 'all').map((m) =>
      [
        m.name,
        m.barcode,
        m.category,
        m.manufacturer,
        m.supplier,
        m.batches.map((b) => `${b.batch_no || 'N/A'}(${b.quantity}@${b.expiry})`).join('; '),
        m.expiry,
        m.quantity,
        this.effectiveReorderLevel(m),
        m.cost_price.toFixed(2),
        m.price.toFixed(2),
        this.status(m),
      ]
        .map(csvEscape)
        .join(',')
    );
    return [header.map(csvEscape).join(','), ...lines].join('\n');
  }

  exportReceiptsCsv(): string {
    this.assertCan('export_data');
    const header = [
      'Receipt No',
      'Date/Time',
      'Status',
      'Payment Method',
      'Customer',
      'Items',
      'Subtotal',
      'Discount',
      'Total',
      'Cost',
      'Profit',
      'Note',
      'Refund Reason',
    ];
    const lines = this.receipts(5000).map((r) =>
      [
        r.receipt_no,
        r.sold_at,
        r.refunded ? 'Refunded' : 'Completed',
        r.payment_method,
        r.customer_name,
        r.items.map((it) => `${it.name} x${it.quantity}`).join('; '),
        r.subtotal.toFixed(2),
        r.discount.toFixed(2),
        r.total.toFixed(2),
        r.cost_total.toFixed(2),
        r.profit.toFixed(2),
        r.note,
        r.refund_reason,
      ]
        .map(csvEscape)
        .join(',')
    );
    return [header.map(csvEscape).join(','), ...lines].join('\n');
  }

  exportStockLogsCsv(): string {
    this.assertCan('export_data');
    const header = ['Date/Time', 'Medicine', 'Type', 'Change', 'Balance After', 'Note'];
    const lines = this.stockLogs({ limit: 5000 }).map((l) =>
      [l.created_at, l.medicine_name, l.type, l.delta, l.balance_after, l.note]
        .map(csvEscape)
        .join(',')
    );
    return [header.map(csvEscape).join(','), ...lines].join('\n');
  }

  loadSampleData(): void {
    const today = todayIso();
    const samples = [
      { name: 'Paracetamol 500mg', barcode: '200000000001', category: 'Analgesic', manufacturer: 'Sample Pharma A', supplier: 'Demo Wholesale 1', batch: 'PC2401', days: 420, qty: 120, reorder: 25, cost: 0.3, price: 0.5 },
      { name: 'Amoxicillin 500mg', barcode: '200000000002', category: 'Antibiotic', manufacturer: 'Sample Pharma B', supplier: 'Demo Wholesale 2', batch: 'AM8812', days: 300, qty: 8, reorder: 15, cost: 1.4, price: 2.2 },
      { name: 'Artemether/Lumefantrine', barcode: '200000000003', category: 'Antimalarial', manufacturer: 'Sample Pharma C', supplier: 'Demo Wholesale 3', batch: 'AL0931', days: 45, qty: 36, reorder: 10, cost: 18.0, price: 25.0 },
      { name: 'Amlodipine 5mg', barcode: '200000000004', category: 'Antihypertensive', manufacturer: 'Sample Pharma D', supplier: 'Demo Wholesale 4', batch: 'AD5520', days: 540, qty: 60, reorder: 12, cost: 1.15, price: 1.8 },
      { name: 'Metformin 500mg', barcode: '200000000005', category: 'Antidiabetic', manufacturer: 'Sample Pharma E', supplier: 'Demo Wholesale 5', batch: 'MF1207', days: -5, qty: 40, reorder: 10, cost: 0.75, price: 1.2 },
      { name: 'Vitamin C 1000mg', barcode: '200000000006', category: 'Vitamin / Supplement', manufacturer: 'Sample Pharma F', supplier: 'Demo Wholesale 1', batch: 'VC3304', days: 700, qty: 95, reorder: 20, cost: 0.55, price: 0.9 },
      { name: 'Cough syrup 100ml', barcode: '200000000007', category: 'Cough & Cold', manufacturer: 'Sample Pharma G', supplier: 'Demo Wholesale 6', batch: 'CS7701', days: 210, qty: 4, reorder: 10, cost: 13.0, price: 18.5 },
      { name: 'ORS sachets', barcode: '200000000008', category: 'Gastrointestinal', manufacturer: 'Sample Pharma A', supplier: 'Demo Wholesale 1', batch: 'OR6605', days: 365, qty: 150, reorder: 30, cost: 0.95, price: 1.5 },
    ];
    for (const s of samples) {
      const id = this.add({
        name: s.name,
        barcode: s.barcode,
        category: s.category,
        manufacturer: s.manufacturer,
        supplier: s.supplier,
        batch: s.batch,
        expiry: addDaysIso(today, s.days),
        quantity: s.qty,
        reorder_level: s.reorder,
        cost_price: s.cost,
        price: s.price,
      });
      // Add a second realistic batch on Paracetamol so FEFO is immediately visible.
      if (s.name === 'Paracetamol 500mg') {
        this.restock(id, 50, {
          batch_no: 'PC2409',
          expiry: addDaysIso(today, 95),
          cost_price: '0.32',
          note: 'Second batch (FEFO demo)',
        });
      }
    }
  }
}
