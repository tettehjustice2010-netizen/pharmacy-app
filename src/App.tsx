import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConfirmDeleteSheet,
  MedicineDetailSheet,
  MedicineFormSheet,
  RestockSheet,
  SalePickerSheet,
  SellSheet,
} from './components/Sheets';
import {
  Card,
  Divider,
  Field,
  Labeled,
  PrimaryButton,
  SecondaryButton,
  StatusPill,
} from './components/ui';
import {
  APP_VERSION,
  PharmacyStore,
  daysUntil,
  formatDate,
  formatHeaderDate,
  formatSaleStamp,
  greeting,
  todayIso,
  type InventoryFilter,
  type Medicine,
  type MedicineStatus,
  type Sale,
} from './lib/pharmacyStore';

type Tab = 'home' | 'stock' | 'sales' | 'settings';

type ActiveModal =
  | { type: 'none' }
  | { type: 'detail'; id: number }
  | { type: 'form'; id: number | null }
  | { type: 'restock'; id: number }
  | { type: 'delete'; id: number }
  | { type: 'salePicker' }
  | { type: 'sell'; id: number };

const NAV_ITEMS: Array<{ target: Tab; label: string }> = [
  { target: 'home', label: 'Overview' },
  { target: 'stock', label: 'Inventory' },
  { target: 'sales', label: 'Sales' },
  { target: 'settings', label: 'Settings' },
];

