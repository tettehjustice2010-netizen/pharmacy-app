import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  LogIn,
  RotateCcw,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  PharmacyStore,
  todayIso,
  triggerDownload,
  type PersistedState,
  type PublicUser,
} from '../lib/pharmacyStore';
import {
  ACTION_LABELS,
  ROLES,
  decryptBackup,
  encryptBackup,
  isEncryptedBackup,
  type Action,
  type Role,
} from '../lib/security';
import {
  getSnapshotJson,
  listSnapshots,
  saveSnapshot,
  type SnapshotMeta,
} from '../lib/snapshots';
import {
  Card,
  DangerButton,
  Divider,
  Field,
  Labeled,
  PrimaryButton,
  SecondaryButton,
  Sheet,
} from './ui';

const onlyDigits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 8);

const ROLE_HINT: Record<Role, string> = {
  Admin: 'Everything, including prices, refunds, staff and restores',
  Manager: 'Stock, purchase orders, credit, cash and reports',
  Staff: 'Selling, receipts and viewing stock',
};

function RolePill({ role }: { role: Role }) {
  const cls =
    role === 'Admin'
      ? 'bg-primary text-white'
      : role === 'Manager'
      ? 'bg-primary-soft text-primary'
      : 'bg-bg text-muted border border-line';
  return (
    <span className={`rounded-full text-[10.5px] font-bold px-2 h-[18px] inline-flex items-center ${cls}`}>
      {role}
    </span>
  );
}

function PinInput({
  value,
  onChange,
  onEnter,
  autoFocus,
  placeholder = '••••',
}: {
  value: string;
  onChange: (v: string) => void;
  onEnter?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  return (
    <input
      type="password"
      inputMode="numeric"
      autoComplete="off"
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(onlyDigits(e.target.value))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter) onEnter();
      }}
      placeholder={placeholder}
      className="w-full h-12 px-3 rounded-[10px] border border-[#D1D9D6] bg-white text-[20px] tracking-[0.4em] text-center text-ink placeholder:text-faint outline-none focus:border-primary focus:ring-1 focus:ring-primary"
    />
  );
}

// --------------------------------------------------------------- sign-in screen

export function LoginScreen({
  store,
  onLoggedIn,
}: {
  store: PharmacyStore;
  onLoggedIn: (user: PublicUser) => void;
}) {
  const users = store.users().filter((u) => u.active);
  const [selected, setSelected] = useState<number | null>(users.length === 1 ? users[0].id : null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => setTick((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, []);

  const wait = selected !== null ? store.lockRemaining(selected) : 0;

  const submit = async () => {
    if (selected === null || pin.length < 4 || busy) return;
    setBusy(true);
    setError('');
    try {
      const user = await store.login(selected, pin);
      setPin('');
      onLoggedIn(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const selectedUser = users.find((u) => u.id === selected) ?? null;

  return (
    <div className="h-full w-full overflow-y-auto bg-bg flex items-start sm:items-center justify-center p-4">
      <div className="w-full max-w-[420px] flex flex-col gap-4 py-6">
        <div className="bg-primary rounded-[18px] p-5 text-white flex flex-col gap-1">
          <span className="text-[13px] font-bold text-white/80 inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> Locked
          </span>
          <span className="text-[22px] font-bold leading-tight">{store.setting('pharmacy_name')}</span>
          <span className="text-[13px] text-white/80">Choose your name and enter your PIN.</span>
        </div>

        <Card className="p-4 flex flex-col gap-3">
          <span className="text-[12.5px] font-bold text-muted">Who is using the app?</span>
          <div className="grid grid-cols-2 gap-2">
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setSelected(u.id);
                  setPin('');
                  setError('');
                }}
                className={`min-h-[56px] rounded-[12px] border px-3 py-2 text-left flex flex-col gap-1 cursor-pointer ${
                  selected === u.id
                    ? 'border-primary bg-primary-soft'
                    : 'border-line bg-surface hover:bg-bg'
                }`}
              >
                <span className="text-[14px] font-bold text-ink truncate">{u.name}</span>
                <RolePill role={u.role} />
              </button>
            ))}
          </div>

          {selectedUser ? (
            <div className="flex flex-col gap-2.5 pt-1">
              <Labeled label={`PIN for ${selectedUser.name}`}>
                <PinInput value={pin} onChange={setPin} onEnter={submit} autoFocus />
              </Labeled>
              {wait > 0 ? (
                <p className="text-[13px] font-bold text-danger">
                  Too many wrong PINs. Try again in {wait}s.
                </p>
              ) : error ? (
                <p className="text-[13px] font-bold text-danger">{error}</p>
              ) : null}
              <PrimaryButton onClick={submit} disabled={pin.length < 4 || busy || wait > 0}>
                <LogIn className="w-4 h-4" />
                {busy ? 'Checking…' : 'Sign in'}
              </PrimaryButton>
            </div>
          ) : null}
        </Card>
        <p className="text-[12px] text-faint text-center">
          Forgot your PIN? Ask an Admin to reset it in Settings → Staff accounts.
        </p>
      </div>
    </div>
  );
}

