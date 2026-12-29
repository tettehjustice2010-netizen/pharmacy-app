import { describe, expect, it } from 'vitest';

// Minimal window with localStorage + events so PharmacyStore can run under Node.
const mem = new Map<string, string>();
let full = false;
const events: Array<{ type: string; detail: unknown }> = [];
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('QuotaExceededError');
      mem.set(k, v);
    },
    removeItem: (k: string) => void mem.delete(k),
  },
  dispatchEvent: (e: { type: string; detail: unknown }) => {
    events.push({ type: e.type, detail: e.detail });
    return true;
  },
};
const { PharmacyStore, STORAGE_ERROR_EVENT } = await import('../src/lib/pharmacyStore');

describe('device storage safety', () => {
  it('reports a failed save instead of hiding it, and clears the warning once saving works', () => {
    mem.clear();
    const store = new PharmacyStore();
    full = true;
    store.loadSampleData();
    expect(store.lastSaveFailed).toBe(true);
    expect(events.some((e) => e.type === STORAGE_ERROR_EVENT && (e.detail as { failed: boolean }).failed)).toBe(true);
    full = false;
    store.loadSampleData();
    expect(store.lastSaveFailed).toBe(false);
  });

  it('keeps a recovery copy when saved records cannot be read', () => {
    mem.clear();
    mem.set('pharmacy_manager_store_v1', '{not valid json');
    new PharmacyStore();
    const copies = [...mem.keys()].filter((k) => k.startsWith('pharmacy_manager_store_v1_corrupt_'));
    expect(copies.length).toBe(1);
    expect(mem.get(copies[0])).toBe('{not valid json');
  });
});
