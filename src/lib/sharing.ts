/**
 * Plain-text receipts, WhatsApp share links and credit-aging, ported from the shop tracker
 * (inventory-profit-tracker/shared/src/logic/{receipt,credit}.ts).
 */
import type { Customer, Receipt } from './pharmacyStore';

// -------------------------------------------------------------------- WhatsApp

/** Normalise a Ghana phone number to international format for WhatsApp (024… → 23324…). */
export function toWhatsAppNumber(phone: string, countryCode = '233'): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith(countryCode)) return digits;
  if (digits.startsWith('0')) return countryCode + digits.slice(1);
  if (digits.length === 9) return countryCode + digits; // 24xxxxxxx typed without the 0
  return digits;
}

/** WhatsApp share link. The user reviews and presses send inside WhatsApp. */
export function whatsAppLink(text: string, phone?: string): string {
  const num = phone ? toWhatsAppNumber(phone) : '';
  const base = num ? `https://wa.me/${num}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function openExternal(url: string): void {
  const win = window.open(url, '_blank', 'noopener');
  if (!win) window.location.href = url;
}

// -------------------------------------------------------------------- receipts

export interface ReceiptShop {
  name: string;
  phone?: string;
  address?: string;
  footer?: string;
}

/** Plain-text receipt sized for WhatsApp and 32-column (58mm) thermal printers. */
export function renderReceiptText(
  r: Receipt,
  shop: ReceiptShop,
  money: (n: number) => string,
  width = 32
): string {
  const row = (l: string, rt: string) => {
    if (l.length + rt.length + 1 > width) {
      return `${l}\n${' '.repeat(Math.max(0, width - rt.length))}${rt}`;
    }
    return l + ' '.repeat(width - l.length - rt.length) + rt;
  };
  const hr = '-'.repeat(width);
  const out: string[] = [shop.name.toUpperCase()];
  if (shop.address) out.push(shop.address);
  if (shop.phone) out.push(`Tel: ${shop.phone}`);
  out.push(`Receipt ${r.receipt_no}`, r.sold_at.slice(0, 16));
  if (r.served_by) out.push(`Served by: ${r.served_by}`);
  if (r.customer_name) out.push(`Customer: ${r.customer_name}`);
  out.push(hr);
  for (const it of r.items) out.push(row(`${it.quantity} x ${it.name}`, money(it.total)));
  out.push(hr, row('Subtotal', money(r.subtotal)));
  if (r.discount > 0) out.push(row('Discount', `-${money(r.discount)}`));
  out.push(row('TOTAL', money(r.total)), hr);
  out.push(row(r.payment_method, money(r.cash_tendered > 0 ? r.cash_tendered : r.total)));
  if (r.change_due > 0) out.push(row('Change', money(r.change_due)));
  if (r.refunded) out.push(hr, `REFUNDED ${r.refunded_at?.slice(0, 16) ?? ''}`.trim());
  if (shop.footer) out.push(hr, shop.footer);
  return out.join('\n');
}

export function debtReminderText(
  customer: Customer,
  shop: ReceiptShop,
  money: (n: number) => string,
  oldestDays: number | null
): string {
  const since = oldestDays !== null && oldestDays > 0 ? ` (oldest item ${oldestDays} days ago)` : '';
  const lines = [
    `Hello ${customer.name},`,
    `This is a friendly reminder from ${shop.name} that your balance is ${money(customer.balance)}${since}.`,
    'You can pay by cash or Mobile Money at the pharmacy. Thank you.',
  ];
  if (shop.phone) lines.push(`Tel: ${shop.phone}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------- credit aging

export const AGING_BUCKETS = ['0-30', '31-60', '61-90', '90+'] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

export function agingBucket(days: number): AgingBucket {
  return days <= 30 ? '0-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+';
}

function daysBetween(fromIso: string, todayIso: string): number {
  const a = Date.parse(fromIso.slice(0, 10));
  const b = Date.parse(todayIso.slice(0, 10));
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.floor((b - a) / 86_400_000));
}

export interface CustomerAging {
  customer_id: number;
  balance: number;
  oldest_days: number | null;
  buckets: Record<AgingBucket, number>;
}

/**
 * Aging of each customer's open balance. Repayments are applied to the oldest credit sales first
 * (same FIFO rule as the shop tracker), so whatever is still owed belongs to the newest credit
 * sales. Any balance not explained by credit receipts is aged from the customer's creation date.
 */
export function creditAging(
  customers: Customer[],
  receipts: Receipt[],
  todayIso: string
): { byCustomer: Map<number, CustomerAging>; totals: Record<AgingBucket, number> } {
  const totals: Record<AgingBucket, number> = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
  const byCustomer = new Map<number, CustomerAging>();
  const creditByCustomer = new Map<number, Receipt[]>();
  for (const r of receipts) {
    if (r.refunded || r.payment_method !== 'Credit' || r.customer_id === null) continue;
    const list = creditByCustomer.get(r.customer_id) ?? [];
    list.push(r);
    creditByCustomer.set(r.customer_id, list);
  }
  for (const c of customers) {
    const buckets: Record<AgingBucket, number> = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    let left = Math.round(c.balance * 100);
    let oldest: number | null = null;
    if (left > 0) {
      const sales = (creditByCustomer.get(c.id) ?? [])
        .slice()
        .sort((a, b) => b.sold_at.localeCompare(a.sold_at) || b.id - a.id); // newest first
      for (const s of sales) {
        if (left <= 0) break;
        const take = Math.min(left, Math.round(s.total * 100));
        const days = daysBetween(s.sold_at, todayIso);
        buckets[agingBucket(days)] += take;
        oldest = Math.max(oldest ?? 0, days);
        left -= take;
      }
      if (left > 0) {
        const days = daysBetween(c.created_at, todayIso);
        buckets[agingBucket(days)] += left;
        oldest = Math.max(oldest ?? 0, days);
      }
    }
    for (const k of AGING_BUCKETS) {
      buckets[k] = buckets[k] / 100;
      totals[k] = Math.round((totals[k] + buckets[k]) * 100) / 100;
    }
    byCustomer.set(c.id, { customer_id: c.id, balance: c.balance, oldest_days: oldest, buckets });
  }
  return { byCustomer, totals };
}
