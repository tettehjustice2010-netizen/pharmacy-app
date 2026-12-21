import { beforeEach, describe, expect, it } from 'vitest';
import {
  can,
  decryptBackup,
  encryptBackup,
  hashPin,
  isEncryptedBackup,
  lockoutSeconds,
  validatePinFormat,
  verifyPinHash,
} from '../src/lib/security';
import { agingBucket, creditAging, renderReceiptText, toWhatsAppNumber, whatsAppLink } from '../src/lib/sharing';

// Minimal localStorage so PharmacyStore can run under Node.
const mem = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
};
const { PharmacyStore, addDaysIso, todayIso } = await import('../src/lib/pharmacyStore');

describe('PINs and permissions', () => {
  it('rejects weak PINs', () => {
    expect(() => validatePinFormat('12')).toThrow();
    expect(() => validatePinFormat('1111')).toThrow();
    expect(() => validatePinFormat('1234')).toThrow();
    expect(() => validatePinFormat('4826')).not.toThrow();
  });

  it('hashes with a salt and verifies', async () => {
    const a = await hashPin('4826', undefined, 1000);
    const b = await hashPin('4826', undefined, 1000);
    expect(a.hash).not.toBe(b.hash);
    expect(await verifyPinHash('4826', a.hash, a.salt, 1000)).toBe(true);
    expect(await verifyPinHash('4827', a.hash, a.salt, 1000)).toBe(false);
  });

  it('locks out with increasing delays', () => {
    expect(lockoutSeconds(2)).toBe(0);
    expect(lockoutSeconds(3)).toBe(30);
    expect(lockoutSeconds(4)).toBe(60);
    expect(lockoutSeconds(30)).toBe(3600);
  });

  it('follows the role matrix', () => {
    expect(can('Staff', 'sell')).toBe(true);
    expect(can('Staff', 'refund')).toBe(false);
    expect(can('Manager', 'receive_stock')).toBe(true);
    expect(can('Manager', 'edit_price')).toBe(false);
    expect(can('Admin', 'restore_backup')).toBe(true);
  });
});

describe('encrypted backups', () => {
  it('round-trips and rejects a wrong passphrase or tampering', async () => {
    const json = JSON.stringify({ hello: 'Ghana ₵', n: 1 });
    const enc = await encryptBackup(json, 'secret-pass');
    const env = JSON.parse(enc);
    expect(isEncryptedBackup(env)).toBe(true);
    expect(enc).not.toContain('hello');
    expect(await decryptBackup(env, 'secret-pass')).toBe(json);
    await expect(decryptBackup(env, 'wrong-pass')).rejects.toThrow(/passphrase/);
    const bad = { ...env, data: env.data.slice(0, -4) + 'AAAA' };
    await expect(decryptBackup(bad, 'secret-pass')).rejects.toThrow();
  });
});

describe('WhatsApp helpers', () => {
  it('normalises Ghana numbers', () => {
    expect(toWhatsAppNumber('024 123 4567')).toBe('233241234567');
    expect(toWhatsAppNumber('+233 24 123 4567')).toBe('233241234567');
    expect(toWhatsAppNumber('241234567')).toBe('233241234567');
    expect(whatsAppLink('hi there', '0241234567')).toBe('https://wa.me/233241234567?text=hi%20there');
  });
});

describe('credit aging', () => {
  it('applies repayments to the oldest sales first', () => {
    const today = '2026-12-21';
    const base = { items: [], subtotal: 0, discount: 0, cost_total: 0, profit: 0, note: '', refunded: false, refunded_at: null, refund_reason: '', cash_tendered: 0, change_due: 0, served_by: '', discount_approved_by: '', customer_name: 'Ama', payment_method: 'Credit' as const, customer_id: 1 };
    const receipts = [
      { ...base, id: 1, receipt_no: 'PM-1', total: 100, sold_at: '2026-08-01 10:00:00' }, // ~142 days
      { ...base, id: 2, receipt_no: 'PM-2', total: 50, sold_at: '2026-12-01 10:00:00' }, // 20 days
    ];
    // Owes 80: the 50 from December plus 30 still left from August.
    const customers = [{ id: 1, name: 'Ama', phone: '', note: '', balance: 80, created_at: '2026-01-01 00:00:00' }];
    const { byCustomer, totals } = creditAging(customers, receipts, today);
    expect(totals['0-30']).toBe(50);
    expect(totals['90+']).toBe(30);
    expect(byCustomer.get(1)?.oldest_days).toBe(142);
    expect(agingBucket(61)).toBe('61-90');
  });
});

