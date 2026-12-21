/**
 * Automatic on-device backup snapshots (daily and before every restore), stored in IndexedDB so
 * they do not compete with the main data for localStorage space. Ported from the shop tracker's
 * automatic backup + "safety copy before restore" behaviour.
 */

export type SnapshotKind = 'auto' | 'safety' | 'manual';

export interface SnapshotMeta {
  id: string;
  kind: SnapshotKind;
  created_at: string; // ISO
  day: string; // YYYY-MM-DD (local)
  size: number;
  counts: { medicines: number; receipts: number };
}

interface SnapshotRecord extends SnapshotMeta {
  json: string;
}

const DB_NAME = 'pharmacy_manager_snapshots';
const STORE = 'snapshots';
export const KEEP: Record<SnapshotKind, number> = { auto: 7, safety: 3, manual: 5 };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('On-device backups are not supported in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open backup storage'));
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('Backup storage error'));
        t.oncomplete = () => db.close();
      })
  );
}

function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export async function listSnapshots(): Promise<SnapshotMeta[]> {
  const all = await tx<SnapshotRecord[]>('readonly', (s) => s.getAll() as IDBRequest<SnapshotRecord[]>);
  return all
    .map(({ json: _json, ...meta }) => meta)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getSnapshotJson(id: string): Promise<string> {
  const rec = await tx<SnapshotRecord | undefined>('readonly', (s) => s.get(id) as IDBRequest<SnapshotRecord | undefined>);
  if (!rec) throw new Error('Backup not found');
  return rec.json;
}

export async function deleteSnapshot(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

export async function saveSnapshot(
  kind: SnapshotKind,
  json: string,
  counts: SnapshotMeta['counts']
): Promise<SnapshotMeta> {
  const now = new Date();
  const meta: SnapshotMeta = {
    id: `${kind}-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    created_at: now.toISOString(),
    day: localDay(now),
    size: json.length,
    counts,
  };
  await tx('readwrite', (s) => s.put({ ...meta, json } satisfies SnapshotRecord));
  // Prune old snapshots of the same kind.
  const same = (await listSnapshots()).filter((m) => m.kind === kind);
  for (const old of same.slice(KEEP[kind])) await deleteSnapshot(old.id);
  return meta;
}

/**
 * Keep one automatic snapshot per day. On app start (`refreshToday` false) it only creates today's
 * snapshot if missing; when the app is closed or hidden (`refreshToday` true) it replaces today's
 * snapshot with the latest data. Returns the new snapshot or null if nothing was written.
 */
export async function ensureDailySnapshot(
  makeJson: () => string,
  counts: () => SnapshotMeta['counts'],
  refreshToday = false
): Promise<SnapshotMeta | null> {
  const today = localDay();
  const existing = (await listSnapshots()).filter((m) => m.kind === 'auto' && m.day === today);
  if (existing.length > 0 && !refreshToday) return null;
  const saved = await saveSnapshot('auto', makeJson(), counts());
  for (const e of existing) await deleteSnapshot(e.id); // only after the new copy is safely written
  return saved;
}