// -------------------------------------------------------------- approval prompt

export function ApprovalSheet({
  store,
  action,
  label,
  onClose,
  onApproved,
}: {
  store: PharmacyStore;
  action: Action;
  label: string;
  onClose: () => void;
  onApproved: (approver: PublicUser) => void;
}) {
  const current = store.currentUser();
  const approvers = store.approversFor(action).filter((u) => u.id !== current?.id);
  const [approverId, setApproverId] = useState<number | null>(approvers[0]?.id ?? null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (approverId === null || busy) return;
    setBusy(true);
    setError('');
    try {
      const ap = await store.approve(approverId, pin, action);
      onApproved(ap);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Approval needed"
      subtitle={`${current?.name ?? 'This account'} (${current?.role ?? 'Staff'}) cannot ${ACTION_LABELS[action]}. An authorised person can approve ${label}.`}
      error={error}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Cancel
          </SecondaryButton>
          <PrimaryButton onClick={submit} disabled={approverId === null || pin.length < 4 || busy} className="flex-1">
            <ShieldCheck className="w-4 h-4" />
            {busy ? 'Checking…' : 'Approve'}
          </PrimaryButton>
        </>
      }
    >
      {approvers.length === 0 ? (
        <p className="text-[13.5px] text-muted">No other account can approve this.</p>
      ) : (
        <>
          <Labeled label="Approved by">
            <select
              value={approverId ?? ''}
              onChange={(e) => setApproverId(Number(e.target.value) || null)}
              className="w-full h-11 px-3 rounded-[9px] border border-[#D1D9D6] bg-white text-[14px] text-ink outline-none focus:border-primary"
            >
              {approvers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label="Their PIN">
            <PinInput value={pin} onChange={setPin} onEnter={submit} autoFocus />
          </Labeled>
          <p className="text-[12px] text-faint">
            The approval lasts until this screen or sheet is closed and is saved in the activity log.
          </p>
        </>
      )}
    </Sheet>
  );
}

// -------------------------------------------------------------- staff accounts

export function StaffAccountsCard({
  store,
  onChanged,
}: {
  store: PharmacyStore;
  onChanged: (message: string) => void;
}) {
  const staffMode = store.staffMode();
  const users = store.users();
  const me = store.currentUser();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>(staffMode ? 'Staff' : 'Admin');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [resetting, setResetting] = useState<PublicUser | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const resetForm = () => {
    setName('');
    setPin('');
    setPin2('');
    setError('');
    setRole('Staff');
  };

  const handleCreate = async () => {
    if (pin !== pin2) {
      setError('PIN entries do not match');
      return;
    }
    setBusy(true);
    try {
      const u = await store.createUser(name, staffMode ? role : 'Admin', pin);
      setAdding(false);
      resetForm();
      onChanged(staffMode ? `${u.name} added` : 'Staff accounts turned on');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!resetting) return;
    if (pin !== pin2) {
      setError('PIN entries do not match');
      return;
    }
    setBusy(true);
    try {
      await store.resetUserPin(resetting.id, pin);
      setResetting(null);
      resetForm();
      onChanged(`PIN updated for ${resetting.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const change = (u: PublicUser, changes: { role?: Role; active?: boolean }) => {
    try {
      store.updateUser(u.id, changes);
      onChanged(`${u.name} updated`);
    } catch (err) {
      onChanged(err instanceof Error ? err.message : String(err));
    }
  };

  const canManage = store.can('manage_users');

  return (
    <Card className="p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2">
          <Users className="w-4 h-4 text-primary mt-1" />
          <div>
            <h3 className="text-[16px] font-bold text-ink">Staff accounts</h3>
            <p className="text-[12.5px] text-muted">
              {staffMode
                ? 'Everyone signs in with their own PIN. Each sale shows who served the customer.'
                : 'Give each person their own PIN and role (Admin, Manager, Staff). Replaces the single shared PIN below.'}
            </p>
          </div>
        </div>
        {canManage || !staffMode ? (
          <PrimaryButton
            onClick={() => {
              resetForm();
              setRole(staffMode ? 'Staff' : 'Admin');
              setAdding(true);
            }}
            className="h-9 px-3 text-[12.5px]"
          >
            <UserPlus className="w-4 h-4" />
            {staffMode ? 'Add person' : 'Set up owner account'}
          </PrimaryButton>
        ) : null}
      </div>

      {staffMode ? (
        <div className="border border-line rounded-[12px] divide-y divide-line">
          {users.map((u) => (
            <div key={u.id} className={`p-3 flex flex-col gap-2 ${u.active ? '' : 'opacity-60'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[14.5px] font-bold text-ink truncate">{u.name}</span>
                    <RolePill role={u.role} />
                    {me?.id === u.id ? <span className="text-[11px] font-bold text-ok">You</span> : null}
                    {!u.active ? <span className="text-[11px] font-bold text-danger">Off</span> : null}
                  </div>
                  <div className="text-[12px] text-muted">
                    {u.last_login_at ? `Last sign-in ${u.last_login_at.slice(0, 16)}` : 'Never signed in'}
                    {store.lockRemaining(u.id) > 0 ? ' · Locked after wrong PINs' : ''}
                  </div>
                </div>
              </div>
              {canManage ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={u.role}
                    onChange={(e) => change(u, { role: e.target.value as Role })}
                    className="h-8 px-2 rounded-[8px] border border-line bg-white text-[12.5px] font-bold text-ink"
                    aria-label={`Role for ${u.name}`}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setResetting(u);
                    }}
                    className="h-8 px-2.5 rounded-[8px] border border-line text-[12px] font-bold text-primary inline-flex items-center gap-1 cursor-pointer hover:bg-bg"
                  >
                    <KeyRound className="w-3.5 h-3.5" /> Reset PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => change(u, { active: !u.active })}
                    className={`h-8 px-2.5 rounded-[8px] border border-line text-[12px] font-bold cursor-pointer hover:bg-bg ${
                      u.active ? 'text-danger' : 'text-ok'
                    }`}
                  >
                    {u.active ? 'Turn off' : 'Turn on'}
                  </button>
                </div>
              ) : me?.id === u.id ? (
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setResetting(u);
                  }}
                  className="self-start h-8 px-2.5 rounded-[8px] border border-line text-[12px] font-bold text-primary inline-flex items-center gap-1 cursor-pointer hover:bg-bg"
                >
                  <KeyRound className="w-3.5 h-3.5" /> Change my PIN
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {adding ? (
        <Sheet
          title={staffMode ? 'Add a person' : 'Set up the owner account'}
          subtitle={
            staffMode
              ? 'They will sign in with this PIN. You can change their role later.'
              : 'You become the Admin. After this, the app asks for a PIN when it opens and locks itself when idle.'
          }
          error={error}
          onClose={() => setAdding(false)}
          actions={
            <>
              <SecondaryButton tone="muted" onClick={() => setAdding(false)} className="flex-1">
                Cancel
              </SecondaryButton>
              <PrimaryButton onClick={handleCreate} disabled={busy} className="flex-1">
                {busy ? 'Saving…' : 'Save'}
              </PrimaryButton>
            </>
          }
        >
          <Labeled label="Name *">
            <Field value={name} onChange={setName} placeholder="e.g. Akosua" />
          </Labeled>
          {staffMode ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-bold text-muted">Role</span>
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`rounded-[10px] border p-2.5 text-left cursor-pointer ${
                    role === r ? 'border-primary bg-primary-soft' : 'border-line bg-surface'
                  }`}
                >
                  <div className="text-[13.5px] font-bold text-ink">{r}</div>
                  <div className="text-[12px] text-muted">{ROLE_HINT[r]}</div>
                </button>
              ))}
            </div>
          ) : null}
          <Labeled label="PIN (4–8 digits) *">
            <PinInput value={pin} onChange={setPin} />
          </Labeled>
          <Labeled label="Confirm PIN *">
            <PinInput value={pin2} onChange={setPin2} onEnter={handleCreate} />
          </Labeled>
        </Sheet>
      ) : null}

      {resetting ? (
        <Sheet
          title={`New PIN for ${resetting.name}`}
          error={error}
          onClose={() => setResetting(null)}
          actions={
            <>
              <SecondaryButton tone="muted" onClick={() => setResetting(null)} className="flex-1">
                Cancel
              </SecondaryButton>
              <PrimaryButton onClick={handleReset} disabled={busy} className="flex-1">
                {busy ? 'Saving…' : 'Save PIN'}
              </PrimaryButton>
            </>
          }
        >
          <Labeled label="New PIN (4–8 digits)">
            <PinInput value={pin} onChange={setPin} autoFocus />
          </Labeled>
          <Labeled label="Confirm PIN">
            <PinInput value={pin2} onChange={setPin2} onEnter={handleReset} />
          </Labeled>
        </Sheet>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------- activity log

const ACTION_TEXT: Record<string, string> = {
  staff_enabled: 'Staff accounts on',
  user_created: 'Person added',
  user_updated: 'Person changed',
  pin_changed: 'PIN changed',
  login: 'Signed in',
  login_failed: 'Wrong PIN',
  logout: 'Signed out',
  auto_lock: 'Auto-locked',
  approval: 'Approval',
  approval_failed: 'Approval refused',
  refund: 'Refund',
  medicine_deleted: 'Medicine deleted',
  price_changed: 'Price changed',
  stock_adjusted: 'Stock adjusted',
  discount_given: 'Discount',
  settings_saved: 'Settings saved',
  backup_exported: 'Backup downloaded',
  backup_restored: 'Backup restored',
  day_closed: 'Day closed',
  expense_deleted: 'Expense deleted',
  credit_payment: 'Credit repayment',
};

const ALERT_ACTIONS = new Set(['login_failed', 'approval_failed', 'refund', 'medicine_deleted', 'backup_restored', 'price_changed']);

export function AuditLogCard({ store, revision }: { store: PharmacyStore; revision: number }) {
  const [query, setQuery] = useState('');
  const rows = useMemo(() => store.auditLog({ query, limit: 150 }), [store, query, revision]);
  return (
    <Card className="p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2">
          <History className="w-4 h-4 text-primary mt-1" />
          <div>
            <h3 className="text-[16px] font-bold text-ink">Activity log</h3>
            <p className="text-[12.5px] text-muted">
              Sign-ins, refunds, price changes, discounts, stock adjustments, deletions and restores.
              Entries cannot be edited.
            </p>
          </div>
        </div>
        <SecondaryButton
          onClick={() =>
            triggerDownload(`activity-log-${todayIso()}.csv`, store.exportAuditCsv(), 'text/csv;charset=utf-8')
          }
          className="h-9 px-3 text-[12.5px]"
        >
          <FileSpreadsheet className="w-4 h-4" /> CSV
        </SecondaryButton>
      </div>
      <Field value={query} onChange={setQuery} placeholder="Search by person, action or receipt no." />
      {rows.length === 0 ? (
        <p className="text-[13.5px] text-muted">No activity recorded yet.</p>
      ) : (
        <div className="max-h-[360px] overflow-y-auto border border-line rounded-[12px] divide-y divide-line">
          {rows.map((a) => (
            <div key={a.id} className="px-3 py-2 flex flex-col gap-0.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[13px] font-bold ${ALERT_ACTIONS.has(a.action) ? 'text-danger' : 'text-ink'}`}
                >
                  {ACTION_TEXT[a.action] ?? a.action}
                </span>
                <span className="text-[11.5px] text-faint shrink-0">{a.at.slice(0, 16)}</span>
              </div>
              <span className="text-[12px] text-muted">
                {a.user_name}
                {a.details ? ` · ${a.details}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// --------------------------------------------------------------------- backups

type PendingRestore = {
  state: PersistedState;
  exportedAt: string;
  counts: { medicines: number; receipts: number; logs: number };
  source: string;
};

const KIND_LABEL: Record<SnapshotMeta['kind'], string> = {
  auto: 'Daily automatic',
  safety: 'Safety copy (before a restore)',
  manual: 'Saved on this device',
};

export function BackupsCard({
  store,
  revision,
  onRestored,
  notify,
  extra,
  children,
}: {
  store: PharmacyStore;
  revision: number;
  onRestored: () => void;
  notify: (msg: string) => void;
  extra?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [passphrase2, setPassphrase2] = useState('');
  const [encrypt, setEncrypt] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [lockedFile, setLockedFile] = useState<{ envelope: unknown; name: string } | null>(null);
  const [unlockPass, setUnlockPass] = useState('');
  const [pending, setPending] = useState<PendingRestore | null>(null);
  const canRestore = store.can('restore_backup');

  const reloadSnapshots = () => {
    listSnapshots()
      .then(setSnapshots)
      .catch(() => setSnapshots([]));
  };
  useEffect(reloadSnapshots, [revision]);

  const handleExport = async () => {
    setError('');
    try {
      const json = store.exportBackupJson();
      if (encrypt) {
        if (passphrase.length < 6) throw new Error('Passphrase must be at least 6 characters');
        if (passphrase !== passphrase2) throw new Error('Passphrases do not match');
        setBusy(true);
        const enc = await encryptBackup(json, passphrase);
        triggerDownload(`pharmacy-backup-${todayIso()}.encrypted.json`, enc, 'application/json');
      } else {
        triggerDownload(`pharmacy-backup-${todayIso()}.json`, json, 'application/json');
      }
      store.noteBackupExported(encrypt);
      notify(encrypt ? 'Encrypted backup downloaded' : 'Backup downloaded');
      setPassphrase('');
      setPassphrase2('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOnDevice = async () => {
    try {
      await saveSnapshot('manual', store.exportBackupJson(), store.counts());
      reloadSnapshots();
      notify('Backup saved on this device');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const preview = (text: string, source: string) => {
    const parsed = store.parseBackupJson(text);
    setPending({ ...parsed, source });
  };

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setPending(null);
    try {
      const text = await file.text();
      let obj: unknown = null;
      try {
        obj = JSON.parse(text);
      } catch {
        throw new Error('This file is not a backup (not valid JSON).');
      }
      if (isEncryptedBackup(obj)) {
        setLockedFile({ envelope: obj, name: file.name });
        setUnlockPass('');
        return;
      }
      preview(text, `file ${file.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read backup file');
    }
  };

  const handleUnlock = async () => {
    if (!lockedFile || !isEncryptedBackup(lockedFile.envelope)) return;
    setBusy(true);
    setError('');
    try {
      const text = await decryptBackup(lockedFile.envelope, unlockPass);
      preview(text, `encrypted file ${lockedFile.name}`);
      setLockedFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePickSnapshot = async (s: SnapshotMeta) => {
    setError('');
    try {
      preview(await getSnapshotJson(s.id), `${KIND_LABEL[s.kind].toLowerCase()} backup of ${s.created_at.slice(0, 16).replace('T', ' ')}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirm = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      // Safety copy of the current data first, so a wrong restore can be undone.
      try {
        await saveSnapshot('safety', store.exportBackupJson(), store.counts());
      } catch {
        // Continue even if on-device storage is unavailable; the user confirmed the restore.
      }
      store.restoreState(pending.state, pending.source);
      setPending(null);
      onRestored();
      reloadSnapshots();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const current = store.counts();

  return (
    <Card className="p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-[16px] font-bold text-ink">Backup, restore &amp; exports</h3>
          <p className="text-[13px] text-muted mt-0.5">
            The app keeps a daily backup on this device automatically. Download a copy regularly
            and keep it off the phone (WhatsApp to yourself, Google Drive, email).
          </p>
        </div>
        {extra}
      </div>

      <input ref={fileRef} type="file" accept=".json,application/json" onChange={handlePick} className="hidden" />

      <div className="rounded-[12px] border border-line p-3 flex flex-col gap-2.5">
        <label className="flex items-center gap-2 text-[13.5px] font-bold text-ink cursor-pointer">
          <input type="checkbox" checked={encrypt} onChange={(e) => setEncrypt(e.target.checked)} className="w-4 h-4 accent-[#0F766E]" />
          Protect the file with a passphrase (recommended)
        </label>
        {encrypt ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Field type="password" value={passphrase} onChange={setPassphrase} placeholder="Passphrase (6+ characters)" />
            <Field type="password" value={passphrase2} onChange={setPassphrase2} placeholder="Repeat passphrase" />
          </div>
        ) : (
          <p className="text-[12px] text-warn font-bold">
            Without a passphrase anyone with the file can read your sales, customers and staff list.
          </p>
        )}
        {encrypt ? (
          <p className="text-[12px] text-faint">
            AES-256 encryption. If you forget the passphrase the file cannot be opened.
          </p>
        ) : null}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <PrimaryButton onClick={handleExport} disabled={busy}>
            <Download className="w-4 h-4" />
            {busy ? 'Working…' : 'Download backup'}
          </PrimaryButton>
          <SecondaryButton onClick={handleSaveOnDevice}>Save a copy on this device</SecondaryButton>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12.5px] font-bold text-muted">Backups on this device</span>
          {canRestore ? (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="text-[12.5px] font-bold text-primary inline-flex items-center gap-1 cursor-pointer hover:underline"
            >
              <Upload className="w-3.5 h-3.5" /> Restore from a file
            </button>
          ) : null}
        </div>
        {snapshots.length === 0 ? (
          <p className="text-[13px] text-muted">The first automatic backup is made when the app opens.</p>
        ) : (
          <div className="border border-line rounded-[12px] divide-y divide-line max-h-[240px] overflow-y-auto">
            {snapshots.map((s) => (
              <div key={s.id} className="px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-bold text-ink">
                    {new Date(s.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                  </div>
                  <div className="text-[11.5px] text-muted">
                    {KIND_LABEL[s.kind]} · {s.counts.medicines} medicines · {s.counts.receipts} receipts
                  </div>
                </div>
                {canRestore ? (
                  <button
                    type="button"
                    onClick={() => handlePickSnapshot(s)}
                    className="h-8 px-2.5 rounded-[8px] border border-line text-[12px] font-bold text-primary inline-flex items-center gap-1 cursor-pointer hover:bg-bg shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
        {!canRestore ? (
          <p className="text-[12px] text-faint">Only an Admin can restore backups.</p>
        ) : null}
      </div>

      {error ? <p className="text-[13px] text-danger font-bold">{error}</p> : null}

      {lockedFile ? (
        <div className="rounded-[12px] border border-line bg-bg p-3 flex flex-col gap-2">
          <span className="text-[13.5px] font-bold text-ink">This backup is protected. Enter its passphrase.</span>
          <Field type="password" value={unlockPass} onChange={setUnlockPass} placeholder="Passphrase" />
          <div className="flex gap-2">
            <SecondaryButton tone="muted" onClick={() => setLockedFile(null)} className="flex-1">
              Cancel
            </SecondaryButton>
            <PrimaryButton onClick={handleUnlock} disabled={busy || !unlockPass} className="flex-1">
              {busy ? 'Unlocking…' : 'Unlock'}
            </PrimaryButton>
          </div>
        </div>
      ) : null}

      {pending ? (
        <div className="rounded-[12px] border border-warn/40 bg-warn-soft/50 p-3.5 flex flex-col gap-2.5">
          <div className="text-[13.5px] text-ink flex flex-col gap-1">
            <strong>Restore the {pending.source}?</strong>
            <span>Saved: {pending.exportedAt}</span>
            <div className="grid grid-cols-3 gap-1 text-[12.5px] pt-1">
              <span className="text-muted"></span>
              <span className="font-bold text-muted">Now</span>
              <span className="font-bold text-muted">After restore</span>
              <span className="text-muted">Medicines</span>
              <span>{current.medicines}</span>
              <span className="font-bold">{pending.counts.medicines}</span>
              <span className="text-muted">Receipts</span>
              <span>{current.receipts}</span>
              <span className="font-bold">{pending.counts.receipts}</span>
              <span className="text-muted">Staff</span>
              <span>{store.users().length}</span>
              <span className="font-bold">{pending.state.users.length}</span>
            </div>
            <span className="text-[12px] text-muted pt-1">
              A safety copy of your current data is saved first, so you can undo this from the list above.
            </span>
          </div>
          <div className="flex gap-2">
            <SecondaryButton tone="muted" onClick={() => setPending(null)} className="flex-1">
              Cancel
            </SecondaryButton>
            <DangerButton onClick={handleConfirm} className="flex-1">
              {busy ? 'Restoring…' : 'Replace & restore'}
            </DangerButton>
          </div>
        </div>
      ) : null}

      {children ? (
        <>
          <Divider />
          {children}
        </>
      ) : null}
    </Card>
  );
}