describe('PharmacyStore staff mode', () => {
  let store: InstanceType<typeof PharmacyStore>;
  const med = (name: string, price: number) => ({
    name, category: 'Analgesic', manufacturer: '', supplier: '', barcode: '', batch: 'B1',
    expiry: addDaysIso(todayIso(), 300), quantity: 50, reorder_level: 5, cost_price: 1, price,
  });

  beforeEach(() => {
    mem.clear();
    store = new PharmacyStore();
  });

  it('allows everything in single-user mode (unchanged behaviour)', () => {
    expect(store.staffMode()).toBe(false);
    const id = store.add(med('Paracetamol', 2));
    const r = store.checkout({ items: [{ medicineId: id, quantity: 2 }], payment_method: 'Cash', cashTenderedRaw: '10' });
    expect(r.change_due).toBe(6);
    store.refundReceipt(r.id, 'test');
    expect(store.auditLog().some((a) => a.action === 'refund')).toBe(true);
  });

  it('enforces roles, approvals, discount limits and the activity log', async () => {
    const owner = await store.createUser('Owner', 'Admin', '4826');
    expect(store.staffMode()).toBe(true);
    expect(store.currentUser()?.id).toBe(owner.id);
    const staff = await store.createUser('Kofi', 'Staff', '3917');
    const id = store.add(med('Amoxicillin', 10));

    store.logout();
    await store.login(staff.id, '3917');
    expect(store.can('refund')).toBe(false);

    const r = store.checkout({ items: [{ medicineId: id, quantity: 2 }], payment_method: 'Cash' });
    expect(r.served_by).toBe('Kofi');
    expect(() => store.refundReceipt(r.id)).toThrow(/cannot issue refunds/);

    // 10% limit on a 20.00 sale = 2.00
    expect(() => store.checkout({ items: [{ medicineId: id, quantity: 2 }], payment_method: 'Cash', discountRaw: '5' })).toThrow(/approval/);
    await store.approve(owner.id, '4826', 'approve_discount');
    const r2 = store.checkout({ items: [{ medicineId: id, quantity: 2 }], payment_method: 'Cash', discountRaw: '5' });
    expect(r2.discount_approved_by).toBe('Owner');
    store.clearApproval();
    expect(store.can('approve_discount')).toBe(false);

    await expect(store.login(owner.id, '0000')).rejects.toThrow(/Wrong PIN/);
    const actions = store.auditLog().map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['staff_enabled', 'user_created', 'login', 'approval', 'discount_given', 'login_failed']));
  });

  it('locks an account after repeated wrong PINs', async () => {
    const owner = await store.createUser('Owner', 'Admin', '4826');
    store.logout();
    for (let i = 0; i < 3; i++) await expect(store.login(owner.id, '9999')).rejects.toThrow();
    expect(store.lockRemaining(owner.id)).toBeGreaterThan(0);
    await expect(store.login(owner.id, '4826')).rejects.toThrow(/Try again/);
  });

  it('keeps at least one Admin', async () => {
    const owner = await store.createUser('Owner', 'Admin', '4826');
    expect(() => store.updateUser(owner.id, { role: 'Staff' })).toThrow(/at least one/);
  });

  it('restores backups including staff accounts', async () => {
    await store.createUser('Owner', 'Admin', '4826');
    store.add(med('ORS', 1.5));
    const json = store.exportBackupJson();
    const parsed = store.parseBackupJson(json);
    expect(parsed.state.users).toHaveLength(1);
    store.restoreState(parsed.state, 'test');
    expect(store.currentUser()?.name).toBe('Owner');
    expect(store.auditLog()[0].action).toBe('backup_restored');
  });

  it('renders a WhatsApp receipt', () => {
    const id = store.add(med('Vitamin C', 0.9));
    const r = store.checkout({ items: [{ medicineId: id, quantity: 3 }], payment_method: 'Cash', cashTenderedRaw: '5' });
    const text = renderReceiptText(r, { name: 'My Pharmacy', footer: 'Get well soon' }, (n) => `GHS ${n.toFixed(2)}`);
    expect(text).toContain('MY PHARMACY');
    expect(text).toContain('3 x Vitamin C');
    expect(text).toContain('Change');
    expect(text.split('\n').every((l) => l.length <= 32)).toBe(true);
  });
});
