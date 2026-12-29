/**
 * Offline device activation.
 *
 * Each install gets a random device code (e.g. MP-7K4QX-29XDB). The owner turns that code into an
 * activation key by signing it with a private ECDSA P-256 key that never leaves the owner's
 * device (see tools/activation-keygen.html). The app only contains the matching public key, so it
 * can check keys but cannot create them. Nothing is sent over the internet.
 *
 * The lock is off while ACTIVATION_PUBLIC_KEY is empty, so the app keeps working until the owner
 * has created their keys.
 */
import { ACTIVATION_PUBLIC_KEY } from './activationKey';

export const DEVICE_STORAGE_KEY = 'my_pharmacy_device_v1';
export const ACTIVATION_MESSAGE_PREFIX = 'my-pharmacy-activation-v1:';

/** localStorage keys that mean the app was already in use before activation existed. */
const EXISTING_DATA_KEYS = ['pharmacy_manager_store_v1', 'justsoft_legal_accepted_v1'];

export interface DeviceRecord {
  /** Random device code shown on the lock screen. */
  code: string;
  /** Activation key (signature over the device code), if activated with a key. */
  key?: string;
  /** True when this install already had pharmacy data when activation was introduced. */
  grandfathered?: boolean;
  activated_at?: string;
}

export type ActivationStatus =
  | { state: 'disabled' }
  | { state: 'activated'; code: string; via: 'key' | 'existing-data' }
  | { state: 'locked'; code: string };

// ------------------------------------------------------------- base32 (Crockford)

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function base32Encode(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const b of bytes) {
    buffer = (buffer << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

/** Decode Crockford base32. Ignores dashes/spaces, accepts lower case and O/I/L look-alikes. */
export function base32Decode(text: string): Uint8Array {
  const clean = text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('Invalid character in key');
    buffer = (buffer << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
    buffer &= (1 << bits) - 1;
  }
  return new Uint8Array(out);
}

function group(text: string, size: number): string {
  return text.match(new RegExp(`.{1,${size}}`, 'g'))?.join('-') ?? text;
}

// -------------------------------------------------------------------- device code

/** Normalise a typed/pasted device code to the canonical MP-XXXXX-XXXXX form. */
export function normalizeDeviceCode(raw: string): string {
  let clean = raw
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (clean.startsWith('MP')) clean = clean.slice(2);
  if (!/^[0-9A-HJKMNP-TV-Z]{10}$/.test(clean)) {
    throw new Error('Device code should look like MP-XXXXX-XXXXX');
  }
  return `MP-${clean.slice(0, 5)}-${clean.slice(5)}`;
}

export function newDeviceCode(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(7)); // 56 bits -> 10 chars used
  return `MP-${group(base32Encode(bytes).slice(0, 10), 5)}`;
}

export function formatActivationKey(signature: Uint8Array): string {
  return group(base32Encode(signature), 5);
}

// --------------------------------------------------------------------- signatures

const ALGO = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const;

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.trim().replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function importPublicKey(base64url: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey('raw', fromBase64Url(base64url), ALGO, false, ['verify']);
}

/** Check an activation key for a device code against a public key (base64url raw P-256 point). */
export async function verifyActivationKey(
  deviceCode: string,
  activationKey: string,
  publicKey: string = ACTIVATION_PUBLIC_KEY
): Promise<boolean> {
  if (!publicKey) return false;
  try {
    const code = normalizeDeviceCode(deviceCode);
    const sig = base32Decode(activationKey);
    if (sig.length !== 64) return false;
    const key = await importPublicKey(publicKey);
    return await globalThis.crypto.subtle.verify(
      SIGN,
      key,
      new Uint8Array(sig),
      new TextEncoder().encode(ACTIVATION_MESSAGE_PREFIX + code)
    );
  } catch {
    return false;
  }
}

/** Create an activation key with a private key. Used by tests; the owner uses tools/activation-keygen.html. */
export async function signActivationKey(privateKey: CryptoKey, deviceCode: string): Promise<string> {
  const code = normalizeDeviceCode(deviceCode);
  const sig = await globalThis.crypto.subtle.sign(
    SIGN,
    privateKey,
    new TextEncoder().encode(ACTIVATION_MESSAGE_PREFIX + code)
  );
  return formatActivationKey(new Uint8Array(sig));
}

// ----------------------------------------------------------------------- storage

function readRecord(storage: Storage): DeviceRecord | null {
  try {
    const raw = storage.getItem(DEVICE_STORAGE_KEY);
    if (!raw) return null;
    const rec = JSON.parse(raw) as DeviceRecord;
    return rec && typeof rec.code === 'string' ? rec : null;
  } catch {
    return null;
  }
}

function writeRecord(storage: Storage, rec: DeviceRecord): void {
  try {
    storage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // Storage full or blocked: the lock screen will show again next time.
  }
}

/**
 * Work out whether this device may use the app. Creates the device code on first run. Installs
 * that already had pharmacy data before this feature are activated automatically, once.
 */
export async function checkActivation(
  storage: Storage = window.localStorage,
  publicKey: string = ACTIVATION_PUBLIC_KEY
): Promise<ActivationStatus> {
  if (!publicKey) return { state: 'disabled' };

  let rec = readRecord(storage);
  if (!rec) {
    const hadData = EXISTING_DATA_KEYS.some((k) => storage.getItem(k) !== null);
    rec = { code: newDeviceCode() };
    if (hadData) {
      rec.grandfathered = true;
      rec.activated_at = new Date().toISOString();
    }
    writeRecord(storage, rec);
  }

  if (rec.grandfathered) return { state: 'activated', code: rec.code, via: 'existing-data' };
  if (rec.key && (await verifyActivationKey(rec.code, rec.key, publicKey))) {
    return { state: 'activated', code: rec.code, via: 'key' };
  }
  return { state: 'locked', code: rec.code };
}

/** Save an activation key if it is valid for this device's code. */
export async function activate(
  activationKey: string,
  storage: Storage = window.localStorage,
  publicKey: string = ACTIVATION_PUBLIC_KEY
): Promise<boolean> {
  const rec = readRecord(storage);
  if (!rec) return false;
  if (!(await verifyActivationKey(rec.code, activationKey, publicKey))) return false;
  writeRecord(storage, {
    ...rec,
    key: formatActivationKey(base32Decode(activationKey)),
    activated_at: new Date().toISOString(),
  });
  return true;
}
