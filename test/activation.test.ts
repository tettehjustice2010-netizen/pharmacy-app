import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEVICE_STORAGE_KEY,
  activate,
  base32Decode,
  base32Encode,
  checkActivation,
  newDeviceCode,
  normalizeDeviceCode,
  signActivationKey,
  verifyActivationKey,
} from '../src/lib/activation';

class MemStorage implements Storage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
}

const b64url = (b: Uint8Array) =>
  Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let ownerKey: CryptoKey;
let ownerPublic: string;
let otherKey: CryptoKey;

beforeAll(async () => {
  const algo = { name: 'ECDSA', namedCurve: 'P-256' };
  const a = await crypto.subtle.generateKey(algo, true, ['sign', 'verify']);
  ownerKey = a.privateKey;
  ownerPublic = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', a.publicKey)));
  otherKey = (await crypto.subtle.generateKey(algo, true, ['sign', 'verify'])).privateKey;
});

let storage: MemStorage;
beforeEach(() => {
  storage = new MemStorage();
});

describe('device codes and encoding', () => {
  it('base32 round-trips', () => {
    const bytes = crypto.getRandomValues(new Uint8Array(64));
    expect([...base32Decode(base32Encode(bytes))]).toEqual([...bytes]);
  });

  it('creates readable device codes and accepts sloppy typing', () => {
    const code = newDeviceCode();
    expect(code).toMatch(/^MP-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(normalizeDeviceCode(code.toLowerCase().replace(/-/g, ' '))).toBe(code);
    expect(normalizeDeviceCode('mp-0o1il-abcde')).toBe('MP-00111-ABCDE');
    expect(() => normalizeDeviceCode('MP-123')).toThrow();
  });
});

describe('activation keys', () => {
  it('accepts a key made by the owner for this exact device only', async () => {
    const code = newDeviceCode();
    const key = await signActivationKey(ownerKey, code);
    expect(await verifyActivationKey(code, key, ownerPublic)).toBe(true);
    // Lower case, no dashes, extra spaces still work.
    expect(await verifyActivationKey(code, ` ${key.toLowerCase().replace(/-/g, '')} `, ownerPublic)).toBe(true);
    // Same key on a different device fails.
    expect(await verifyActivationKey(newDeviceCode(), key, ownerPublic)).toBe(false);
  });

  it('rejects keys from anyone else, garbage and tampering', async () => {
    const code = newDeviceCode();
    expect(await verifyActivationKey(code, await signActivationKey(otherKey, code), ownerPublic)).toBe(false);
    expect(await verifyActivationKey(code, 'not-a-key', ownerPublic)).toBe(false);
    const good = await signActivationKey(ownerKey, code);
    const flipped = (good[0] === 'A' ? 'B' : 'A') + good.slice(1);
    expect(await verifyActivationKey(code, flipped, ownerPublic)).toBe(false);
  });
});

describe('checkActivation', () => {
  it('is switched off until a public key is set', async () => {
    expect(await checkActivation(storage, '')).toEqual({ state: 'disabled' });
    expect(storage.getItem(DEVICE_STORAGE_KEY)).toBeNull();
  });

  it('locks a fresh install and keeps the same device code across restarts', async () => {
    const first = await checkActivation(storage, ownerPublic);
    expect(first.state).toBe('locked');
    const again = await checkActivation(storage, ownerPublic);
    expect(again).toEqual(first);
  });

  it('unlocks with a valid key and stays unlocked', async () => {
    const s = await checkActivation(storage, ownerPublic);
    if (s.state !== 'locked') throw new Error('expected locked');
    expect(await activate(await signActivationKey(otherKey, s.code), storage, ownerPublic)).toBe(false);
    expect(await activate(await signActivationKey(ownerKey, s.code), storage, ownerPublic)).toBe(true);
    expect(await checkActivation(storage, ownerPublic)).toMatchObject({ state: 'activated', via: 'key' });
  });

  it('cannot be bypassed by editing the saved record', async () => {
    const s = await checkActivation(storage, ownerPublic);
    if (s.state !== 'locked') throw new Error('expected locked');
    storage.setItem(DEVICE_STORAGE_KEY, JSON.stringify({ code: s.code, key: 'AAAAA-BBBBB' }));
    expect((await checkActivation(storage, ownerPublic)).state).toBe('locked');
    // A key copied from another device does not help either.
    const other = newDeviceCode();
    storage.setItem(
      DEVICE_STORAGE_KEY,
      JSON.stringify({ code: s.code, key: await signActivationKey(ownerKey, other) })
    );
    expect((await checkActivation(storage, ownerPublic)).state).toBe('locked');
  });

  it('activates phones that already had pharmacy data before the update', async () => {
    storage.setItem('pharmacy_manager_store_v1', '{"medicines":[]}');
    expect(await checkActivation(storage, ownerPublic)).toMatchObject({
      state: 'activated',
      via: 'existing-data',
    });
    expect((await checkActivation(storage, ownerPublic)).state).toBe('activated');
  });

  it('does not activate a fresh install later just because data appears', async () => {
    expect((await checkActivation(storage, ownerPublic)).state).toBe('locked');
    storage.setItem('pharmacy_manager_store_v1', '{"medicines":[]}');
    expect((await checkActivation(storage, ownerPublic)).state).toBe('locked');
  });
});
