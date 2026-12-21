import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  Plus,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  PharmacyStore,
  REPAYMENT_METHODS,
  addDaysIso,
  formatDate,
  formatSaleStamp,
  todayIso,
  type Customer,
  type ExpenseCategory,
  type PurchaseOrder,
  type RepaymentMethod,
} from '../lib/pharmacyStore';
import {
  AGING_BUCKETS,
  creditAging,
  debtReminderText,
  openExternal,
  whatsAppLink,
} from '../lib/sharing';
import {
  Card,
  Divider,
  Field,
  Labeled,
  PrimaryButton,
  SecondaryButton,
  Sheet,
} from './ui';

export function TrendChartsPanel({
  store,
  currency,
}: {
  store: PharmacyStore;
  currency: string;
}) {
  const [range, setRange] = useState<'daily' | 'monthly'>('daily');
  const data = range === 'daily' ? store.dailyTrend(14) : store.monthlyTrend(6);

  return (
    <Card className="p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-[16px] font-bold text-ink">
            Revenue &amp; profit trend
          </h3>
          <p className="text-[12px] text-muted">
            {range === 'daily' ? 'Last 14 days' : 'Last 6 months'} (excludes refunded receipts)
          </p>
        </div>
        <div className="inline-flex rounded-[9px] border border-line bg-bg p-0.5 gap-0.5">
          <button
            type="button"
            onClick={() => setRange('daily')}
            className={`h-7 px-3 rounded-[7px] text-[12px] font-bold cursor-pointer ${
              range === 'daily' ? 'bg-surface text-primary shadow-xs' : 'text-muted'
            }`}
          >
            Daily (14d)
          </button>
          <button
            type="button"
            onClick={() => setRange('monthly')}
            className={`h-7 px-3 rounded-[7px] text-[12px] font-bold cursor-pointer ${
              range === 'monthly' ? 'bg-surface text-primary shadow-xs' : 'text-muted'
            }`}
          >
            Monthly (6m)
          </button>
        </div>
      </div>

      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E6E4" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#5E6B68' }}
              axisLine={{ stroke: '#E2E6E4' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: '#5E6B68' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={(value) => [`${currency} ${Number(value).toFixed(2)}`, '']}
              contentStyle={{
                borderRadius: 10,
                border: '1px solid #E2E6E4',
                fontSize: 12,
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="revenue" name="Revenue" fill="#0E6B5C" radius={[4, 4, 0, 0]} />
            <Bar dataKey="profit" name="Profit" fill="#4BA894" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export function ReorderPoView({
  store,
  money,
  onChanged,
}: {
  store: PharmacyStore;
  money: (value: number) => string;
  onChanged: (message: string) => void;
}) {
  const suggestions = store.reorderSuggestions();
  const orders = store.purchaseOrders();

  const [qtyOverrides, setQtyOverrides] = useState<Record<number, string>>({});
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [batchForm, setBatchForm] = useState<
    Record<number, { batch_no: string; expiry: string; unit_cost: string }>
  >({});
  const [error, setError] = useState('');

  // Group suggestions by supplier
  const grouped = new Map<string, typeof suggestions>();
  for (const s of suggestions) {
    const list = grouped.get(s.supplier) ?? [];
    list.push(s);
    grouped.set(s.supplier, list);
  }

  const handleCreatePo = (supplier: string, list: typeof suggestions) => {
    try {
      const items = list.map((s) => {
        const raw = qtyOverrides[s.med.id];
        const qty =
          raw !== undefined && raw.trim() !== ''
            ? Number.parseInt(raw, 10)
            : s.suggested_qty;
        return {
          medicine_id: s.med.id,
          name: s.med.name,
          quantity: Number.isFinite(qty) ? qty : 0,
          unit_cost: s.est_unit_cost,
        };
      });
      const po = store.createPurchaseOrder({ supplier, items });
      setError('');
      onChanged(`Created purchase order ${po.po_no}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const openReceiveSheet = (po: PurchaseOrder) => {
    const defaultExpiry = addDaysIso(todayIso(), 365);
    const initial: Record<number, { batch_no: string; expiry: string; unit_cost: string }> = {};
    for (const item of po.items) {
      initial[item.medicine_id] = {
        batch_no: '',
        expiry: defaultExpiry,
        unit_cost: item.unit_cost.toFixed(2),
      };
    }
    setBatchForm(initial);
    setReceivingPo(po);
    setError('');
  };

  const handleConfirmReceive = () => {
    if (!receivingPo) return;
    try {
      store.receivePurchaseOrder(receivingPo.id, batchForm);
      const poNo = receivingPo.po_no;
      setReceivingPo(null);
      setError('');
      onChanged(`${poNo} received into inventory`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {error ? <p className="text-[13px] text-danger font-bold">{error}</p> : null}

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[16px] font-bold text-ink">
            Supplier reorder list ({suggestions.length})
          </h3>
        </div>

        {grouped.size === 0 ? (
          <Card className="p-4 text-[14px] text-muted">
            All medicines are currently above their reorder level.
          </Card>
        ) : (
          Array.from(grouped.entries()).map(([supplier, list]) => {
            const estTotal = list.reduce((sum, s) => {
              const raw = qtyOverrides[s.med.id];
              const qty =
                raw !== undefined && raw.trim() !== ''
                  ? Number.parseInt(raw, 10) || 0
                  : s.suggested_qty;
              return sum + qty * s.est_unit_cost;
            }, 0);

            return (
              <Card key={supplier} className="p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-[15px] font-bold text-ink">{supplier}</div>
                    <div className="text-[12px] text-muted">
                      {list.length} item{list.length !== 1 ? 's' : ''} · Est. {money(estTotal)}
                    </div>
                  </div>
                  <PrimaryButton
                    onClick={() => handleCreatePo(supplier, list)}
                    className="h-9 px-3 text-[13px]"
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    Create PO
                  </PrimaryButton>
                </div>

                <div className="divide-y divide-line">
                  {list.map((s) => (
                    <div
                      key={s.med.id}
                      className="py-2 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-bold text-ink truncate">
                          {s.med.name}
                        </div>
                        <div className="text-[12px] text-muted">
                          {store.sellableQuantity(s.med)} left (reorder at {s.reorder_level}) · Cost{' '}
                          {money(s.est_unit_cost)}
                        </div>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={qtyOverrides[s.med.id] ?? String(s.suggested_qty)}
                        onChange={(e) =>
                          setQtyOverrides((prev) => ({
                            ...prev,
                            [s.med.id]: e.target.value.replace(/[^0-9]/g, ''),
                          }))
                        }
                        aria-label={`Order quantity for ${s.med.name}`}
                        className="w-16 h-9 text-center rounded-[8px] border border-[#D1D9D6] text-[13.5px] font-bold shrink-0"
                      />
                    </div>
                  ))}
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Purchase Orders History */}
      <div className="flex flex-col gap-2.5">
        <h3 className="text-[16px] font-bold text-ink">Purchase orders</h3>
        {orders.length === 0 ? (
          <Card className="p-4 text-[14px] text-muted">
            No purchase orders yet. Create one from the reorder list above.
          </Card>
        ) : (
          <div className="flex flex-col gap-2.5">
            {orders.map((po) => (
              <Card key={po.id} className="p-4 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-bold text-ink">{po.po_no}</span>
                      <span
                        className={`rounded-full px-2 h-5 text-[10.5px] font-bold inline-flex items-center uppercase ${
                          po.status === 'received'
                            ? 'bg-ok-soft text-ok'
                            : po.status === 'cancelled'
                            ? 'bg-danger-soft text-danger'
                            : 'bg-warn-soft text-warn'
                        }`}
                      >
                        {po.status}
                      </span>
                    </div>
                    <div className="text-[12.5px] text-muted">
                      {po.supplier} · {po.items.length} item{po.items.length !== 1 ? 's' : ''} ·{' '}
                      {formatSaleStamp(po.created_at)}
                    </div>
                  </div>
                  <span className="text-[15px] font-bold text-ink">
                    {money(po.total_cost)}
                  </span>
                </div>

                <div className="text-[12.5px] text-muted">
                  {po.items.map((it) => `${it.name} ×${it.quantity}`).join(', ')}
                </div>

                {po.status === 'ordered' ? (
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <PrimaryButton
                      onClick={() => openReceiveSheet(po)}
                      className="h-9 px-3 text-[12.5px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Receive order
                    </PrimaryButton>
                    <SecondaryButton
                      tone="danger"
                      onClick={() => {
                        store.cancelPurchaseOrder(po.id);
                        onChanged(`${po.po_no} cancelled`);
                      }}
                      className="h-9 px-3 text-[12.5px]"
                    >
                      Cancel
                    </SecondaryButton>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        )}
      </div>

      {receivingPo ? (
        <Sheet
          title={`Receive ${receivingPo.po_no}`}
          subtitle="Enter batch numbers and expiry dates for received stock."
          error={error}
          wide
          onClose={() => setReceivingPo(null)}
          actions={
            <>
              <SecondaryButton
                tone="muted"
                onClick={() => setReceivingPo(null)}
                className="flex-1"
              >
                Cancel
              </SecondaryButton>
              <PrimaryButton onClick={handleConfirmReceive} className="flex-1">
                Receive into stock
              </PrimaryButton>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            {receivingPo.items.map((item) => {
              const entry = batchForm[item.medicine_id] ?? {
                batch_no: '',
                expiry: addDaysIso(todayIso(), 365),
                unit_cost: item.unit_cost.toFixed(2),
              };
              return (
                <div
                  key={item.medicine_id}
                  className="border border-line rounded-[12px] p-3 flex flex-col gap-2"
                >
                  <div className="text-[14px] font-bold text-ink">
                    {item.name} · {item.quantity} units
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Labeled label="Batch #">
                      <Field
                        value={entry.batch_no}
                        onChange={(v) =>
                          setBatchForm((prev) => ({
                            ...prev,
                            [item.medicine_id]: { ...entry, batch_no: v },
                          }))
                        }
                        placeholder="Optional"
                      />
                    </Labeled>
                    <Labeled label="Expiry *">
                      <Field
                        value={entry.expiry}
                        onChange={(v) =>
                          setBatchForm((prev) => ({
                            ...prev,
                            [item.medicine_id]: { ...entry, expiry: v },
                          }))
                        }
                        placeholder="YYYY-MM-DD"
                      />
                    </Labeled>
                    <Labeled label="Unit cost">
                      <Field
                        value={entry.unit_cost}
                        onChange={(v) =>
                          setBatchForm((prev) => ({
                            ...prev,
                            [item.medicine_id]: {
                              ...entry,
                              unit_cost: v.replace(/[^0-9.]/g, ''),
                            },
                          }))
                        }
                        inputMode="decimal"
                      />
                    </Labeled>
                  </div>
                </div>
              );
            })}
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

export function CreditLedgerView({
  store,
  money,
  onChanged,
  guardProtectedAction,
}: {
  store: PharmacyStore;
  money: (value: number) => string;
  onChanged: (message: string) => void;
  guardProtectedAction?: (action: () => void) => void;
}) {
  const customers = store.customers();
  const payments = store.creditPayments();
  const totalOutstanding = store.totalCreditOutstanding();
  const aging = creditAging(customers, store.receipts(100000), todayIso());
  const shop = {
    name: store.setting('pharmacy_name'),
    phone: store.setting('phone'),
  };
  const remind = (c: Customer) => {
    const days = aging.byCustomer.get(c.id)?.oldest_days ?? null;
    openExternal(whatsAppLink(debtReminderText(c, shop, money, days), c.phone));
  };

  const [addingCustomer, setAddingCustomer] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [payingCustomer, setPayingCustomer] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<RepaymentMethod>('Cash');
  const [payNote, setPayNote] = useState('');
  const [error, setError] = useState('');

  const handleAddCustomer = () => {
    try {
      store.addCustomer(name, phone, note);
      setName('');
      setPhone('');
      setNote('');
      setAddingCustomer(false);
      setError('');
      onChanged('Customer added');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRecordPayment = () => {
    if (!payingCustomer) return;
    try {
      store.recordCreditPayment(payingCustomer.id, payAmount, payMethod, payNote);
      store.clearApproval();
      setPayingCustomer(null);
      setPayAmount('');
      setPayNote('');
      setError('');
      onChanged('Credit repayment recorded');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card className="p-4 flex flex-col gap-0.5">
          <span className="text-[12px] font-bold text-muted">Total credit outstanding</span>
          <span
            className={`text-[24px] font-bold ${
              totalOutstanding > 0 ? 'text-warn' : 'text-ink'
            }`}
          >
            {money(totalOutstanding)}
          </span>
          <span className="text-[12px] text-faint">
            {customers.filter((c) => c.balance > 0).length} customer(s) with open balance
          </span>
        </Card>
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-[14px] font-bold text-ink">Customer tabs</div>
            <div className="text-[12px] text-muted">
              Select &ldquo;Credit&rdquo; at checkout to charge a customer.
            </div>
          </div>
          <PrimaryButton onClick={() => setAddingCustomer(true)} className="shrink-0">
            <UserPlus className="w-4 h-4" />
            Add
          </PrimaryButton>
        </Card>
      </div>

      {totalOutstanding > 0 ? (
        <Card className="p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold text-ink">How old is the debt?</h3>
            <span className="text-[11.5px] text-faint">Days since the credit sale</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AGING_BUCKETS.map((b) => (
              <div
                key={b}
                className={`rounded-[10px] p-2.5 flex flex-col gap-0.5 ${
                  b === '90+' && aging.totals[b] > 0
                    ? 'bg-danger-soft'
                    : b === '61-90' && aging.totals[b] > 0
                    ? 'bg-warn-soft'
                    : 'bg-bg'
                }`}
              >
                <span className="text-[11.5px] font-bold text-muted">{b} days</span>
                <span className="text-[15px] font-bold text-ink">{money(aging.totals[b])}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card className="divide-y divide-line">
        {customers.length === 0 ? (
          <div className="p-5 text-[14px] text-muted">
            No credit customers yet. Add loyal customers to track pay-later tabs and repayments.
          </div>
        ) : (
          customers.map((c) => (
            <div key={c.id} className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[15px] font-bold text-ink truncate">{c.name}</div>
                <div className="text-[12px] text-muted">
                  {c.phone || 'No phone'}
                  {c.note ? ` · ${c.note}` : ''}
                  {c.balance > 0 && (aging.byCustomer.get(c.id)?.oldest_days ?? 0) > 0
                    ? ` · oldest ${aging.byCustomer.get(c.id)?.oldest_days} days`
                    : ''}
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <div
                    className={`text-[15px] font-bold ${
                      c.balance > 0 ? 'text-warn' : 'text-ok'
                    }`}
                  >
                    {money(c.balance)}
                  </div>
                  <div className="text-[11px] text-faint">
                    {c.balance > 0 ? 'Owes' : 'Settled'}
                  </div>
                </div>
                {c.balance > 0 && c.phone ? (
                  <button
                    type="button"
                    onClick={() => remind(c)}
                    className="h-9 w-9 rounded-[10px] border border-line text-[#1F8F4E] flex items-center justify-center cursor-pointer hover:bg-bg"
                    aria-label={`Send WhatsApp reminder to ${c.name}`}
                    title="WhatsApp reminder"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                ) : null}
                {c.balance > 0 ? (
                  <PrimaryButton
                    onClick={() => {
                      const open = () => {
                        setPayingCustomer(c);
                        setPayAmount(c.balance.toFixed(2));
                        setPayMethod('Cash');
                        setPayNote('');
                        setError('');
                      };
                      if (guardProtectedAction) guardProtectedAction(open);
                      else open();
                    }}
                    className="h-9 px-3 text-[12.5px]"
                  >
                    Pay
                  </PrimaryButton>
                ) : null}
              </div>
            </div>
          ))
        )}
      </Card>

      {payments.length > 0 ? (
        <Card className="p-4 flex flex-col gap-2">
          <h3 className="text-[15px] font-bold text-ink">Recent repayments</h3>
          <div className="divide-y divide-line">
            {payments.slice(0, 20).map((p) => (
              <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[13.5px] font-bold text-ink">{p.customer_name}</div>
                  <div className="text-[12px] text-muted">
                    {p.method} · {formatSaleStamp(p.paid_at)}
                    {p.note ? ` · ${p.note}` : ''}
                  </div>
                </div>
                <span className="text-[14px] font-bold text-ok">{money(p.amount)}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {addingCustomer ? (
        <Sheet
          title="Add credit customer"
          error={error}
          onClose={() => setAddingCustomer(false)}
          actions={
            <>
              <SecondaryButton
                tone="muted"
                onClick={() => setAddingCustomer(false)}
                className="flex-1"
              >
                Cancel
              </SecondaryButton>
              <PrimaryButton onClick={handleAddCustomer} className="flex-1">
                Save customer
              </PrimaryButton>
            </>
          }
        >
          <Labeled label="Full name *">
            <Field value={name} onChange={setName} placeholder="e.g. Kwame Mensah" />
          </Labeled>
          <Labeled label="Phone number">
            <Field value={phone} onChange={setPhone} placeholder="e.g. 024 000 0000" />
          </Labeled>
          <Labeled label="Note (optional)">
            <Field value={note} onChange={setNote} placeholder="e.g. Regular customer" />
          </Labeled>
        </Sheet>
      ) : null}

      {payingCustomer ? (
        <Sheet
          title="Record repayment"
          subtitle={`${payingCustomer.name} · Current balance ${money(payingCustomer.balance)}`}
          error={error}
          onClose={() => {
            store.clearApproval();
            setPayingCustomer(null);
          }}
          actions={
            <>
              <SecondaryButton
                tone="muted"
                onClick={() => setPayingCustomer(null)}
                className="flex-1"
              >
                Cancel
              </SecondaryButton>
              <PrimaryButton onClick={handleRecordPayment} className="flex-1">
                Record payment
              </PrimaryButton>
            </>
          }
        >
          <Labeled label={`Amount (${store.setting('currency')}) *`}>
            <Field
              value={payAmount}
              onChange={(v) => setPayAmount(v.replace(/[^0-9.]/g, ''))}
              inputMode="decimal"
            />
          </Labeled>
          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold text-muted">Method</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {REPAYMENT_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayMethod(m)}
                  className={`h-9 rounded-[9px] border text-[12px] font-bold cursor-pointer ${
                    payMethod === m
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface text-muted border-line'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <Labeled label="Note (optional)">
            <Field value={payNote} onChange={setPayNote} placeholder="Optional reference" />
          </Labeled>
        </Sheet>
      ) : null}
    </div>
  );
}

export function CashAndExpensesView({
  store,
  money,
  guardProtectedAction,
  onChanged,
}: {
  store: PharmacyStore;
  money: (value: number) => string;
  guardProtectedAction: (action: () => void) => void;
  onChanged: (message: string) => void;
}) {
  const today = todayIso();
  const cs = store.dailyCashSummary(today);
  const expenses = store.expenses(100);
  const reconciliations = store.reconciliations();

  const [openingFloat, setOpeningFloat] = useState('0');
  const [countedCash, setCountedCash] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [closeError, setCloseError] = useState('');

  const [addingExpense, setAddingExpense] = useState(false);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Supplies');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<RepaymentMethod>('Cash');
  const [expNote, setExpNote] = useState('');
  const [expError, setExpError] = useState('');

  const openVal = Number(openingFloat || 0);
  const expected = (Number.isFinite(openVal) ? openVal : 0) + cs.net_cash_flow;
  const countedNum = countedCash.trim() !== '' ? Number(countedCash) : null;
  const variance = countedNum !== null && Number.isFinite(countedNum) ? countedNum - expected : null;

  const handleCloseDay = () => {
    guardProtectedAction(() => {
      try {
        store.closeDay({
          date: today,
          openingFloatRaw: openingFloat,
          countedCashRaw: countedCash,
          note: closeNote,
        });
        setCountedCash('');
        setCloseNote('');
        setCloseError('');
        onChanged('End-of-day cash reconciliation saved');
      } catch (err) {
        setCloseError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleAddExpense = () => {
    try {
      store.addExpense({
        category: expCategory,
        amountRaw: expAmount,
        payment_method: expMethod,
        note: expNote,
      });
      setExpAmount('');
      setExpNote('');
      setAddingExpense(false);
      setExpError('');
      onChanged('Expense recorded');
    } catch (err) {
      setExpError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Cash drawer reconciliation */}
        <Card className="p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-primary" />
            <div>
              <h3 className="text-[16px] font-bold text-ink">
                End-of-day cash reconciliation
              </h3>
              <p className="text-[12px] text-muted">{formatDate(today)}</p>
            </div>
          </div>

          <div className="bg-bg rounded-[12px] p-3 flex flex-col gap-1.5 text-[13px]">
            <div className="flex justify-between">
              <span className="text-muted">Cash sales</span>
              <span className="font-bold text-ink">+{money(cs.cash_sales)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Cash credit repayments</span>
              <span className="font-bold text-ok">+{money(cs.cash_credit_payments)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Cash expenses</span>
              <span className="font-bold text-danger">-{money(cs.cash_expenses)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Cash refunds</span>
              <span className="font-bold text-danger">-{money(cs.cash_refunds)}</span>
            </div>
            <Divider />
            <div className="flex justify-between text-[14.5px]">
              <span className="font-bold text-ink">Expected drawer cash</span>
              <span className="font-bold text-primary">{money(expected)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Labeled label="Opening float">
              <Field
                value={openingFloat}
                onChange={(v) => setOpeningFloat(v.replace(/[^0-9.]/g, ''))}
                inputMode="decimal"
              />
            </Labeled>
            <Labeled label="Counted cash *">
              <Field
                value={countedCash}
                onChange={(v) => setCountedCash(v.replace(/[^0-9.]/g, ''))}
                placeholder="0.00"
                inputMode="decimal"
              />
            </Labeled>
          </div>

          {variance !== null ? (
            <div
              className={`rounded-[10px] px-3 py-2 text-[13px] font-bold flex justify-between ${
                Math.abs(variance) < 0.01
                  ? 'bg-ok-soft text-ok'
                  : variance > 0
                  ? 'bg-primary-soft text-primary-dark'
                  : 'bg-danger-soft text-danger'
              }`}
            >
              <span>
                {Math.abs(variance) < 0.01
                  ? 'Drawer balanced'
                  : variance > 0
                  ? 'Over by'
                  : 'Short by'}
              </span>
              <span>{money(Math.abs(variance))}</span>
            </div>
          ) : null}

          <Labeled label="Closing note (optional)">
            <Field value={closeNote} onChange={setCloseNote} placeholder="Notes on variance" />
          </Labeled>

          {closeError ? (
            <p className="text-[13px] text-danger font-bold">{closeError}</p>
          ) : null}

          <PrimaryButton onClick={handleCloseDay}>Close day</PrimaryButton>
        </Card>

        {/* Operating expenses */}
        <Card className="p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[16px] font-bold text-ink">Expenses</h3>
              <p className="text-[12px] text-muted">
                Cash expenses automatically reduce expected drawer cash.
              </p>
            </div>
            <PrimaryButton
              onClick={() => {
                setAddingExpense(true);
                setExpError('');
              }}
              className="h-9 px-3 text-[13px] shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add
            </PrimaryButton>
          </div>

          {expenses.length === 0 ? (
            <p className="text-[14px] text-muted py-2">
              No expenses recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-line max-h-[320px] overflow-y-auto">
              {expenses.map((exp) => (
                <div
                  key={exp.id}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-ink">{exp.category}</div>
                    <div className="text-[12px] text-muted truncate">
                      {exp.payment_method} · {formatSaleStamp(exp.spent_at)}
                      {exp.note ? ` · ${exp.note}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[14px] font-bold text-danger">
                      -{money(exp.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        guardProtectedAction(() => {
                          store.deleteExpense(exp.id);
                          onChanged('Expense removed');
                        })
                      }
                      aria-label="Delete expense"
                      className="p-1.5 rounded-[7px] text-muted hover:text-danger hover:bg-danger-soft cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Past closings */}
      {reconciliations.length > 0 ? (
        <Card className="p-4 flex flex-col gap-2">
          <h3 className="text-[15px] font-bold text-ink">Closed days history</h3>
          <div className="divide-y divide-line">
            {reconciliations.map((rc) => (
              <div key={rc.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13.5px] font-bold text-ink">
                    {formatDate(rc.date)}
                  </div>
                  <div className="text-[12px] text-muted">
                    Expected {money(rc.expected_cash)} · Counted {money(rc.counted_cash)}
                    {rc.note ? ` · ${rc.note}` : ''}
                  </div>
                </div>
                <span
                  className={`text-[13px] font-bold shrink-0 ${
                    Math.abs(rc.variance) < 0.01
                      ? 'text-ok'
                      : rc.variance > 0
                      ? 'text-primary'
                      : 'text-danger'
                  }`}
                >
                  {Math.abs(rc.variance) < 0.01
                    ? 'Balanced'
                    : rc.variance > 0
                    ? `+${money(rc.variance)}`
                    : money(rc.variance)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {addingExpense ? (
        <Sheet
          title="Add expense"
          error={expError}
          onClose={() => setAddingExpense(false)}
          actions={
            <>
              <SecondaryButton
                tone="muted"
                onClick={() => setAddingExpense(false)}
                className="flex-1"
              >
                Cancel
              </SecondaryButton>
              <PrimaryButton onClick={handleAddExpense} className="flex-1">
                Save expense
              </PrimaryButton>
            </>
          }
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold text-muted">Category</span>
            <div className="grid grid-cols-3 gap-2">
              {EXPENSE_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setExpCategory(c)}
                  className={`h-9 rounded-[9px] border text-[12px] font-bold cursor-pointer ${
                    expCategory === c
                      ? 'bg-primary-soft text-primary border-primary'
                      : 'bg-surface text-muted border-line'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <Labeled label={`Amount (${store.setting('currency')}) *`}>
            <Field
              value={expAmount}
              onChange={(v) => setExpAmount(v.replace(/[^0-9.]/g, ''))}
              placeholder="0.00"
              inputMode="decimal"
            />
          </Labeled>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold text-muted">Paid with</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {REPAYMENT_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setExpMethod(m)}
                  className={`h-9 rounded-[9px] border text-[12px] font-bold cursor-pointer ${
                    expMethod === m
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface text-muted border-line'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <Labeled label="Note (optional)">
            <Field value={expNote} onChange={setExpNote} placeholder="What was it for?" />
          </Labeled>
        </Sheet>
      ) : null}

    </div>
  );
}
