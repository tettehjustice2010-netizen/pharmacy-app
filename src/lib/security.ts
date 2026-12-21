/**
 * Staff roles, permissions, PIN hashing and encrypted backups.
 * Ported from the shop tracker (inventory-profit-tracker/shared/src/logic/{permissions,pin,crypto,backup}.ts)
 * and adapted to the pharmacy app. Uses WebCrypto, which is available in browsers,
 * the Capacitor Android WebView and Node 20+ (for tests).
 */

export const ROLES = ['Admin', 'Manager', 'Staff'] as const;
export type Role = (typeof ROLES)[number];

export const ACTIONS = [
  'sell',
  'add_customer',
  'view_inventory',
  'create_medicine',
  'edit_medicine',
  'edit_price',
  'delete_medicine',
  'receive_stock',
  'adjust_stock',
  'manage_purchase_orders',
  'refund',
  'approve_discount',
  'record_credit_payment',
  'manage_cash',
  'view_reports',
  'export_data',
  'backup',
  'restore_backup',
  'edit_settings',
  'manage_users',
  'view_audit_log',
] as const;
export type Action = (typeof ACTIONS)[number];

const STAFF: Action[] = ['sell', 'add_customer', 'view_inventory', 'backup'];
const MANAGER: Action[] = [
  ...STAFF,
  'create_medicine',
  'edit_medicine',
  'receive_stock',
  'adjust_stock',
  'manage_purchase_orders',
  'record_credit_payment',
  'manage_cash',
  'view_reports',
  'export_data',
];

/** Role × action matrix. Price edits, refunds, deletions, discounts above the limit and restores are Admin-only. */
export const PERMISSIONS: Record<Role, ReadonlySet<Action>> = {
  Staff: new Set(STAFF),
  Manager: new Set(MANAGER),
  Admin: new Set(ACTIONS),
};

export const ACTION_LABELS: Record<Action, string> = {
  sell: 'make sales',
  add_customer: 'add customers',
  view_inventory: 'view inventory',
  create_medicine: 'add medicines',
  edit_medicine: 'edit medicines',
  edit_price: 'change selling prices',
  delete_medicine: 'delete medicines',
  receive_stock: 'receive stock',
  adjust_stock: 'adjust stock',
  manage_purchase_orders: 'manage purchase orders',
  refund: 'issue refunds',
  approve_discount: 'approve large discounts',
  record_credit_payment: 'record credit repayments',
  manage_cash: 'manage cash and expenses',
  view_reports: 'view profit reports',
  export_data: 'export data',
  backup: 'make backups',
  restore_backup: 'restore backups',
  edit_settings: 'change settings',
  manage_users: 'manage staff accounts',
  view_audit_log: 'view the activity log',
};

export function can(role: Role, action: Action): boolean {
  return PERMISSIONS[role].has(action);
}

export class PermissionDeniedError extends Error {
  constructor(
    public readonly role: Role,
    public readonly action: Action
  ) {
    super(`${role} accounts cannot ${ACTION_LABELS[action]}. Ask an Admin to approve.`);
    this.name = 'PermissionDeniedError';
  }
}

export function assertCan(role: Role, action: Action): void {
  if (!can(role, action)) throw new PermissionDeniedError(role, action);
}

// ------------------------------------------------------------------ crypto helpers

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('Secure crypto is not available on this device');
  return s;
}

type Bytes = Uint8Array<ArrayBuffer>;

export function randomBytes(n: number): Bytes {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

export const toHex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (h: string): Bytes =>
  new Uint8Array((h.match(/../g) ?? []).map((x) => parseInt(x, 16)));

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function fromBase64(b64: string): Bytes {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function pbkdf2Sha256(
  password: string,
  salt: Bytes,
  iterations: number,
  bytes: number
): Promise<Bytes> {
  const key = await subtle().importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await subtle().deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    bytes * 8
  );
  return new Uint8Array(bits);
}

// ------------------------------------------------------------------------- PINs

export const PIN_ITERATIONS = 120_000;

export function validatePinFormat(pin: string): void {
  if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN must be 4 to 8 digits');
  if (/^(\d)\1+$/.test(pin)) throw new Error('PIN cannot be all the same digit');
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) {
    throw new Error('PIN cannot be a simple sequence like 1234');
  }
}

export async function hashPin(
  pin: string,
  saltHex?: string,
  iterations = PIN_ITERATIONS
): Promise<{ hash: string; salt: string }> {
  const salt = saltHex ? fromHex(saltHex) : randomBytes(16);
  const bits = await pbkdf2Sha256(pin, salt, iterations, 32);
  return { hash: toHex(bits), salt: toHex(salt) };
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPinHash(
  pin: string,
  hash: string,
  salt: string,
  iterations = PIN_ITERATIONS
): Promise<boolean> {
  if (!hash || !salt) return false;
  const { hash: h } = await hashPin(pin, salt, iterations);
  return constantTimeEqual(h, hash);
}

/** Increasing lockout after repeated failures: 3 free tries, then 30s, 60s, 120s… max 1 hour. */
export function lockoutSeconds(failedAttempts: number): number {
  if (failedAttempts < 3) return 0;
  return Math.min(3600, 30 * 2 ** (failedAttempts - 3));
}

// ------------------------------------------------------------- encrypted backups

export const ENCRYPTED_BACKUP_FORMAT = 'pharmacy-manager-encrypted-v1';
const BACKUP_ITERATIONS = 200_000;
const BACKUP_AAD = new TextEncoder().encode(ENCRYPTED_BACKUP_FORMAT);

export interface EncryptedBackupEnvelope {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  created_at: string;
  kdf: { name: 'PBKDF2-SHA256'; iterations: number; salt: string };
  cipher: { name: 'AES-256-GCM'; iv: string };
  data: string; // base64 ciphertext (includes GCM tag)
}

export function isEncryptedBackup(obj: unknown): obj is EncryptedBackupEnvelope {
  return (
    !!obj &&
    typeof obj === 'object' &&
    (obj as { format?: unknown }).format === ENCRYPTED_BACKUP_FORMAT
  );
}

async function backupKey(passphrase: string, salt: Bytes, iterations: number) {
  const raw = await pbkdf2Sha256(passphrase, salt, iterations, 32);
  return subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Encrypt a backup JSON string with a passphrase (AES-256-GCM, key from PBKDF2-SHA256). */
export async function encryptBackup(
  plainJson: string,
  passphrase: string,
  createdAt = new Date().toISOString()
): Promise<string> {
  if (passphrase.length < 6) throw new Error('Passphrase must be at least 6 characters');
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await backupKey(passphrase, salt, BACKUP_ITERATIONS);
  const ct = await subtle().encrypt(
    { name: 'AES-GCM', iv, additionalData: BACKUP_AAD },
    key,
    new TextEncoder().encode(plainJson)
  );
  const envelope: EncryptedBackupEnvelope = {
    format: ENCRYPTED_BACKUP_FORMAT,
    created_at: createdAt,
    kdf: { name: 'PBKDF2-SHA256', iterations: BACKUP_ITERATIONS, salt: toHex(salt) },
    cipher: { name: 'AES-256-GCM', iv: toHex(iv) },
    data: toBase64(new Uint8Array(ct)),
  };
  return JSON.stringify(envelope);
}

export async function decryptBackup(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): Promise<string> {
  const key = await backupKey(passphrase, fromHex(envelope.kdf.salt), envelope.kdf.iterations);
  try {
    const plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: fromHex(envelope.cipher.iv), additionalData: BACKUP_AAD },
      key,
      fromBase64(envelope.data)
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('Wrong passphrase, or the backup file is damaged');
  }
}
