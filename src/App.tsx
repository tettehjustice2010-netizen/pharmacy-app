import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  Download,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Lock,
  LockOpen,
  LogOut,
  Package,
  Plus,
  Receipt as ReceiptIcon,
  Scale,
  Settings,
  ShoppingCart,
  Users,
  Wallet,
} from 'lucide-react';
import {
  CashAndExpensesView,
  CreditLedgerView,
  ReorderPoView,
  TrendChartsPanel,
} from './components/OperationsViews';
import { OfflineIndicator, PWAInstallButton } from './components/PWAWidgets';
import {
  ApprovalSheet,
  AuditLogCard,
  BackupsCard,
  LoginScreen,
  StaffAccountsCard,
} from './components/StaffViews';
import { ensureDailySnapshot } from './lib/snapshots';
import {
  AboutLegalSheet,
  ContactQuickBar,
  FirstLaunchAgreementScreen,
  LEGAL_DOCS,
  LEGAL_META,
  LEGAL_VERSION,
  readLegalAcceptance,
  writeLegalAcceptance,
  type LegalAcceptanceRecord,
  type LegalTab,
} from './components/LegalViews';
import type { Action } from './lib/security';
import {
  AdjustStockSheet,
  CheckoutSheet,
  ConfirmDeleteSheet,
  MedicineDetailSheet,
  MedicineFormSheet,
  PinLockSheet,
  ReceiptSheet,
  RestockSheet,
  type CartItem,
} from './components/Sheets';
import {
  Card,
  Divider,
  Field,
  Labeled,
  LogTypePill,
  PrimaryButton,
  SecondaryButton,
  StatusPill,
} from './components/ui';
import {
  APP_VERSION,
  PAYMENT_METHODS,
  PharmacyStore,
  daysUntil,
  formatDate,
  formatHeaderDate,
  formatSaleStamp,
  greeting,
  todayIso,
  triggerDownload,
  type InventoryFilter,
  type Medicine,
  type MedicineStatus,
  type PaymentMethod,
  type Receipt,
  type ReportPeriod,
  type StockLogType,
  STORAGE_ERROR_EVENT,
} from './lib/pharmacyStore';

type Tab = 'home' | 'stock' | 'sales' | 'settings';
type StockSubView = 'medicines' | 'reorder' | 'log';
type SalesSubView = 'receipts' | 'reports' | 'credit' | 'cash';

type ActiveModal =
  | { type: 'none' }
  | { type: 'detail'; id: number }
  | { type: 'form'; id: number | null }
  | { type: 'restock'; id: number }
  | { type: 'adjust'; id: number }
  | { type: 'delete'; id: number }
  | { type: 'checkout' }
  | { type: 'receipt'; id: number }
  | { type: 'legal'; tab: LegalTab };

const NAV_ITEMS: Array<{ target: Tab; label: string; Icon: typeof LayoutDashboard }> = [
  { target: 'home', label: 'Overview', Icon: LayoutDashboard },
  { target: 'stock', label: 'Inventory', Icon: Package },
  { target: 'sales', label: 'Sales', Icon: ReceiptIcon },
  { target: 'settings', label: 'Settings', Icon: Settings },
];

const PERIOD_LABELS: Record<ReportPeriod, string> = {
  today: 'Today',
  week: 'This week',
  month: 'This month',
  all: 'All time',
};