export default function App() {
  const storeRef = useRef<PharmacyStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new PharmacyStore();
  }
  const store = storeRef.current;

  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<Tab>('home');
  const [inventoryFilter, setInventoryFilter] = useState<InventoryFilter>('all');
  const [searchText, setSearchText] = useState('');
  const [modal, setModal] = useState<ActiveModal>({ type: 'none' });
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Settings form state
  const [settingsName, setSettingsName] = useState(() => store.setting('pharmacy_name'));
  const [settingsCurrency, setSettingsCurrency] = useState(() => store.setting('currency'));
  const [settingsLowStock, setSettingsLowStock] = useState(() =>
    String(store.intSetting('low_stock'))
  );
  const [settingsExpiryDays, setSettingsExpiryDays] = useState(() =>
    String(store.intSetting('expiry_days'))
  );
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
    }, 2600);
  }, []);

  const currency = store.setting('currency');
  const money = useCallback(
    (value: number) =>
      `${currency} ${value.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    [currency]
  );

  // Recompute derived views whenever store data or filters change.
  const summary = useMemo(() => store.summary(), [store, revision]);
  const alerts = useMemo(() => store.alerts(), [store, revision]);
  const recentSales = useMemo(() => store.sales(4), [store, revision]);
  const allSales = useMemo(() => store.sales(200), [store, revision]);
  const stockRows = useMemo(
    () => store.list(searchText, inventoryFilter),
    [store, revision, searchText, inventoryFilter]
  );

  const openInventory = (filter: InventoryFilter = 'all') => {
    setInventoryFilter(filter);
    setTab('stock');
  };

  const openSalePicker = () => {
    const available = store
      .list()
      .filter((m) => m.quantity > 0 && store.status(m) !== 'expired');
    if (available.length === 0) {
      notify('No medicines available to sell');
      return;
    }
    setModal({ type: 'salePicker' });
  };

  const handleLoadSamples = () => {
    store.loadSampleData();
    notify('Sample medicines added');
    refresh();
  };

  const handleGoTab = (target: Tab) => {
    if (target === 'settings') {
      setSettingsName(store.setting('pharmacy_name'));
      setSettingsCurrency(store.setting('currency'));
      setSettingsLowStock(String(store.intSetting('low_stock')));
      setSettingsExpiryDays(String(store.intSetting('expiry_days')));
      setSettingsError('');
    }
    setTab(target);
  };

  const handleSaveSettings = () => {
    try {
      store.saveSettings(
        settingsName,
        settingsCurrency,
        settingsLowStock,
        settingsExpiryDays
      );
      setSettingsName(store.setting('pharmacy_name'));
      setSettingsCurrency(store.setting('currency'));
      setSettingsLowStock(String(store.intSetting('low_stock')));
      setSettingsExpiryDays(String(store.intSetting('expiry_days')));
      setSettingsError('');
      notify('Settings saved');
      refresh();
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : String(err));
    }
  };

  const headerInfo: Record<Tab, [string, string]> = {
    home: [store.setting('pharmacy_name'), formatHeaderDate()],
    stock: ['Inventory', 'Medicines, stock levels and expiry dates'],
    sales: ['Sales', 'Every sale recorded on this device'],
    settings: ['Settings', 'Pharmacy details and alert rules'],
  };

  const [barTitle, barSubtitle] = headerInfo[tab];

  const renderAlertRow = (status: MedicineStatus, med: Medicine) => {
    let reason: string;
    if (status === 'expired') {
      reason = `Expired on ${formatDate(med.expiry)}`;
    } else if (status === 'expiring') {
      const d = daysUntil(med.expiry);
      reason = `Expires in ${d} day${d !== 1 ? 's' : ''}  ·  ${med.quantity} left`;
    } else if (status === 'out') {
      reason = 'No units left';
    } else {
      reason = `Only ${med.quantity} unit${med.quantity !== 1 ? 's' : ''} left`;
    }
    return (
      <button
        key={med.id}
        type="button"
        onClick={() => setModal({ type: 'detail', id: med.id })}
        className="w-full min-h-[52px] rounded-[8px] flex items-center justify-between gap-2.5 text-left hover:bg-[#F7F9F8] active:bg-[#F1F4F3] px-1 -mx-1 transition-colors cursor-pointer"
      >
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <span className="text-[15px] font-bold text-ink truncate">{med.name}</span>
          <span className="text-[13px] text-muted">{reason}</span>
        </div>
        <div className="shrink-0">
          <StatusPill status={status} />
        </div>
      </button>
    );
  };

  const renderSaleRow = (sale: Sale) => (
    <div key={sale.id} className="min-h-[46px] flex items-center justify-between gap-2.5">
      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
        <span className="text-[15px] font-bold text-ink truncate">{sale.name}</span>
        <span className="text-[12.5px] text-muted">
          {sale.quantity} × {money(sale.unit_price)}  ·  {formatSaleStamp(sale.sold_at)}
        </span>
      </div>
      <span className="text-[15px] font-bold text-ink shrink-0">{money(sale.total)}</span>
    </div>
  );

  const renderHome = () => {
    const attention = summary.low + summary.expiring + summary.expired;
    const introLine = summary.medicines
      ? attention
        ? `${attention} item${attention !== 1 ? 's' : ''} need your attention today.`
        : 'All medicines are in good standing.'
      : 'Add your first medicine to start tracking stock and sales.';

    const stats: Array<{
      title: string;
      value: string;
      note: string;
      colorClass: string;
      filter: InventoryFilter;
    }> = [
      {
        title: 'Medicines',
        value: `${summary.medicines}`,
        note: `${summary.units.toLocaleString()} units in stock`,
        colorClass: 'text-ink',
        filter: 'all',
      },
      {
        title: 'Stock value',
        value: money(summary.value),
        note: 'at selling price',
        colorClass: 'text-ink',
        filter: 'all',
      },
      {
        title: 'Low stock',
        value: `${summary.low}`,
        note: `at or below ${store.intSetting('low_stock')} units`,
        colorClass: summary.low ? 'text-warn' : 'text-ink',
        filter: 'low',
      },
      {
        title: 'Expiring / expired',
        value: `${summary.expiring} / ${summary.expired}`,
        note: `within ${store.intSetting('expiry_days')} days`,
        colorClass: summary.expired
          ? 'text-danger'
          : summary.expiring
          ? 'text-warn'
          : 'text-ink',
        filter: summary.expired ? 'expired' : 'expiring',
      },
    ];

    return (
      <div className="h-full overflow-y-auto px-4 pt-[18px] pb-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-[22px] font-bold text-ink leading-tight">{greeting()}</h2>
          <p className="text-[14.5px] text-muted">{introLine}</p>
        </div>

        {/* Hero sales card */}
        <div className="bg-primary rounded-[16px] p-[18px] flex flex-col gap-1">
          <span className="text-[13.5px] font-bold text-white/80">Today&apos;s sales</span>
          <span className="text-[30px] font-bold text-white leading-tight">
            {money(summary.today_total)}
          </span>
          <span className="text-[13.5px] text-white/80">
            {summary.today_count} sale{summary.today_count !== 1 ? 's' : ''} today  ·  {' '}
            {money(summary.week_total)} this week
          </span>
        </div>

        {/* 2x2 Stat grid */}
        <div className="grid grid-cols-2 gap-3">
          {stats.map((st) => (
            <Card
              key={st.title}
              onClick={() => openInventory(st.filter)}
              className="p-3.5 flex flex-col gap-1"
            >
              <span className="text-[12.5px] font-bold text-muted">{st.title}</span>
              <span className={`text-[20px] font-bold leading-tight ${st.colorClass}`}>
                {st.value}
              </span>
              <span className="text-[12px] text-faint">{st.note}</span>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <PrimaryButton onClick={openSalePicker} className="h-[50px]">
            Record a sale
          </PrimaryButton>
          <SecondaryButton
            onClick={() => setModal({ type: 'form', id: null })}
            className="h-[50px]"
          >
            Add medicine
          </SecondaryButton>
        </div>

        {/* Needs attention */}
        <Card className="p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[16px] font-bold text-ink">Needs attention</h3>
            {alerts.length > 0 ? (
              <span className="text-[13px] text-muted">
                {alerts.length} item{alerts.length !== 1 ? 's' : ''}
              </span>
            ) : null}
          </div>

          {!summary.medicines ? (
            <>
              <p className="text-[14px] text-muted leading-snug">
                Your inventory is empty. Add medicines one by one, or load a sample list to
                explore the app.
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
              <div className="flex flex-col gap-2">
                {alerts.slice(0, 6).map((item, idx) => (
                  <div key={item.med.id} className="flex flex-col gap-2">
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

        {/* Recent sales */}
        {recentSales.length > 0 ? (
          <Card className="p-4 flex flex-col gap-3">
            <h3 className="text-[16px] font-bold text-ink">Recent sales</h3>
            <div className="flex flex-col gap-2.5">
              {recentSales.map((sale, idx) => (
                <div key={sale.id} className="flex flex-col gap-2.5">
                  {idx > 0 ? <Divider /> : null}
                  {renderSaleRow(sale)}
                </div>
              ))}
            </div>
          </Card>
        ) : null}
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

    return (
      <div className="h-full flex flex-col px-4 pt-3.5 gap-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex-1">
            <Field
              value={searchText}
              onChange={setSearchText}
              placeholder="Search name, category or batch"
            />
          </div>
          <PrimaryButton
            onClick={() => setModal({ type: 'form', id: null })}
            className="w-[92px] shrink-0"
          >
            + Add
          </PrimaryButton>
        </div>

        <div className="grid grid-cols-4 gap-2 shrink-0">
          {chips.map((c) => {
            const active = inventoryFilter === c.key;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => setInventoryFilter(c.key)}
                className={`h-9 px-1 rounded-[10px] border text-[13px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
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

        <div className="flex-1 overflow-y-auto pb-5 flex flex-col gap-2.5">
          {stockRows.length === 0 ? (
            <Card className="p-5 flex flex-col gap-1.5">
              {searchText.trim() ? (
                <>
                  <h3 className="text-[16px] font-bold text-ink">No matches</h3>
                  <p className="text-[14px] text-muted">
                    Try a different name, category or batch number.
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
            stockRows.map((med) => {
              const status = store.status(med);
              const details = [med.category || 'Other'];
              if (med.batch) details.push(`Batch ${med.batch}`);
              const expiryColor =
                status === 'expired'
                  ? 'text-danger'
                  : status === 'expiring'
                  ? 'text-warn'
                  : 'text-muted';

              return (
                <Card
                  key={med.id}
                  onClick={() => setModal({ type: 'detail', id: med.id })}
                  className="px-4 py-3.5 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[16px] font-bold text-ink truncate">
                      {med.name}
                    </span>
                    <StatusPill status={status} />
                  </div>
                  <span className="text-[13px] text-muted">{details.join('  ·  ')}</span>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[13px] ${expiryColor}`}>
                      Expires {formatDate(med.expiry)}
                    </span>
                    <span className="text-[13.5px] font-bold text-ink text-right">
                      {med.quantity.toLocaleString()} units  ·  {money(med.price)}
                    </span>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </div>
    );
  };

  const renderSales = () => {
    const today = todayIso();
    const groups: Array<{ day: string; label: string; items: Sale[] }> = [];
    for (const sale of allSales) {
      const day = sale.sold_at.slice(0, 10);
      const last = groups[groups.length - 1];
      if (!last || last.day !== day) {
        groups.push({
          day,
          label: day === today ? 'Today' : formatDate(day),
          items: [sale],
        });
      } else {
        last.items.push(sale);
      }
    }

    return (
      <div className="h-full overflow-y-auto px-4 pt-[18px] pb-6 flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Card className="p-3.5 flex flex-col gap-1">
            <span className="text-[12.5px] font-bold text-muted">Today</span>
            <span className="text-[20px] font-bold text-ink leading-tight">
              {money(summary.today_total)}
            </span>
            <span className="text-[12px] text-faint">
              {summary.today_count} sale{summary.today_count !== 1 ? 's' : ''}
            </span>
          </Card>
          <Card className="p-3.5 flex flex-col gap-1">
            <span className="text-[12.5px] font-bold text-muted">This week</span>
            <span className="text-[20px] font-bold text-ink leading-tight">
              {money(summary.week_total)}
            </span>
            <span className="text-[12px] text-faint">
              {summary.week_count} sale{summary.week_count !== 1 ? 's' : ''}
            </span>
          </Card>
        </div>

        <PrimaryButton onClick={openSalePicker}>Record a sale</PrimaryButton>

        <Card className="p-4 flex flex-col gap-3">
          <h3 className="text-[16px] font-bold text-ink">Sales history</h3>
          {groups.length === 0 ? (
            <p className="text-[14px] text-muted leading-snug">
              No sales yet. Sales you record will appear here with the time and amount.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {groups.map((group) => (
                <div key={group.day} className="flex flex-col gap-2.5">
                  <span className="text-[12.5px] font-bold text-primary">
                    {group.label}
                  </span>
                  {group.items.map((sale) => renderSaleRow(sale))}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    );
  };

  const renderSettings = () => (
    <div className="h-full overflow-y-auto px-4 pt-[18px] pb-6 flex flex-col gap-4">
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
      </Card>

      <Card className="p-4 flex flex-col gap-3.5">
        <h3 className="text-[16px] font-bold text-ink">Alert rules</h3>
        <Labeled label="Low stock when units are at or below">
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

      {settingsError ? (
        <p className="text-[13.5px] text-danger">{settingsError}</p>
      ) : null}

      <PrimaryButton onClick={handleSaveSettings}>Save settings</PrimaryButton>

      <Card className="p-4 flex flex-col gap-1.5">
        <h3 className="text-[16px] font-bold text-ink">About</h3>
        <p className="text-[14px] text-muted leading-snug">
          Pharmacy Manager {APP_VERSION}. Works fully offline: your medicines, sales and
          settings are stored only in this browser, so no internet connection is needed.
        </p>
      </Card>
    </div>
  );

  // Modal lookup
  const modalMed =
    'id' in modal && modal.id !== null ? store.get(modal.id) : null;

  return (
    <div className="h-full w-full flex justify-center bg-[#E9ECEA]">
      <div className="relative h-full w-full max-w-[480px] flex flex-col bg-bg sm:shadow-lg sm:border-x sm:border-line overflow-hidden">
        {/* Top app bar */}
        <header className="shrink-0 min-h-[72px] bg-primary px-5 py-3 flex flex-col justify-center">
          <h1 className="text-[19px] font-bold text-white leading-tight truncate">
            {barTitle}
          </h1>
          <p className="text-[13px] text-white/78 leading-tight truncate mt-0.5">
            {barSubtitle}
          </p>
        </header>

        {/* Main screen */}
        <main className="flex-1 min-h-0">
          {tab === 'home' && renderHome()}
          {tab === 'stock' && renderStock()}
          {tab === 'sales' && renderSales()}
          {tab === 'settings' && renderSettings()}
        </main>

        {/* Bottom navigation */}
        <nav className="shrink-0 h-[62px] bg-surface border-t border-line grid grid-cols-4">
          {NAV_ITEMS.map((item) => {
            const active = tab === item.target;
            return (
              <button
                key={item.target}
                type="button"
                onClick={() => handleGoTab(item.target)}
                className={`relative flex items-center justify-center text-[13px] cursor-pointer transition-colors ${
                  active ? 'text-primary font-bold' : 'text-muted font-normal hover:text-ink'
                }`}
              >
                {active ? (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-9 h-[3px] rounded-full bg-primary" />
                ) : null}
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Toast notification */}
        {toast ? (
          <div className="pointer-events-none absolute bottom-[78px] left-1/2 -translate-x-1/2 z-40 max-w-[90%] rounded-full bg-[#17211F]/92 px-4 h-10 flex items-center justify-center text-white text-[14px] font-bold whitespace-nowrap shadow-md">
            {toast}
          </div>
        ) : null}
      </div>

      {/* Active modal sheet */}
      {modal.type === 'detail' && modalMed ? (
        <MedicineDetailSheet
          med={modalMed}
          store={store}
          money={money}
          onClose={() => setModal({ type: 'none' })}
          onRestock={() => setModal({ type: 'restock', id: modalMed.id })}
          onEdit={() => setModal({ type: 'form', id: modalMed.id })}
          onDelete={() => setModal({ type: 'delete', id: modalMed.id })}
          onSell={() => setModal({ type: 'sell', id: modalMed.id })}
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

      {modal.type === 'delete' && modalMed ? (
        <ConfirmDeleteSheet
          med={modalMed}
          store={store}
          onClose={() => setModal({ type: 'none' })}
          onDeleted={(msg) => {
            setModal({ type: 'none' });
            notify(msg);
            refresh();
          }}
        />
      ) : null}

      {modal.type === 'salePicker' ? (
        <SalePickerSheet
          meds={store
            .list()
            .filter((m) => m.quantity > 0 && store.status(m) !== 'expired')}
          money={money}
          onClose={() => setModal({ type: 'none' })}
          onPick={(id) => setModal({ type: 'sell', id })}
        />
      ) : null}

      {modal.type === 'sell' && modalMed ? (
        <SellSheet
          med={modalMed}
          store={store}
          money={money}
          onClose={() => setModal({ type: 'none' })}
          onSold={(msg) => {
            setModal({ type: 'none' });
            notify(msg);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}