export default function App() {
  const storeRef = useRef<PharmacyStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new PharmacyStore();
  }
  const store = storeRef.current;

  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<Tab>('home');
  const [saveFailed, setSaveFailed] = useState<boolean>(() => store.lastSaveFailed);
  useEffect(() => {
    const onStorage = (e: Event) => setSaveFailed(Boolean((e as CustomEvent).detail?.failed));
    window.addEventListener(STORAGE_ERROR_EVENT, onStorage);
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, onStorage);
  }, []);
  const [stockView, setStockView] = useState<StockSubView>('medicines');
  const [salesView, setSalesView] = useState<SalesSubView>('receipts');
  const [inventoryFilter, setInventoryFilter] = useState<InventoryFilter>('all');
  const [logFilter, setLogFilter] = useState<StockLogType | 'all'>('all');
  const [searchText, setSearchText] = useState('');
  const [receiptQuery, setReceiptQuery] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentMethod | 'all' | 'refunded'>('all');
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('month');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [modal, setModal] = useState<ActiveModal>({ type: 'none' });
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // First-launch legal agreement acceptance (versioned)
  const [legalAccepted, setLegalAccepted] = useState<LegalAcceptanceRecord | null>(() =>
    readLegalAcceptance()
  );
  const [reviewingAgreement, setReviewingAgreement] = useState(false);

  // Local PIN session unlock state
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinPrompt, setPinPrompt] = useState<{
    title: string;
    subtitle: string;
    onSuccess: () => void;
  } | null>(null);
  const [approvalPrompt, setApprovalPrompt] = useState<{
    action: Action;
    label: string;
    onApproved: () => void;
  } | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMessage, setPinMessage] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);


  // Settings form state
  const [settingsName, setSettingsName] = useState(() => store.setting('pharmacy_name'));
  const [settingsCurrency, setSettingsCurrency] = useState(() => store.setting('currency'));
  const [settingsPhone, setSettingsPhone] = useState(() => store.setting('phone'));
  const [settingsAddress, setSettingsAddress] = useState(() => store.setting('address'));
  const [settingsLowStock, setSettingsLowStock] = useState(() =>
    String(store.intSetting('low_stock'))
  );
  const [settingsExpiryDays, setSettingsExpiryDays] = useState(() =>
    String(store.intSetting('expiry_days'))
  );
  const [settingsDiscountLimit, setSettingsDiscountLimit] = useState(() =>
    String(store.intSetting('discount_limit_pct'))
  );
  const [settingsAutoLock, setSettingsAutoLock] = useState(() =>
    String(store.intSetting('auto_lock_minutes'))
  );
  const [settingsFooter, setSettingsFooter] = useState(() => store.setting('receipt_footer'));
  const [settingsError, setSettingsError] = useState('');

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refresh = useCallback(() => {
    setRevision((r) => r + 1);
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  /**
   * Run `action` if the signed-in person may do `perm`; otherwise ask an Admin/Manager to approve.
   * Without staff accounts, the old single shared PIN still protects the most sensitive areas.
   */
  const guardProtected = useCallback(
    (action: () => void, label = 'this action', perm: Action = 'edit_settings') => {
      if (store.staffMode()) {
        if (store.can(perm)) {
          action();
          return;
        }
        setApprovalPrompt({
          action: perm,
          label,
          onApproved: () => {
            setApprovalPrompt(null);
            setRevision((r) => r + 1);
            action();
          },
        });
        return;
      }
      const legacyProtected: Action[] = ['edit_settings', 'refund', 'delete_medicine', 'manage_cash', 'restore_backup', 'manage_users'];
      if (!store.hasPin() || pinUnlocked || !legacyProtected.includes(perm)) {
        action();
        return;
      }
      setPinPrompt({
        title: 'PIN required',
        subtitle: `Enter your local PIN to access ${label}.`,
        onSuccess: () => {
          setPinUnlocked(true);
          setPinPrompt(null);
          action();
        },
      });
    },
    [store, pinUnlocked]
  );

  const currency = store.setting('currency');
  const money = useCallback(
    (value: number) =>
      `${currency} ${value.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    [currency]
  );

  const staffMode = store.staffMode();
  const currentUser = useMemo(() => store.currentUser(), [store, revision]);
  const locked = staffMode && !currentUser;
  const canSeeProfit = store.can('view_reports');

  // Daily automatic on-device backup: once on open, refreshed whenever the app is hidden or closed.
  useEffect(() => {
    const snap = (refresh: boolean) =>
      ensureDailySnapshot(() => store.exportBackupJson(), () => store.counts(), refresh).catch(() => null);
    void snap(false);
    const onHide = () => {
      if (document.visibilityState === 'hidden') void snap(true);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [store]);

  const lockNow = useCallback(
    (reason: 'manual' | 'auto' = 'manual') => {
      store.logout(reason);
      setModal({ type: 'none' });
      setApprovalPrompt(null);
      setPinPrompt(null);
      setTab('home');
      setStockView('medicines');
      setSalesView('receipts');
      setCart([]);
      setRevision((r) => r + 1);
    },
    [store]
  );

  // Auto-lock after the configured idle time when staff accounts are on.
  const autoLockMinutes = store.intSetting('auto_lock_minutes');
  useEffect(() => {
    if (!staffMode || !currentUser || autoLockMinutes <= 0) return;
    let last = Date.now();
    const bump = () => {
      last = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const check = () => {
      if (Date.now() - last >= autoLockMinutes * 60_000) lockNow('auto');
    };
    const timer = window.setInterval(check, 15_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [staffMode, currentUser, autoLockMinutes, lockNow]);

  // One-off approvals end when the approved sheet closes or the person leaves the approved screen.
  useEffect(() => {
    if (modal.type === 'none' && tab !== 'settings') store.clearApproval();
  }, [modal.type, tab, store]);

  const summary = useMemo(() => store.summary(), [store, revision]);
  const alerts = useMemo(() => store.alerts(), [store, revision]);
  const allReceipts = useMemo(() => store.receipts(300), [store, revision]);
  const recentReceipts = useMemo(() => allReceipts.slice(0, 5), [allReceipts]);
  const stockRows = useMemo(
    () => store.list(searchText, inventoryFilter),
    [store, revision, searchText, inventoryFilter]
  );
  const stockLogs = useMemo(
    () => store.stockLogs({ type: logFilter, limit: 250 }),
    [store, revision, logFilter]
  );
  const profitReport = useMemo(
    () => store.profitReport(reportPeriod),
    [store, revision, reportPeriod]
  );

  const filteredReceipts = useMemo(() => {
    const q = receiptQuery.trim().toLowerCase();
    return allReceipts.filter((r) => {
      if (paymentFilter === 'refunded' && !r.refunded) return false;
      if (
        paymentFilter !== 'all' &&
        paymentFilter !== 'refunded' &&
        r.payment_method !== paymentFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.receipt_no.toLowerCase().includes(q) ||
        r.customer_name.toLowerCase().includes(q) ||
        r.note.toLowerCase().includes(q) ||
        r.items.some((it) => it.name.toLowerCase().includes(q))
      );
    });
  }, [allReceipts, receiptQuery, paymentFilter]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const openInventory = (filter: InventoryFilter = 'all') => {
    setInventoryFilter(filter);
    setStockView('medicines');
    setTab('stock');
  };

  const addToCart = (medId: number) => {
    const med = store.get(medId);
    if (!med) return;
    const sellable = store.sellableQuantity(med);
    if (sellable <= 0) {
      notify(`${med.name} has no unexpired stock`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.medicineId === medId);
      if (existing) {
        if (existing.quantity >= sellable) {
          notify(`Only ${sellable} sellable units of ${med.name}`);
          return prev;
        }
        notify(`Added another ${med.name} to cart`);
        return prev.map((c) =>
          c.medicineId === medId ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      notify(`${med.name} added to cart`);
      return [...prev, { medicineId: medId, quantity: 1 }];
    });
  };

  const handleInventoryScanKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = searchText.trim();
    if (!q) return;
    const exact = store.findByBarcode(q);
    if (exact) {
      e.preventDefault();
      addToCart(exact.id);
      setSearchText('');
    }
  };

  const handleLoadSamples = () => {
    store.loadSampleData();
    notify('Sample medicines added');
    refresh();
  };

  const syncSettingsInputs = () => {
    setSettingsName(store.setting('pharmacy_name'));
    setSettingsCurrency(store.setting('currency'));
    setSettingsPhone(store.setting('phone'));
    setSettingsAddress(store.setting('address'));
    setSettingsLowStock(String(store.intSetting('low_stock')));
    setSettingsExpiryDays(String(store.intSetting('expiry_days')));
    setSettingsDiscountLimit(String(store.intSetting('discount_limit_pct')));
    setSettingsAutoLock(String(store.intSetting('auto_lock_minutes')));
    setSettingsFooter(store.setting('receipt_footer'));
    setSettingsError('');
    setPinMessage(null);
  };

  const handleGoTab = (target: Tab) => {
    if (target !== tab) store.clearApproval();
    if (target === 'settings') {
      if (store.staffMode()) {
        // Everyone can open Settings (staff accounts, backups); protected parts check permissions.
        syncSettingsInputs();
        setTab('settings');
        return;
      }
      guardProtected(() => {
        syncSettingsInputs();
        setTab('settings');
      }, 'Settings');
      return;
    }
    setTab(target);
  };

  const handleSaveSettings = () => {
    try {
      store.saveSettings({
        pharmacy_name: settingsName,
        currency: settingsCurrency,
        phone: settingsPhone,
        address: settingsAddress,
        low_stock: settingsLowStock,
        expiry_days: settingsExpiryDays,
        discount_limit_pct: settingsDiscountLimit,
        auto_lock_minutes: settingsAutoLock,
        receipt_footer: settingsFooter,
      });
      setSettingsError('');
      notify('Settings saved');
      refresh();
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSavePin = () => {
    if (newPin !== confirmPin) {
      setPinMessage({ tone: 'danger', text: 'PIN entries do not match.' });
      return;
    }
    try {
      store.setPin(newPin);
      setNewPin('');
      setConfirmPin('');
      setPinUnlocked(true);
      setPinMessage({ tone: 'ok', text: 'Local PIN lock enabled.' });
      refresh();
      notify('PIN lock saved');
    } catch (err) {
      setPinMessage({
        tone: 'danger',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleClearPin = () => {
    store.clearPin();
    setPinUnlocked(false);
    setPinMessage({ tone: 'ok', text: 'PIN lock turned off.' });
    refresh();
    notify('PIN lock disabled');
  };

  /** Quick unencrypted JSON backup from the reminder banner (encrypted backups live in the Backups card). */
  const handleQuickBackup = () => {
    if (!store.can('backup')) {
      notify('Your account cannot make backups');
      return;
    }
    triggerDownload(`pharmacy-backup-${todayIso()}.json`, store.exportBackupJson(), 'application/json');
    store.noteBackupExported(false);
    refresh();
    notify('JSON backup downloaded');
  };

  const handleExportCsv = (kind: 'medicines' | 'sales' | 'logs') => {
    if (!store.can('export_data')) {
      guardProtected(() => handleExportCsv(kind), 'this export', 'export_data');
      return;
    }
    const stamp = todayIso();
    if (kind === 'medicines') {
      triggerDownload(`medicines-${stamp}.csv`, store.exportMedicinesCsv(), 'text/csv;charset=utf-8');
      notify('Medicines CSV exported');
    } else if (kind === 'sales') {
      triggerDownload(`sales-${stamp}.csv`, store.exportReceiptsCsv(), 'text/csv;charset=utf-8');
      notify('Sales CSV exported');
    } else {
      triggerDownload(`stock-log-${stamp}.csv`, store.exportStockLogsCsv(), 'text/csv;charset=utf-8');
      notify('Stock log CSV exported');
    }
  };

  const headerInfo: Record<Tab, [string, string]> = {
    home: [store.setting('pharmacy_name'), formatHeaderDate()],
    stock: ['Inventory', 'FEFO batches, barcode lookup, reorder POs and stock log'],
    sales: ['Sales', 'Receipts, trend charts, credit ledger and cash close'],
    settings: ['Settings', 'Pharmacy details, PIN lock, offline backups and exports'],
  };

  const [barTitle, barSubtitle] = headerInfo[tab];

  const renderAlertRow = (status: MedicineStatus, med: Medicine) => {
    let reason: string;
    if (status === 'expired') {
      reason = `Expired on ${formatDate(med.expiry)}`;
    } else if (status === 'expiring') {
      const d = daysUntil(med.expiry);
      reason = `Expires in ${d} day${d !== 1 ? 's' : ''} · ${store.sellableQuantity(med)} left`;
    } else if (status === 'out') {
      reason = 'No unexpired units left';
    } else {
      reason = `${store.sellableQuantity(med)} left (reorder at ${store.effectiveReorderLevel(med)})`;
    }
    return (
      <button
        key={med.id}
        type="button"
        onClick={() => setModal({ type: 'detail', id: med.id })}
        className="w-full min-h-[52px] rounded-[8px] flex items-center justify-between gap-2.5 text-left hover:bg-[#F7F9F8] active:bg-[#F1F4F3] px-1.5 -mx-1.5 transition-colors cursor-pointer"
      >
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <span className="text-[14.5px] font-bold text-ink truncate">{med.name}</span>
          <span className="text-[12.5px] text-muted">{reason}</span>
        </div>
        <div className="shrink-0">
          <StatusPill status={status} />
        </div>
      </button>
    );
  };

  const renderReceiptRow = (r: Receipt) => {
    const itemCount = r.items.reduce((sum, it) => sum + it.quantity, 0);
    const preview =
      r.items.length === 1
        ? r.items[0].name
        : `${r.items[0].name} + ${r.items.length - 1} more`;
    return (
      <button
        key={r.id}
        type="button"
        onClick={() => setModal({ type: 'receipt', id: r.id })}
        className="w-full min-h-[52px] rounded-[8px] flex items-center justify-between gap-3 text-left hover:bg-[#F7F9F8] active:bg-[#F1F4F3] px-1.5 -mx-1.5 transition-colors cursor-pointer"
      >
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[14.5px] font-bold text-ink truncate">{preview}</span>
            {r.refunded ? (
              <span className="rounded-full bg-danger-soft text-danger text-[10.5px] font-bold px-2 h-[18px] inline-flex items-center shrink-0">
                Refunded
              </span>
            ) : r.payment_method === 'Credit' ? (
              <span className="rounded-full bg-warn-soft text-warn text-[10.5px] font-bold px-2 h-[18px] inline-flex items-center shrink-0">
                Credit
              </span>
            ) : null}
          </div>
          <span className="text-[12px] text-muted">
            {r.receipt_no} · {itemCount} unit{itemCount !== 1 ? 's' : ''} · {r.payment_method}
            {r.customer_name ? ` (${r.customer_name})` : ''} · {formatSaleStamp(r.sold_at)}
          </span>
        </div>
        <div className="text-right shrink-0">
          <div
            className={`text-[14.5px] font-bold ${
              r.refunded ? 'line-through text-faint' : 'text-ink'
            }`}
          >
            {money(r.total)}
          </div>
          {!r.refunded && canSeeProfit ? (
            <div className="text-[11px] font-bold text-ok">+{money(r.profit)}</div>
          ) : null}
        </div>
      </button>
    );
  };

  const renderHome = () => {
    const attention = summary.low + summary.expiring + summary.expired;
    const introLine = summary.medicines
      ? attention
        ? `${attention} item${attention !== 1 ? 's' : ''} need your attention today.`
        : 'All medicines are in good standing.'
      : 'Add your first medicine to start tracking batches, sales, credit and cash.';

    const todayMargin =
      summary.today_total > 0 ? (summary.today_profit / summary.today_total) * 100 : 0;

    return (
      <div className="flex flex-col gap-4 pb-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-[22px] font-bold text-ink leading-tight">{greeting()}</h2>
            <p className="text-[14px] text-muted">{introLine}</p>
          </div>
          <div className="hidden lg:flex items-center gap-2.5">
            <SecondaryButton onClick={() => guardProtected(() => setModal({ type: 'form', id: null }), 'adding a medicine', 'create_medicine')}>
              <Plus className="w-4 h-4" />
              Add medicine
            </SecondaryButton>
            <PrimaryButton onClick={() => setModal({ type: 'checkout' })}>
              <ShoppingCart className="w-4 h-4" />
              {cartCount > 0 ? `Cart (${cartCount})` : 'New sale'}
            </PrimaryButton>
          </div>
        </div>

        {/* Hero sales & profit card */}
        <div className="bg-primary rounded-[16px] p-5 grid grid-cols-1 sm:grid-cols-[1.4fr_1fr] gap-4 items-center">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-bold text-white/80">Today&apos;s sales</span>
            <span className="text-[30px] font-bold text-white leading-tight">
              {money(summary.today_total)}
            </span>
            <span className="text-[13px] text-white/80">
              {summary.today_count} receipt{summary.today_count !== 1 ? 's' : ''} today ·{' '}
              {money(summary.week_total)} this week
            </span>
          </div>
          {canSeeProfit ? (
          <div className="sm:border-l sm:border-white/20 sm:pl-5 pt-3 sm:pt-0 border-t sm:border-t-0 border-white/20 flex flex-col gap-0.5">
            <span className="text-[12.5px] font-bold text-white/80">Today&apos;s profit</span>
            <span className="text-[22px] font-bold text-white leading-tight">
              {money(summary.today_profit)}
            </span>
            <span className="text-[12.5px] text-white/80">
              {todayMargin.toFixed(1)}% margin · {money(summary.month_profit)} this month
            </span>
          </div>
          ) : null}
        </div>

        {/* Stat grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card onClick={() => openInventory('all')} className="p-3.5 flex flex-col gap-1">
            <span className="text-[12px] font-bold text-muted">Medicines</span>
            <span className="text-[19px] font-bold text-ink leading-tight">
              {summary.medicines}
            </span>
            <span className="text-[11.5px] text-faint">
              {summary.units.toLocaleString()} units · Cost {money(summary.cost_value)}
            </span>
          </Card>

          <Card
            onClick={() =>
              guardProtected(() => {
                setStockView('reorder');
                setTab('stock');
              }, 'purchase orders', 'manage_purchase_orders')
            }
            className="p-3.5 flex flex-col gap-1"
          >
            <span className="text-[12px] font-bold text-muted">Low stock / POs</span>
            <span
              className={`text-[19px] font-bold leading-tight ${
                summary.low ? 'text-warn' : 'text-ink'
              }`}
            >
              {summary.low} / {summary.open_pos}
            </span>
            <span className="text-[11.5px] text-faint">Open reorder list</span>
          </Card>

          <Card
            onClick={() => openInventory(summary.expired ? 'expired' : 'expiring')}
            className="p-3.5 flex flex-col gap-1"
          >
            <span className="text-[12px] font-bold text-muted">Expiring / expired</span>
            <span
              className={`text-[19px] font-bold leading-tight ${
                summary.expired ? 'text-danger' : summary.expiring ? 'text-warn' : 'text-ink'
              }`}
            >
              {summary.expiring} / {summary.expired}
            </span>
            <span className="text-[11.5px] text-faint">
              within {store.intSetting('expiry_days')} days
            </span>
          </Card>

          <Card
            onClick={() => {
              setSalesView('credit');
              setTab('sales');
            }}
            className="p-3.5 flex flex-col gap-1"
          >
            <span className="text-[12px] font-bold text-muted">Credit owed</span>
            <span
              className={`text-[19px] font-bold leading-tight ${
                summary.credit_outstanding > 0 ? 'text-warn' : 'text-ink'
              }`}
            >
              {money(summary.credit_outstanding)}
            </span>
            <span className="text-[11.5px] text-faint">Customer tabs ledger</span>
          </Card>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:hidden">
          <PrimaryButton onClick={() => setModal({ type: 'checkout' })}>
            <ShoppingCart className="w-4 h-4" />
            {cartCount > 0 ? `Cart (${cartCount})` : 'New sale'}
          </PrimaryButton>
          <SecondaryButton onClick={() => guardProtected(() => setModal({ type: 'form', id: null }), 'adding a medicine', 'create_medicine')}>
            <Plus className="w-4 h-4" />
            Add medicine
          </SecondaryButton>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <Card className="p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-ink">Needs attention</h3>
              {alerts.length > 0 ? (
                <span className="text-[12.5px] text-muted">
                  {alerts.length} item{alerts.length !== 1 ? 's' : ''}
                </span>
              ) : null}
            </div>

            {!summary.medicines ? (
              <>
                <p className="text-[14px] text-muted leading-snug">
                  Your inventory is empty. Add medicines one by one, or load a sample list
                  (including multi-batch FEFO stock) to explore.
                </p>
                <SecondaryButton onClick={handleLoadSamples}>
                  Load sample medicines
                </SecondaryButton>
              </>
            ) : alerts.length === 0 ? (
              <p className="text-[14px] text-muted">
                Nothing is expired, expiring soon or running low.
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  {alerts.slice(0, 6).map((item, idx) => (
                    <div key={item.med.id} className="flex flex-col gap-1.5">
                      {idx > 0 ? <Divider /> : null}
                      {renderAlertRow(item.status, item.med)}
                    </div>
                  ))}
                </div>
                {alerts.length > 6 ? (
                  <SecondaryButton onClick={() => openInventory('low')}>
                    View all {alerts.length}
                  </SecondaryButton>
                ) : null}
              </>
            )}
          </Card>

          <Card className="p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-ink">Recent receipts</h3>
              {allReceipts.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSalesView('receipts');
                    setTab('sales');
                  }}
                  className="text-[12.5px] font-bold text-primary cursor-pointer hover:underline"
                >
                  View all
                </button>
              ) : null}
            </div>

            {recentReceipts.length === 0 ? (
              <p className="text-[14px] text-muted leading-snug">
                No sales yet. Completed checkout receipts will appear here with profit totals.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {recentReceipts.map((r, idx) => (
                  <div key={r.id} className="flex flex-col gap-2">
                    {idx > 0 ? <Divider /> : null}
                    {renderReceiptRow(r)}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    );
  };

  const renderStock = () => {
    const chips: Array<{ key: InventoryFilter; label: string }> = [
      { key: 'all', label: `All ${summary.medicines}` },
      { key: 'low', label: `Low ${summary.low}` },
      { key: 'expiring', label: `Expiring ${summary.expiring}` },
      { key: 'expired', label: `Expired ${summary.expired}` },
    ];

    const logChips: Array<{ key: StockLogType | 'all'; label: string }> = [
      { key: 'all', label: 'All' },
      { key: 'restock', label: 'Restock' },
      { key: 'adjustment', label: 'Adjusted' },
      { key: 'sale', label: 'Sale' },
      { key: 'refund', label: 'Refund' },
    ];

    return (
      <div className="flex flex-col gap-3 pb-6">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-[10px] border border-line bg-surface p-1 gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setStockView('medicines')}
              className={`h-8 px-3 rounded-[7px] text-[13px] font-bold flex items-center gap-1.5 cursor-pointer ${
                stockView === 'medicines' ? 'bg-primary text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Medicines
            </button>
            <button
              type="button"
              onClick={() => guardProtected(() => setStockView('reorder'), 'purchase orders', 'manage_purchase_orders')}
              className={`h-8 px-3 rounded-[7px] text-[13px] font-bold flex items-center gap-1.5 cursor-pointer ${
                stockView === 'reorder' ? 'bg-primary text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Reorder / PO{summary.low > 0 ? ` (${summary.low})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setStockView('log')}
              className={`h-8 px-3 rounded-[7px] text-[13px] font-bold flex items-center gap-1.5 cursor-pointer ${
                stockView === 'log' ? 'bg-primary text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Stock log
            </button>
          </div>

          {stockView !== 'reorder' ? (
            <SecondaryButton
              onClick={() => handleExportCsv(stockView === 'medicines' ? 'medicines' : 'logs')}
              className="h-9 px-3 text-[13px]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export CSV
            </SecondaryButton>
          ) : null}
        </div>

        {stockView === 'medicines' ? (
          <>
            <div className="flex items-center gap-2.5">
              <div className="flex-1">
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onKeyDown={handleInventoryScanKey}
                  placeholder="Search name, barcode, batch or supplier"
                  className="w-full h-11 px-3 rounded-[9px] border border-[#D1D9D6] bg-white text-[14.5px] text-ink placeholder:text-faint outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                />
              </div>
              <PrimaryButton
                onClick={() => guardProtected(() => setModal({ type: 'form', id: null }), 'adding a medicine', 'create_medicine')}
                className="shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add
              </PrimaryButton>
            </div>

            <div className="grid grid-cols-4 gap-2 max-w-[460px]">
              {chips.map((c) => {
                const active = inventoryFilter === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setInventoryFilter(c.key)}
                    className={`h-9 px-1 rounded-[10px] border text-[12.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-muted border-line hover:bg-[#F6F8F7]'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>

            {stockRows.length === 0 ? (
              <Card className="p-5 flex flex-col gap-1.5">
                {searchText.trim() ? (
                  <>
                    <h3 className="text-[16px] font-bold text-ink">No matches</h3>
                    <p className="text-[14px] text-muted">
                      Try a different name, barcode, batch number or supplier.
                    </p>
                  </>
                ) : inventoryFilter !== 'all' ? (
                  <>
                    <h3 className="text-[16px] font-bold text-ink">Nothing here</h3>
                    <p className="text-[14px] text-muted">
                      No medicines match this filter right now.
                    </p>
                  </>
                ) : (
                  <>
                    <h3 className="text-[16px] font-bold text-ink">No medicines yet</h3>
                    <p className="text-[14px] text-muted">
                      Tap + Add to record your first medicine.
                    </p>
                  </>
                )}
              </Card>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:hidden gap-2.5">
                  {stockRows.map((med) => {
                    const status = store.status(med);
                    const sellable = store.sellableQuantity(med);
                    const details = [med.category || 'Other'];
                    if (med.batches.length > 1) details.push(`${med.batches.length} batches`);
                    else if (med.supplier) details.push(med.supplier);
                    const expiryColor =
                      status === 'expired'
                        ? 'text-danger'
                        : status === 'expiring'
                        ? 'text-warn'
                        : 'text-muted';

                    return (
                      <Card key={med.id} className="px-4 py-3.5 flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => setModal({ type: 'detail', id: med.id })}
                          className="text-left flex flex-col gap-1.5 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[15.5px] font-bold text-ink truncate">
                              {med.name}
                            </span>
                            <StatusPill status={status} />
                          </div>
                          <span className="text-[12.5px] text-muted truncate">
                            {details.join(' · ')}
                          </span>
                          <div className="flex items-center justify-between gap-2 text-[12.5px]">
                            <span className={expiryColor}>
                              Exp {formatDate(med.expiry)}
                            </span>
                            <span className="font-bold text-ink">
                              {med.quantity.toLocaleString()} units · {money(med.price)}
                            </span>
                          </div>
                        </button>
                        <div className="flex items-center justify-between pt-2 border-t border-line/70">
                          <span className="text-[11.5px] text-faint">
                            Cost {money(med.cost_price)} · Min {store.effectiveReorderLevel(med)}
                          </span>
                          <button
                            type="button"
                            disabled={sellable <= 0}
                            onClick={() => addToCart(med.id)}
                            className="h-7 px-2.5 rounded-[7px] bg-primary-soft text-primary text-[12px] font-bold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ShoppingCart className="w-3 h-3" />
                            + Cart
                          </button>
                        </div>
                      </Card>
                    );
                  })}
                </div>

                <Card className="hidden lg:block overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-line bg-[#FAFBFB] text-[12px] font-bold text-muted">
                          <th className="py-3 px-4">Medicine</th>
                          <th className="py-3 px-3">Supplier / Barcode</th>
                          <th className="py-3 px-3">Next Expiry (FEFO)</th>
                          <th className="py-3 px-3 text-right">Stock</th>
                          <th className="py-3 px-3 text-right">Cost / Sell</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line text-[13.5px]">
                        {stockRows.map((med) => {
                          const status = store.status(med);
                          const sellable = store.sellableQuantity(med);
                          const expiryColor =
                            status === 'expired'
                              ? 'text-danger font-bold'
                              : status === 'expiring'
                              ? 'text-warn font-bold'
                              : 'text-muted';
                          return (
                            <tr
                              key={med.id}
                              onClick={() => setModal({ type: 'detail', id: med.id })}
                              className="hover:bg-[#F8FAF9] cursor-pointer"
                            >
                              <td className="py-3 px-4">
                                <div className="font-bold text-ink">{med.name}</div>
                                <div className="text-[12px] text-muted">
                                  {med.category}
                                  {med.batches.length > 1
                                    ? ` · ${med.batches.length} batches`
                                    : ''}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="text-ink">{med.supplier || '—'}</div>
                                <div className="text-[12px] text-muted">
                                  {med.barcode || med.batch || 'No code'}
                                </div>
                              </td>
                              <td className={`py-3 px-3 whitespace-nowrap ${expiryColor}`}>
                                {formatDate(med.expiry)}
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <div className="font-bold text-ink">
                                  {med.quantity.toLocaleString()}
                                </div>
                                <div className="text-[11.5px] text-faint">
                                  Min {store.effectiveReorderLevel(med)}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <div className="font-bold text-ink">{money(med.price)}</div>
                                <div className="text-[11.5px] text-muted">
                                  Cost {money(med.cost_price)}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <StatusPill status={status} />
                              </td>
                              <td
                                className="py-3 px-4 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={sellable <= 0}
                                  onClick={() => addToCart(med.id)}
                                  className="h-8 px-3 rounded-[8px] bg-primary-soft text-primary text-[12.5px] font-bold inline-flex items-center gap-1 hover:bg-[#D5EAE5] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Cart
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}
          </>
        ) : stockView === 'reorder' ? (
          <ReorderPoView
            store={store}
            money={money}
            onChanged={(msg) => {
              refresh();
              notify(msg);
            }}
          />
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {logChips.map((c) => {
                const active = logFilter === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setLogFilter(c.key)}
                    className={`h-9 px-3 rounded-[10px] border text-[12.5px] font-bold cursor-pointer ${
                      active
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-muted border-line hover:bg-[#F6F8F7]'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>

            <Card className="divide-y divide-line">
              {stockLogs.length === 0 ? (
                <div className="p-5 text-[14px] text-muted">
                  No stock movements recorded yet.
                </div>
              ) : (
                stockLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[14px] font-bold text-ink truncate">
                          {entry.medicine_name}
                        </span>
                        <LogTypePill type={entry.type} />
                      </div>
                      <span className="text-[12px] text-muted">
                        {entry.note || 'Stock updated'} · {formatSaleStamp(entry.created_at)}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-[15px] font-bold ${
                          entry.delta > 0 ? 'text-ok' : 'text-danger'
                        }`}
                      >
                        {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                      </div>
                      <div className="text-[11.5px] text-faint">
                        Bal {entry.balance_after}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </Card>
          </>
        )}
      </div>
    );
  };

  const renderSales = () => {
    const today = todayIso();
    const groups: Array<{ day: string; label: string; items: Receipt[] }> = [];
    for (const r of filteredReceipts) {
      const day = r.sold_at.slice(0, 10);
      const last = groups[groups.length - 1];
      if (!last || last.day !== day) {
        groups.push({
          day,
          label: day === today ? 'Today' : formatDate(day),
          items: [r],
        });
      } else {
        last.items.push(r);
      }
    }

    const payFilterOptions: Array<{ key: PaymentMethod | 'all' | 'refunded'; label: string }> = [
      { key: 'all', label: 'All' },
      ...PAYMENT_METHODS.map((m) => ({ key: m, label: m })),
      { key: 'refunded', label: 'Refunded' },
    ];

    return (
      <div className="flex flex-col gap-4 pb-6">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-[10px] border border-line bg-surface p-1 gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setSalesView('receipts')}
              className={`h-8 px-3 rounded-[7px] text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer ${
                salesView === 'receipts' ? 'bg-primary text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <ReceiptIcon className="w-3.5 h-3.5" />
              Receipts
            </button>
            <button
              type="button"
              onClick={() => guardProtected(() => setSalesView('reports'), 'profit reports', 'view_reports')}
              className={`h-8 px-3 rounded-[7px] text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer ${
                salesView === 'reports' ? 'bg-primary text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Profit report
            </button>
            <button
              type="button"
              onClick={() => setSalesView('credit')}
              className={`h-8 px-3 rounded-[7px] text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer ${
                salesView === 'credit' ? 'bg-primary text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Credit
            </button>
            <button
              type="button"
              onClick={() => guardProtected(() => setSalesView('cash'), 'cash and expenses', 'manage_cash')}
              className={`h-8 px-3 rounded-[7px] text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer ${
                salesView === 'cash' ? 'bg-primary text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              Cash &amp; Close
            </button>
          </div>

          {(salesView === 'receipts' || salesView === 'reports') ? (
            <div className="flex items-center gap-2">
              <SecondaryButton
                onClick={() => handleExportCsv('sales')}
                className="h-9 px-3 text-[13px]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export CSV
              </SecondaryButton>
            </div>
          ) : null}
        </div>

        {salesView === 'receipts' ? (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <Card className="p-3.5 flex flex-col gap-0.5">
                <span className="text-[12px] font-bold text-muted">Today</span>
                <span className="text-[19px] font-bold text-ink leading-tight">
                  {money(summary.today_total)}
                </span>
                <span className="text-[11.5px] text-ok font-bold">
                  Profit {money(summary.today_profit)}
                </span>
              </Card>
              <Card className="p-3.5 flex flex-col gap-0.5">
                <span className="text-[12px] font-bold text-muted">This week</span>
                <span className="text-[19px] font-bold text-ink leading-tight">
                  {money(summary.week_total)}
                </span>
                <span className="text-[11.5px] text-ok font-bold">
                  Profit {money(summary.week_profit)}
                </span>
              </Card>
              <Card className="p-3.5 col-span-2 lg:col-span-1 flex flex-col gap-0.5">
                <span className="text-[12px] font-bold text-muted">This month</span>
                <span className="text-[19px] font-bold text-ink leading-tight">
                  {money(summary.month_total)}
                </span>
                <span className="text-[11.5px] text-ok font-bold">
                  Profit {money(summary.month_profit)}
                </span>
              </Card>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1">
                <Field
                  value={receiptQuery}
                  onChange={setReceiptQuery}
                  placeholder="Search receipt #, medicine, customer or note"
                />
              </div>
              <PrimaryButton onClick={() => setModal({ type: 'checkout' })}>
                <ShoppingCart className="w-4 h-4" />
                {cartCount > 0 ? `Cart (${cartCount})` : 'New sale'}
              </PrimaryButton>
            </div>

            <div className="flex flex-wrap gap-2">
              {payFilterOptions.map((opt) => {
                const active = paymentFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPaymentFilter(opt.key)}
                    className={`h-8 px-3 rounded-[9px] border text-[12px] font-bold cursor-pointer ${
                      active
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-muted border-line hover:bg-[#F6F8F7]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <Card className="p-4 flex flex-col gap-3">
              <h3 className="text-[16px] font-bold text-ink">Sales history</h3>
              {groups.length === 0 ? (
                <p className="text-[14px] text-muted leading-snug">
                  No matching receipts yet. Sales you complete will appear here.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {groups.map((group) => (
                    <div key={group.day} className="flex flex-col gap-2">
                      <span className="text-[12.5px] font-bold text-primary">
                        {group.label}
                      </span>
                      <div className="flex flex-col gap-1.5">
                        {group.items.map((r, idx) => (
                          <div key={r.id} className="flex flex-col gap-1.5">
                            {idx > 0 ? <Divider /> : null}
                            {renderReceiptRow(r)}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </>
        ) : salesView === 'reports' ? (
          <>
            <TrendChartsPanel store={store} currency={currency} />

            <div className="flex flex-wrap gap-2">
              {(['today', 'week', 'month', 'all'] as ReportPeriod[]).map((p) => {
                const active = reportPeriod === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setReportPeriod(p)}
                    className={`h-9 px-3.5 rounded-[10px] border text-[13px] font-bold cursor-pointer ${
                      active
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-muted border-line hover:bg-[#F6F8F7]'
                    }`}
                  >
                    {PERIOD_LABELS[p]}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Card className="p-4 flex flex-col gap-0.5">
                <span className="text-[12px] font-bold text-muted">Revenue</span>
                <span className="text-[20px] font-bold text-ink">
                  {money(profitReport.revenue)}
                </span>
                <span className="text-[11.5px] text-faint">
                  {profitReport.receipt_count} receipt{profitReport.receipt_count !== 1 ? 's' : ''} ·{' '}
                  {profitReport.units_sold} units
                </span>
              </Card>
              <Card className="p-4 flex flex-col gap-0.5">
                <span className="text-[12px] font-bold text-muted">Cost of goods</span>
                <span className="text-[20px] font-bold text-ink">
                  {money(profitReport.cost)}
                </span>
                <span className="text-[11.5px] text-faint">
                  Discounts {money(profitReport.discounts)}
                </span>
              </Card>
              <Card className="p-4 flex flex-col gap-0.5">
                <span className="text-[12px] font-bold text-muted">Gross profit</span>
                <span
                  className={`text-[20px] font-bold ${
                    profitReport.profit < 0 ? 'text-danger' : 'text-ok'
                  }`}
                >
                  {money(profitReport.profit)}
                </span>
                <span className="text-[11.5px] text-faint">After discounts</span>
              </Card>
              <Card className="p-4 flex flex-col gap-0.5">
                <span className="text-[12px] font-bold text-muted">Margin</span>
                <span className="text-[20px] font-bold text-primary">
                  {profitReport.margin.toFixed(1)}%
                </span>
                <span className="text-[11.5px] text-faint">
                  Refunds: {profitReport.refund_count} ({money(profitReport.refund_total)})
                </span>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              <Card className="p-4 flex flex-col gap-3">
                <h3 className="text-[16px] font-bold text-ink">Payment methods</h3>
                {profitReport.by_payment.length === 0 ? (
                  <p className="text-[14px] text-muted">No completed sales in this period.</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {profitReport.by_payment.map((pm) => {
                      const pct =
                        profitReport.revenue > 0
                          ? Math.round((pm.total / profitReport.revenue) * 100)
                          : 0;
                      return (
                        <div key={pm.method} className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[13.5px]">
                            <span className="font-bold text-ink">
                              {pm.method}{' '}
                              <span className="font-normal text-muted">
                                ({pm.count} receipt{pm.count !== 1 ? 's' : ''})
                              </span>
                            </span>
                            <span className="font-bold text-ink">
                              {money(pm.total)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-bg overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              <Card className="p-4 flex flex-col gap-3">
                <h3 className="text-[16px] font-bold text-ink">Top medicines by profit</h3>
                {profitReport.top_medicines.length === 0 ? (
                  <p className="text-[14px] text-muted">No completed sales in this period.</p>
                ) : (
                  <div className="divide-y divide-line">
                    {profitReport.top_medicines.map((item) => (
                      <div
                        key={item.name}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-bold text-ink truncate">
                            {item.name}
                          </div>
                          <div className="text-[12px] text-muted">
                            {item.quantity} units · Revenue {money(item.revenue)}
                          </div>
                        </div>
                        <span
                          className={`text-[14px] font-bold shrink-0 ${
                            item.profit < 0 ? 'text-danger' : 'text-ok'
                          }`}
                        >
                          {money(item.profit)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </>
        ) : salesView === 'credit' ? (
          <CreditLedgerView
            store={store}
            money={money}
            guardProtectedAction={(action) => guardProtected(action, 'recording a repayment', 'record_credit_payment')}
            onChanged={(msg) => {
              refresh();
              notify(msg);
            }}
          />
        ) : (
          <CashAndExpensesView
            store={store}
            money={money}
            guardProtectedAction={(action) => guardProtected(action, 'cash close / expense edit', 'manage_cash')}
            onChanged={(msg) => {
              refresh();
              notify(msg);
            }}
          />
        )}
      </div>
    );
  };

  const renderSettings = () => (
    <div className="flex flex-col gap-4 pb-6 max-w-[820px]">
      {/* Offline Backup Reminder Banner */}
      <div className="rounded-[14px] border border-warn/40 bg-warn-soft/70 p-4 flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <AlertTriangle className="w-5 h-5 text-warn shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h3 className="text-[14.5px] font-bold text-ink">
              Offline Data — Back Up Regularly
            </h3>
            <p className="text-[13px] text-ink/80 leading-snug mt-0.5">
              All records are stored 100% offline on this device with no cloud sync. Losing,
              resetting, or uninstalling this app without a backup will permanently erase your
              records.
            </p>
          </div>
        </div>
        <SecondaryButton onClick={handleQuickBackup} className="h-9 px-3 text-[13px] shrink-0">
          <Download className="w-3.5 h-3.5" />
          Back up now
        </SecondaryButton>
      </div>

      {staffMode && currentUser ? (
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-[14.5px] font-bold text-ink">Signed in as {currentUser.name}</div>
            <div className="text-[12.5px] text-muted">
              {currentUser.role} · locks after {autoLockMinutes > 0 ? `${autoLockMinutes} idle minute${autoLockMinutes !== 1 ? 's' : ''}` : 'never (auto-lock off)'}
            </div>
          </div>
          <SecondaryButton tone="muted" onClick={() => lockNow('manual')} className="h-9 px-3 text-[12.5px] shrink-0">
            <LogOut className="w-3.5 h-3.5" />
            Lock / switch person
          </SecondaryButton>
        </Card>
      ) : null}

      {!store.can('edit_settings') ? (
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-[14.5px] font-bold text-ink">Pharmacy settings are locked</div>
            <div className="text-[12.5px] text-muted">Only an Admin can change pharmacy details and rules.</div>
          </div>
          <SecondaryButton
            onClick={() => guardProtected(() => syncSettingsInputs(), 'changing settings', 'edit_settings')}
            className="h-9 px-3 text-[12.5px] shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            Ask an Admin
          </SecondaryButton>
        </Card>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <Card className="p-4 flex flex-col gap-3.5">
          <h3 className="text-[16px] font-bold text-ink">Pharmacy details</h3>
          <Labeled label="Pharmacy name">
            <Field
              value={settingsName}
              onChange={setSettingsName}
              placeholder="Pharmacy name"
            />
          </Labeled>
          <Labeled label="Currency label">
            <Field
              value={settingsCurrency}
              onChange={setSettingsCurrency}
              placeholder="GHS"
            />
          </Labeled>
          <Labeled label="Phone">
            <Field
              value={settingsPhone}
              onChange={setSettingsPhone}
              placeholder="e.g. +233 24 000 0000"
            />
          </Labeled>
          <Labeled label="Address">
            <Field
              value={settingsAddress}
              onChange={setSettingsAddress}
              placeholder="Street, town or branch"
            />
          </Labeled>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="p-4 flex flex-col gap-3.5">
            <h3 className="text-[16px] font-bold text-ink">Alert rules</h3>
            <Labeled label="Default low stock threshold">
              <Field
                value={settingsLowStock}
                onChange={(v) => setSettingsLowStock(v.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
              />
            </Labeled>
            <Labeled label="Warn this many days before expiry">
              <Field
                value={settingsExpiryDays}
                onChange={(v) => setSettingsExpiryDays(v.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
              />
            </Labeled>
          </Card>

          <Card className="p-4 flex flex-col gap-3.5">
            <h3 className="text-[16px] font-bold text-ink">Sales &amp; security</h3>
            <Labeled label="Largest discount without Admin approval (%)">
              <Field
                value={settingsDiscountLimit}
                onChange={(v) => setSettingsDiscountLimit(v.replace(/[^0-9]/g, '').slice(0, 3))}
                inputMode="numeric"
              />
            </Labeled>
            <Labeled label="Lock the app after idle minutes (0 = never)">
              <Field
                value={settingsAutoLock}
                onChange={(v) => setSettingsAutoLock(v.replace(/[^0-9]/g, '').slice(0, 3))}
                inputMode="numeric"
              />
            </Labeled>
            <Labeled label="Receipt footer (WhatsApp receipts)">
              <Field value={settingsFooter} onChange={setSettingsFooter} placeholder="Thank you. Get well soon!" />
            </Labeled>
            <p className="text-[12px] text-faint">Discount and auto-lock rules apply once staff accounts are on.</p>
          </Card>

          {settingsError ? (
            <p className="text-[13.5px] text-danger">{settingsError}</p>
          ) : null}

          <PrimaryButton onClick={handleSaveSettings}>Save settings</PrimaryButton>
        </div>
      </div>
      )}

      <StaffAccountsCard
        store={store}
        onChanged={(msg) => {
          refresh();
          notify(msg);
        }}
      />

      {!staffMode ? (
        <>
      {/* Legacy single shared PIN (used until staff accounts are set up) */}
      <Card className="p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            {store.hasPin() ? (
              <Lock className="w-4 h-4 text-primary" />
            ) : (
              <LockOpen className="w-4 h-4 text-muted" />
            )}
            <div>
              <h3 className="text-[16px] font-bold text-ink">Local PIN lock</h3>
              <p className="text-[12.5px] text-muted">
                Protects Settings, refunds, medicine deletion, and day closing on a shared device.
              </p>
            </div>
          </div>
          {store.hasPin() ? (
            <SecondaryButton
              tone="muted"
              onClick={() => {
                setPinUnlocked(false);
                setTab('home');
                notify('Session locked');
              }}
              className="h-9 px-3 text-[12.5px]"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock now
            </SecondaryButton>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end">
          <Labeled label={store.hasPin() ? 'New PIN (4–6 digits)' : 'Set PIN (4–6 digits)'}>
            <Field
              type="password"
              inputMode="numeric"
              value={newPin}
              onChange={(v) => setNewPin(v.replace(/[^0-9]/g, '').slice(0, 6))}
              placeholder="••••"
            />
          </Labeled>
          <Labeled label="Confirm PIN">
            <Field
              type="password"
              inputMode="numeric"
              value={confirmPin}
              onChange={(v) => setConfirmPin(v.replace(/[^0-9]/g, '').slice(0, 6))}
              placeholder="••••"
            />
          </Labeled>
          <PrimaryButton onClick={handleSavePin}>Save PIN</PrimaryButton>
        </div>

        {store.hasPin() ? (
          <div>
            <button
              type="button"
              onClick={handleClearPin}
              className="text-[12.5px] font-bold text-danger cursor-pointer hover:underline"
            >
              Turn off PIN lock
            </button>
          </div>
        ) : null}

        {pinMessage ? (
          <p
            className={`text-[13px] font-bold ${
              pinMessage.tone === 'ok' ? 'text-ok' : 'text-danger'
            }`}
          >
            {pinMessage.text}
          </p>
        ) : null}
      </Card>

        </>
      ) : null}

      <BackupsCard
        store={store}
        revision={revision}
        notify={notify}
        extra={<PWAInstallButton />}
        onRestored={() => {
          setCart([]);
          syncSettingsInputs();
          refresh();
          notify('Backup restored');
        }}
      >
        <div className="flex flex-col gap-2">
          <span className="text-[12.5px] font-bold text-muted">Spreadsheet exports (CSV)</span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <SecondaryButton onClick={() => handleExportCsv('medicines')}>
              <FileSpreadsheet className="w-4 h-4" />
              Medicines
            </SecondaryButton>
            <SecondaryButton onClick={() => handleExportCsv('sales')}>
              <FileSpreadsheet className="w-4 h-4" />
              Sales
            </SecondaryButton>
            <SecondaryButton onClick={() => handleExportCsv('logs')}>
              <FileSpreadsheet className="w-4 h-4" />
              Stock log
            </SecondaryButton>
          </div>
        </div>
      </BackupsCard>

      {store.can('view_audit_log') ? <AuditLogCard store={store} revision={revision} /> : null}

      <Card className="p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-primary" />
            <h3 className="text-[16px] font-bold text-ink">About &amp; Legal Center</h3>
          </div>
          <span className="text-[12px] font-bold text-muted">
            v{APP_VERSION} · Policy v{LEGAL_META.legalVersion}
          </span>
        </div>
        <p className="text-[13.5px] text-muted leading-snug">
          <strong className="text-ink">{LEGAL_META.appName}</strong> by {LEGAL_META.brand} (
          {LEGAL_META.country}). Works 100% offline on this device with zero cloud transmission.
          {legalAccepted
            ? ` Terms accepted on ${new Date(legalAccepted.acceptedAt).toLocaleDateString()}.`
            : ''}
        </p>
        <ContactQuickBar />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {LEGAL_DOCS.map((doc) => (
            <SecondaryButton
              key={doc.id}
              tone="muted"
              onClick={() => setModal({ type: 'legal', tab: doc.id })}
              className="h-9 px-2.5 text-[12.5px]"
            >
              <doc.Icon className="w-3.5 h-3.5" />
              {doc.shortLabel}
            </SecondaryButton>
          ))}
        </div>
      </Card>
    </div>
  );

  const modalMed = 'id' in modal && modal.id !== null ? store.get(modal.id) : null;
  const modalReceipt = modal.type === 'receipt' ? store.getReceipt(modal.id) : null;

  const needsAgreement = !legalAccepted || legalAccepted.version !== LEGAL_VERSION || reviewingAgreement;
  const agreementScreen = needsAgreement ? (
    <FirstLaunchAgreementScreen
      onAccept={() => {
        const record = writeLegalAcceptance();
        setLegalAccepted(record);
        setReviewingAgreement(false);
      }}
    />
  ) : null;

  if (locked) {
    return (
      <>
        <LoginScreen
          store={store}
          onLoggedIn={(user) => {
            setTab('home');
            refresh();
            notify(`Welcome, ${user.name}`);
          }}
        />
        {agreementScreen}
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      {saveFailed && (
        <div
          role="alert"
          className="fixed top-0 inset-x-0 z-[100] bg-danger text-white px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap shadow-lg"
        >
          <div className="flex items-center gap-2 min-w-0 text-[13px] font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Changes are NOT being saved — device storage is full or blocked. Back up now, then free up space.
          </div>
          <button
            type="button"
            onClick={handleQuickBackup}
            className="h-8 px-3 rounded-lg bg-white text-danger text-[13px] font-bold shrink-0"
          >
            Back up now
          </button>
        </div>
      )}
      <div className="h-full w-full flex bg-bg overflow-hidden">
        {/* Desktop sidebar navigation */}
        <aside className="hidden lg:flex w-[252px] shrink-0 flex-col bg-surface border-r border-line">
          <div className="h-[72px] bg-primary px-5 flex flex-col justify-center shrink-0">
            <span className="text-[17px] font-bold text-white truncate">
              {store.setting('pharmacy_name')}
            </span>
            <span className="text-[11.5px] text-white/75">My Pharmacy · by JustSoft</span>
          </div>

          <div className="p-3.5 flex flex-col gap-2">
            <PrimaryButton
              onClick={() => setModal({ type: 'checkout' })}
              className="w-full"
            >
              <ShoppingCart className="w-4 h-4" />
              {cartCount > 0 ? `Open cart (${cartCount})` : 'New sale'}
            </PrimaryButton>
            <PWAInstallButton className="w-full" />
          </div>

          <nav className="flex-1 px-3 flex flex-col gap-1">
            {NAV_ITEMS.map(({ target, label, Icon }) => {
              const active = tab === target;
              return (
                <button
                  key={target}
                  type="button"
                  onClick={() => handleGoTab(target)}
                  className={`h-11 px-3 rounded-[10px] flex items-center gap-3 text-[14px] cursor-pointer transition-colors ${
                    active
                      ? 'bg-primary-soft text-primary font-bold'
                      : 'text-muted hover:bg-bg hover:text-ink font-medium'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  <span className="flex-1 text-left">{label}</span>
                  {target === 'settings' && !staffMode && store.hasPin() && !pinUnlocked ? (
                    <Lock className="w-3.5 h-3.5 text-faint" />
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="p-3.5 border-t border-line flex flex-col gap-2.5">
            {staffMode && currentUser ? (
              <div className="rounded-[12px] border border-line p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-bold text-ink truncate">{currentUser.name}</div>
                  <div className="text-[11px] text-muted">{currentUser.role}</div>
                </div>
                <button
                  type="button"
                  onClick={() => lockNow('manual')}
                  className="h-8 px-2.5 rounded-[8px] bg-bg text-[12px] font-bold text-ink inline-flex items-center gap-1 cursor-pointer hover:bg-line"
                  aria-label="Lock and switch person"
                >
                  <Lock className="w-3.5 h-3.5" /> Lock
                </button>
              </div>
            ) : null}
            <div className="rounded-[12px] bg-bg p-3 flex flex-col gap-0.5">
              <span className="text-[11.5px] font-bold text-muted">Today</span>
              <span className="text-[16px] font-bold text-ink">
                {money(summary.today_total)}
              </span>
              {canSeeProfit ? (
                <span className="text-[11.5px] font-bold text-ok">
                  Profit {money(summary.today_profit)}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setModal({ type: 'legal', tab: 'privacy' })}
              className="w-full h-8 px-2 rounded-[8px] flex items-center justify-center gap-1.5 text-[12px] font-bold text-muted hover:text-ink hover:bg-bg transition-colors cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" />
              About &amp; Legal · JustSoft
            </button>
          </div>
        </aside>

        {/* Main shell column */}
        <div className="relative flex-1 min-w-0 h-full flex flex-col bg-bg">
          <header className="shrink-0 min-h-[72px] bg-primary lg:bg-surface lg:border-b lg:border-line px-5 lg:px-7 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 flex flex-col justify-center">
              <h1 className="text-[19px] font-bold text-white lg:text-ink leading-tight truncate">
                {barTitle}
              </h1>
              <p className="text-[12.5px] text-white/78 lg:text-muted leading-tight truncate mt-0.5">
                {barSubtitle}
              </p>
            </div>
            <div className="lg:hidden flex items-center gap-2 shrink-0">
              <PWAInstallButton compact />
              {staffMode && currentUser ? (
                <button
                  type="button"
                  onClick={() => lockNow('manual')}
                  className="h-9 px-2.5 rounded-[9px] bg-white/15 text-white text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer max-w-[120px]"
                  aria-label={`Lock (signed in as ${currentUser.name})`}
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  <span className="truncate">{currentUser.name}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setModal({ type: 'checkout' })}
                className="h-9 px-3 rounded-[9px] bg-white/15 text-white text-[13px] font-bold flex items-center gap-1.5 cursor-pointer"
                aria-label="Open cart"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>{cartCount > 0 ? cartCount : 'Cart'}</span>
              </button>
            </div>
          </header>

          <main className="flex-1 min-h-0 overflow-y-auto">
            <div className="w-full max-w-[1160px] mx-auto px-4 lg:px-7 pt-4 lg:pt-6">
              {tab === 'home' && renderHome()}
              {tab === 'stock' && renderStock()}
              {tab === 'sales' && renderSales()}
              {tab === 'settings' && renderSettings()}
            </div>
          </main>

          <nav className="lg:hidden shrink-0 h-[62px] bg-surface border-t border-line grid grid-cols-4">
            {NAV_ITEMS.map(({ target, label, Icon }) => {
              const active = tab === target;
              return (
                <button
                  key={target}
                  type="button"
                  onClick={() => handleGoTab(target)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 text-[11.5px] cursor-pointer transition-colors ${
                    active ? 'text-primary font-bold' : 'text-muted font-normal hover:text-ink'
                  }`}
                >
                  {active ? (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 w-9 h-[3px] rounded-full bg-primary" />
                  ) : null}
                  <Icon className="w-[18px] h-[18px]" />
                  {label}
                </button>
              );
            })}
          </nav>

          {cartCount > 0 && modal.type === 'none' ? (
            <button
              type="button"
              onClick={() => setModal({ type: 'checkout' })}
              className="lg:hidden absolute bottom-[74px] right-4 z-30 h-11 px-4 rounded-full bg-primary text-white text-[13.5px] font-bold shadow-lg flex items-center gap-2 cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              Checkout ({cartCount})
            </button>
          ) : null}

          {toast ? (
            <div className="pointer-events-none absolute bottom-[78px] lg:bottom-6 left-1/2 -translate-x-1/2 z-40 max-w-[90%] rounded-full bg-[#17211F]/92 px-4 h-10 flex items-center justify-center text-white text-[13.5px] font-bold whitespace-nowrap shadow-md">
              {toast}
            </div>
          ) : null}
        </div>
      </div>

      {/* Modals */}
      {modal.type === 'detail' && modalMed ? (
        <MedicineDetailSheet
          med={modalMed}
          store={store}
          money={money}
          onClose={() => setModal({ type: 'none' })}
          onRestock={() =>
            guardProtected(() => setModal({ type: 'restock', id: modalMed.id }), 'receiving stock', 'receive_stock')
          }
          onAdjust={() =>
            guardProtected(() => setModal({ type: 'adjust', id: modalMed.id }), 'a stock adjustment', 'adjust_stock')
          }
          onEdit={() =>
            guardProtected(() => setModal({ type: 'form', id: modalMed.id }), 'editing this medicine', 'edit_medicine')
          }
          onDelete={() =>
            guardProtected(() => setModal({ type: 'delete', id: modalMed.id }), 'deleting medicines', 'delete_medicine')
          }
          onAddToCart={() => {
            addToCart(modalMed.id);
            setModal({ type: 'none' });
          }}
        />
      ) : null}

      {modal.type === 'form' ? (
        <MedicineFormSheet
          med={modal.id !== null ? store.get(modal.id) : null}
          store={store}
          onClose={() => setModal({ type: 'none' })}
          onSaved={(msg) => {
            setModal({ type: 'none' });
            notify(msg);
            refresh();
          }}
        />
      ) : null}

      {modal.type === 'restock' && modalMed ? (
        <RestockSheet
          med={modalMed}
          store={store}
          onClose={() => setModal({ type: 'none' })}
          onSaved={(msg) => {
            setModal({ type: 'none' });
            notify(msg);
            refresh();
          }}
        />
      ) : null}

      {modal.type === 'adjust' && modalMed ? (
        <AdjustStockSheet
          med={modalMed}
          store={store}
          onClose={() => setModal({ type: 'none' })}
          onSaved={(msg) => {
            setModal({ type: 'none' });
            notify(msg);
            refresh();
          }}
        />
      ) : null}

      {modal.type === 'delete' && modalMed ? (
        <ConfirmDeleteSheet
          med={modalMed}
          store={store}
          onClose={() => setModal({ type: 'none' })}
          onDeleted={(msg) => {
            setCart((prev) => prev.filter((c) => c.medicineId !== modalMed.id));
            setModal({ type: 'none' });
            notify(msg);
            refresh();
          }}
        />
      ) : null}

      {modal.type === 'checkout' ? (
        <CheckoutSheet
          cart={cart}
          setCart={setCart}
          store={store}
          money={money}
          requestApproval={(action, label, onApproved) =>
            setApprovalPrompt({
              action,
              label,
              onApproved: () => {
                setApprovalPrompt(null);
                onApproved();
              },
            })
          }
          onClose={() => setModal({ type: 'none' })}
          onCompleted={(receipt) => {
            refresh();
            notify(`Receipt ${receipt.receipt_no} recorded`);
            setModal({ type: 'receipt', id: receipt.id });
          }}
        />
      ) : null}

      {modal.type === 'receipt' && modalReceipt ? (
        <ReceiptSheet
          receipt={modalReceipt}
          store={store}
          money={money}
          onClose={() => setModal({ type: 'none' })}
          onRequestRefund={() => {
            if (store.staffMode()) {
              if (store.can('refund')) return true;
              setApprovalPrompt({
                action: 'refund',
                label: 'this refund',
                onApproved: () => {
                  setApprovalPrompt(null);
                  setRevision((r) => r + 1);
                },
              });
              return false;
            }
            if (!store.hasPin() || pinUnlocked) return true;
            setPinPrompt({
              title: 'PIN required for refund',
              subtitle: 'Enter your local PIN to issue a refund.',
              onSuccess: () => {
                setPinUnlocked(true);
                setPinPrompt(null);
              },
            });
            return false;
          }}
          onRefunded={(msg) => {
            refresh();
            notify(msg);
          }}
        />
      ) : null}

      {approvalPrompt ? (
        <ApprovalSheet
          store={store}
          action={approvalPrompt.action}
          label={approvalPrompt.label}
          onClose={() => setApprovalPrompt(null)}
          onApproved={approvalPrompt.onApproved}
        />
      ) : null}

      {modal.type === 'legal' ? (
        <AboutLegalSheet
          initialTab={modal.tab}
          accepted={legalAccepted}
          hasPin={store.hasPin() || staffMode}
          onClose={() => setModal({ type: 'none' })}
          onReviewAgreement={() => {
            setModal({ type: 'none' });
            setReviewingAgreement(true);
          }}
        />
      ) : null}

      {pinPrompt ? (
        <PinLockSheet
          title={pinPrompt.title}
          subtitle={pinPrompt.subtitle}
          store={store}
          onClose={() => setPinPrompt(null)}
          onUnlocked={pinPrompt.onSuccess}
        />
      ) : null}

      {agreementScreen}

      <OfflineIndicator />
    </>
  );
}
