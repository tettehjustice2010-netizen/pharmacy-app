import { useState } from 'react';
import {
  Barcode,
  Copy,
  MessageCircle,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  ShoppingCart,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  ADJUSTMENT_REASONS,
  CATEGORIES,
  PAYMENT_METHODS,
  PharmacyStore,
  formatDate,
  formatReceiptDateTime,
  formatSaleStamp,
  todayIso,
  type AdjustmentReason,
  type Medicine,
  type PaymentMethod,
  type Receipt,
} from '../lib/pharmacyStore';
import type { Action } from '../lib/security';
import { openExternal, renderReceiptText, whatsAppLink } from '../lib/sharing';
import { RECEIPT_FOOTER_NOTE } from './LegalViews';
import {
  DangerButton,
  Field,
  Labeled,
  LogTypePill,
  PrimaryButton,
  SecondaryButton,
  Sheet,
  StatusPill,
} from './ui';

export interface CartItem {
  medicineId: number;
  quantity: number;
}

function filterInt(val: string): string {
  return val.replace(/[^0-9]/g, '');
}

function filterFloat(val: string): string {
  const cleaned = val.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export function PinLockSheet({
  title = 'Enter PIN',
  subtitle = 'This action is protected by your local PIN lock.',
  store,
  onClose,
  onUnlocked,
}: {
  title?: string;
  subtitle?: string;
  store: PharmacyStore;
  onClose: () => void;
  onUnlocked: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (store.verifyPin(pin)) {
      onUnlocked();
    } else {
      setError('Incorrect PIN. Please try again.');
      setPin('');
    }
  };

  return (
    <Sheet
      title={title}
      subtitle={subtitle}
      error={error}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Cancel
          </SecondaryButton>
          <PrimaryButton onClick={() => handleSubmit()} className="flex-1">
            <Lock className="w-4 h-4" />
            Unlock
          </PrimaryButton>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <Labeled label="4–6 digit PIN">
          <Field
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(v) => {
              setError('');
              setPin(filterInt(v).slice(0, 6));
            }}
            placeholder="••••"
          />
        </Labeled>
      </form>
    </Sheet>
  );
}

export function MedicineDetailSheet({
  med,
  store,
  money,
  onClose,
  onRestock,
  onAdjust,
  onEdit,
  onDelete,
  onAddToCart,
}: {
  med: Medicine;
  store: PharmacyStore;
  money: (value: number) => string;
  onClose: () => void;
  onRestock: () => void;
  onAdjust: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddToCart: () => void;
}) {
  const status = store.status(med);
  const sellable = store.sellableQuantity(med);
  const canSell = sellable > 0;
  const unitProfit = med.price - med.cost_price;
  const marginPct = med.price > 0 ? (unitProfit / med.price) * 100 : 0;
  const logs = store.stockLogs({ medicineId: med.id, limit: 8 });
  const today = todayIso();

  const facts: Array<[string, string]> = [
    ['Category', med.category || 'Other'],
    ['Barcode / SKU', med.barcode || 'Not set'],
    ['Manufacturer', med.manufacturer || 'Not recorded'],
    ['Supplier', med.supplier || 'Not recorded'],
    ['Total / sellable', `${med.quantity.toLocaleString()} / ${sellable.toLocaleString()} units`],
    [
      'Reorder level',
      med.reorder_level !== null
        ? `${med.reorder_level.toLocaleString()} units`
        : `${store.intSetting('low_stock')} units (default)`,
    ],
    ['Avg cost price', money(med.cost_price)],
    ['Selling price', money(med.price)],
    [
      'Est. profit / unit',
      `${money(unitProfit)}${med.price > 0 ? ` (${marginPct.toFixed(0)}%)` : ''}`,
    ],
  ];

  return (
    <Sheet
      title={med.name}
      subtitle={med.manufacturer || med.category}
      wide
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Close
          </SecondaryButton>
          <PrimaryButton onClick={onAddToCart} disabled={!canSell} className="flex-1">
            <ShoppingCart className="w-4 h-4" />
            Add to cart
          </PrimaryButton>
        </>
      }
    >
      <div className="flex items-center gap-2 flex-wrap">
        <StatusPill status={status} />
        <span className="text-[12px] text-muted font-bold">
          {med.batches.length} batch{med.batches.length !== 1 ? 'es' : ''} · FEFO active
        </span>
      </div>

      <div className="bg-bg rounded-[14px] p-3.5 flex flex-col gap-1.5">
        {facts.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-muted">{label}</span>
            <span className="text-[13px] font-bold text-ink text-right">{value}</span>
          </div>
        ))}
      </div>

      {/* Batches list (FEFO order) */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-bold text-muted">
          Batches (sold earliest expiry first)
        </span>
        <div className="border border-line rounded-[12px] divide-y divide-line">
          {med.batches.map((b, idx) => {
            const expired = b.expiry < today;
            return (
              <div
                key={b.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-[13px]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-ink">
                      {b.batch_no || `Batch ${idx + 1}`}
                    </span>
                    {idx === 0 && !expired && b.quantity > 0 ? (
                      <span className="rounded-full bg-primary-soft text-primary text-[10px] font-bold px-1.5 h-[18px] inline-flex items-center">
                        Next FEFO
                      </span>
                    ) : null}
                    {expired ? (
                      <span className="rounded-full bg-danger-soft text-danger text-[10px] font-bold px-1.5 h-[18px] inline-flex items-center">
                        Expired
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[12px] text-muted">
                    Exp {formatDate(b.expiry)} · Cost {money(b.cost_price)}
                  </div>
                </div>
                <span className="font-bold text-ink shrink-0">
                  {b.quantity.toLocaleString()} units
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <SecondaryButton onClick={onRestock}>+ Batch</SecondaryButton>
        <SecondaryButton onClick={onAdjust}>Adjust</SecondaryButton>
        <SecondaryButton onClick={onEdit}>Edit</SecondaryButton>
        <SecondaryButton tone="danger" onClick={onDelete}>
          Delete
        </SecondaryButton>
      </div>

      {logs.length > 0 ? (
        <div className="flex flex-col gap-1.5 pt-1">
          <span className="text-[12.5px] font-bold text-muted">Recent stock activity</span>
          <div className="border border-line rounded-[12px] divide-y divide-line">
            {logs.map((entry) => (
              <div key={entry.id} className="px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <LogTypePill type={entry.type} />
                    <span className="text-[11.5px] text-faint">
                      {formatSaleStamp(entry.created_at)}
                    </span>
                  </div>
                  <span className="text-[12px] text-muted truncate">
                    {entry.note || 'Stock updated'}
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-[13.5px] font-bold ${
                      entry.delta > 0 ? 'text-ok' : 'text-danger'
                    }`}
                  >
                    {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                  </div>
                  <div className="text-[11px] text-faint">Bal {entry.balance_after}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

export function MedicineFormSheet({
  med,
  store,
  onClose,
  onSaved,
}: {
  med: Medicine | null;
  store: PharmacyStore;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const multiBatch = Boolean(med && med.batches.length > 1);
  const [name, setName] = useState(med?.name ?? '');
  const [category, setCategory] = useState(med?.category || 'Analgesic');
  const [manufacturer, setManufacturer] = useState(med?.manufacturer ?? '');
  const [supplier, setSupplier] = useState(med?.supplier ?? '');
  const [barcode, setBarcode] = useState(med?.barcode ?? '');
  const [batch, setBatch] = useState(med?.batch ?? '');
  const [expiry, setExpiry] = useState(med?.expiry ?? '');
  const [quantity, setQuantity] = useState(med ? String(med.quantity) : '');
  const [reorderLevel, setReorderLevel] = useState(
    med && med.reorder_level !== null ? String(med.reorder_level) : ''
  );
  const [costPrice, setCostPrice] = useState(
    med && med.cost_price > 0 ? med.cost_price.toFixed(2) : ''
  );
  const [price, setPrice] = useState(med ? med.price.toFixed(2) : '');
  const [error, setError] = useState('');

  const currency = store.setting('currency');
  const parsedCost = Number(costPrice || 0);
  const parsedPrice = Number(price || 0);
  const showMargin = Number.isFinite(parsedPrice) && parsedPrice > 0 && Number.isFinite(parsedCost);
  const unitProfit = parsedPrice - parsedCost;
  const marginPct = parsedPrice > 0 ? (unitProfit / parsedPrice) * 100 : 0;

  const handleSave = () => {
    try {
      const payload = {
        name,
        category,
        manufacturer,
        supplier,
        barcode,
        batch,
        expiry,
        quantity,
        reorder_level: reorderLevel === '' ? null : reorderLevel,
        cost_price: costPrice,
        price,
      };
      if (med) {
        store.update(med.id, payload);
        onSaved('Medicine updated');
      } else {
        store.add(payload);
        onSaved('Medicine added');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Sheet
      title={med ? 'Edit medicine' : 'Add medicine'}
      subtitle="Fields marked * are required."
      error={error}
      wide
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Cancel
          </SecondaryButton>
          <PrimaryButton onClick={handleSave} className="flex-1">
            Save
          </PrimaryButton>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-[1.5fr_1fr] gap-2.5">
        <Labeled label="Medicine name *">
          <Field value={name} onChange={setName} placeholder="e.g. Paracetamol 500mg" />
        </Labeled>
        <Labeled label="Barcode / SKU (optional)">
          <Field value={barcode} onChange={setBarcode} placeholder="Scan or type code" />
        </Labeled>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-bold text-muted">Category</span>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {CATEGORIES.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`h-[36px] px-2 rounded-[9px] border text-[12.5px] font-bold transition-colors cursor-pointer truncate ${
                  active
                    ? 'bg-primary-soft text-primary border-primary'
                    : 'bg-surface text-muted border-line hover:bg-[#F6F8F7]'
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Labeled label="Manufacturer">
          <Field
            value={manufacturer}
            onChange={setManufacturer}
            placeholder="e.g. Ernest Chemists"
          />
        </Labeled>
        <Labeled label="Supplier">
          <Field
            value={supplier}
            onChange={setSupplier}
            placeholder="e.g. Ernest Wholesale"
          />
        </Labeled>
      </div>

      {multiBatch ? (
        <div className="rounded-[10px] bg-bg px-3 py-2 text-[12.5px] text-muted">
          This medicine has <strong>{med?.batches.length} batches</strong>. Manage batch
          quantities and expiry dates using <strong>+ Batch</strong> or <strong>Adjust</strong>.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Labeled label="Batch number">
              <Field value={batch} onChange={setBatch} placeholder="e.g. PC2401" />
            </Labeled>
            <Labeled label="Expiry date *">
              <Field
                value={expiry}
                onChange={setExpiry}
                placeholder="YYYY-MM-DD or DD/MM/YYYY"
              />
            </Labeled>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Labeled label="Quantity in stock">
              <Field
                value={quantity}
                onChange={(v) => setQuantity(filterInt(v))}
                placeholder="0"
                inputMode="numeric"
              />
            </Labeled>
            <Labeled
              label="Reorder level"
              hint={`Default ${store.intSetting('low_stock')}`}
            >
              <Field
                value={reorderLevel}
                onChange={(v) => setReorderLevel(filterInt(v))}
                placeholder="Use default"
                inputMode="numeric"
              />
            </Labeled>
          </div>
        </>
      )}

      {multiBatch ? (
        <div className="grid grid-cols-2 gap-2.5">
          <Labeled
            label="Reorder level"
            hint={`Default ${store.intSetting('low_stock')}`}
          >
            <Field
              value={reorderLevel}
              onChange={(v) => setReorderLevel(filterInt(v))}
              placeholder="Use default"
              inputMode="numeric"
            />
          </Labeled>
          <Labeled label={`Selling price (${currency})`}>
            <Field
              value={price}
              onChange={(v) => setPrice(filterFloat(v))}
              placeholder="0.00"
              inputMode="decimal"
            />
          </Labeled>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <Labeled label={`Cost price (${currency})`}>
            <Field
              value={costPrice}
              onChange={(v) => setCostPrice(filterFloat(v))}
              placeholder="0.00"
              inputMode="decimal"
            />
          </Labeled>
          <Labeled label={`Selling price (${currency})`}>
            <Field
              value={price}
              onChange={(v) => setPrice(filterFloat(v))}
              placeholder="0.00"
              inputMode="decimal"
            />
          </Labeled>
        </div>
      )}

      {showMargin ? (
        <div className="rounded-[10px] bg-primary-soft px-3 py-2 flex items-center justify-between text-[13px]">
          <span className="font-bold text-primary-dark">Estimated unit profit</span>
          <span
            className={`font-bold ${
              unitProfit < 0 ? 'text-danger' : 'text-primary-dark'
            }`}
          >
            {currency} {unitProfit.toFixed(2)} ({marginPct.toFixed(1)}% margin)
          </span>
        </div>
      ) : null}
    </Sheet>
  );
}

export function RestockSheet({
  med,
  store,
  onClose,
  onSaved,
}: {
  med: Medicine;
  store: PharmacyStore;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [amount, setAmount] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [expiry, setExpiry] = useState(med.expiry);
  const [costPrice, setCostPrice] = useState(
    med.cost_price > 0 ? med.cost_price.toFixed(2) : ''
  );
  const [note, setNote] = useState(med.supplier ? `Supplier: ${med.supplier}` : '');
  const [error, setError] = useState('');

  const handleSave = () => {
    try {
      const value = amount || '0';
      store.restock(med.id, value, {
        batch_no: batchNo,
        expiry,
        cost_price: costPrice,
        note,
      });
      onSaved(`Added ${Number.parseInt(value, 10).toLocaleString()} units`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Sheet
      title="Receive batch / restock"
      subtitle={`${med.name} · ${med.quantity.toLocaleString()} units across ${med.batches.length} batch(es)`}
      error={error}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Cancel
          </SecondaryButton>
          <PrimaryButton onClick={handleSave} className="flex-1">
            Add batch
          </PrimaryButton>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2.5">
        <Labeled label="Units received *">
          <Field
            value={amount}
            onChange={(v) => setAmount(filterInt(v))}
            placeholder="0"
            inputMode="numeric"
          />
        </Labeled>
        <Labeled label={`Unit cost (${store.setting('currency')})`}>
          <Field
            value={costPrice}
            onChange={(v) => setCostPrice(filterFloat(v))}
            placeholder="0.00"
            inputMode="decimal"
          />
        </Labeled>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Labeled label="Batch number">
          <Field
            value={batchNo}
            onChange={setBatchNo}
            placeholder="e.g. PC2504"
          />
        </Labeled>
        <Labeled label="Expiry date *">
          <Field
            value={expiry}
            onChange={setExpiry}
            placeholder="YYYY-MM-DD"
          />
        </Labeled>
      </div>
      <Labeled label="Note (optional)">
        <Field
          value={note}
          onChange={setNote}
          placeholder="Invoice number or supplier"
        />
      </Labeled>
    </Sheet>
  );
}

export function AdjustStockSheet({
  med,
  store,
  onClose,
  onSaved,
}: {
  med: Medicine;
  store: PharmacyStore;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [mode, setMode] = useState<'remove' | 'add'>('remove');
  const [batchId, setBatchId] = useState<number | undefined>(med.batches[0]?.id);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState<AdjustmentReason>('Stock count');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const handleSave = () => {
    try {
      const delta = store.adjustStock(
        med.id,
        mode,
        amount || '0',
        reason,
        note,
        batchId
      );
      onSaved(
        delta > 0
          ? `Stock increased by ${delta}`
          : `Stock reduced by ${Math.abs(delta)}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Sheet
      title="Adjust stock"
      subtitle={`${med.name} · ${med.quantity.toLocaleString()} units now`}
      error={error}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Cancel
          </SecondaryButton>
          <PrimaryButton onClick={handleSave} className="flex-1">
            Save adjustment
          </PrimaryButton>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMode('remove')}
          className={`h-10 rounded-[10px] border text-[13.5px] font-bold cursor-pointer ${
            mode === 'remove'
              ? 'bg-danger-soft text-danger border-danger'
              : 'bg-surface text-muted border-line'
          }`}
        >
          Remove units
        </button>
        <button
          type="button"
          onClick={() => setMode('add')}
          className={`h-10 rounded-[10px] border text-[13.5px] font-bold cursor-pointer ${
            mode === 'add'
              ? 'bg-ok-soft text-ok border-ok'
              : 'bg-surface text-muted border-line'
          }`}
        >
          Add units
        </button>
      </div>

      {med.batches.length > 1 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-bold text-muted">Batch</span>
          <select
            value={batchId ?? ''}
            onChange={(e) => setBatchId(Number(e.target.value) || undefined)}
            className="w-full h-11 px-3 rounded-[9px] border border-[#D1D9D6] bg-white text-[14px] text-ink outline-none focus:border-primary"
          >
            {med.batches.map((b, idx) => (
              <option key={b.id} value={b.id}>
                {b.batch_no || `Batch ${idx + 1}`} — Exp {formatDate(b.expiry)} ({b.quantity} units)
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <Labeled label="Quantity">
        <Field
          value={amount}
          onChange={(v) => setAmount(filterInt(v))}
          placeholder="0"
          inputMode="numeric"
        />
      </Labeled>

      <div className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-bold text-muted">Reason</span>
        <div className="flex flex-wrap gap-2">
          {ADJUSTMENT_REASONS.map((r) => {
            const active = reason === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className={`h-9 px-3 rounded-[9px] border text-[12.5px] font-bold cursor-pointer ${
                  active
                    ? 'bg-primary-soft text-primary border-primary'
                    : 'bg-surface text-muted border-line'
                }`}
              >
                {r}
              </button>
            );
          })}
        </div>
      </div>

      <Labeled label="Note (optional)">
        <Field value={note} onChange={setNote} placeholder="Extra detail for log" />
      </Labeled>
    </Sheet>
  );
}

export function ConfirmDeleteSheet({
  med,
  store,
  onClose,
  onDeleted,
}: {
  med: Medicine;
  store: PharmacyStore;
  onClose: () => void;
  onDeleted: (message: string) => void;
}) {
  return (
    <Sheet
      title="Delete medicine?"
      subtitle={`${med.name} will be removed from your inventory. Past sales stay in your records.`}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Keep
          </SecondaryButton>
          <DangerButton
            onClick={() => {
              store.delete(med.id);
              onDeleted('Medicine deleted');
            }}
            className="flex-1"
          >
            Delete
          </DangerButton>
        </>
      }
    >
      <></>
    </Sheet>
  );
}

export function CheckoutSheet({
  cart,
  setCart,
  store,
  money,
  onClose,
  onCompleted,
  requestApproval,
}: {
  cart: CartItem[];
  setCart: (next: CartItem[]) => void;
  store: PharmacyStore;
  money: (value: number) => string;
  onClose: () => void;
  onCompleted: (receipt: Receipt) => void;
  /** Ask an Admin to approve (e.g. a discount above the limit), then call `onApproved`. */
  requestApproval?: (action: Action, label: string, onApproved: () => void) => void;
}) {
  const [query, setQuery] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [discount, setDiscount] = useState('');
  const [note, setNote] = useState('');
  const [cashTendered, setCashTendered] = useState('');
  const [error, setError] = useState('');

  const customers = store.customers();
  const available = store.list(query).filter((m) => store.sellableQuantity(m) > 0);

  const cartLines = cart
    .map((item) => {
      const med = store.get(item.medicineId);
      return med ? { ...item, med, sellable: store.sellableQuantity(med) } : null;
    })
    .filter(
      (x): x is { medicineId: number; quantity: number; med: Medicine; sellable: number } =>
        x !== null
    );

  const subtotal = cartLines.reduce((sum, l) => sum + l.quantity * l.med.price, 0);
  const costTotal = cartLines.reduce((sum, l) => sum + l.quantity * l.med.cost_price, 0);
  const parsedDiscount = Number(discount || 0);
  const safeDiscount =
    Number.isFinite(parsedDiscount) && parsedDiscount > 0 ? parsedDiscount : 0;
  const total = Math.max(0, subtotal - safeDiscount);
  const estProfit = total - costTotal;
  const discountLimit = store.discountLimit(subtotal);
  const needsDiscountApproval = store.staffMode() && safeDiscount > discountLimit + 0.0001;
  const tenderedNum = Number(cashTendered || 0);
  const changeDue =
    paymentMethod === 'Cash' && cashTendered !== '' && Number.isFinite(tenderedNum)
      ? tenderedNum - total
      : null;
  const showProfit = store.can('view_reports');

  const addItem = (medId: number) => {
    setError('');
    const med = store.get(medId);
    if (!med) return;
    const sellable = store.sellableQuantity(med);
    const existing = cart.find((c) => c.medicineId === medId);
    if (existing) {
      if (existing.quantity >= sellable) {
        setError(`Only ${sellable} sellable units of ${med.name} in stock`);
        return;
      }
      setCart(
        cart.map((c) =>
          c.medicineId === medId ? { ...c, quantity: c.quantity + 1 } : c
        )
      );
    } else {
      setCart([...cart, { medicineId: medId, quantity: 1 }]);
    }
  };

  // Keyboard-wedge barcode scanner: press Enter to add exact barcode or sole match.
  const handleScanKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    const exact = store.findByBarcode(q);
    if (exact && store.sellableQuantity(exact) > 0) {
      addItem(exact.id);
      setQuery('');
      return;
    }
    if (available.length === 1) {
      addItem(available[0].id);
      setQuery('');
    }
  };

  const updateQty = (medId: number, nextQty: number) => {
    setError('');
    const med = store.get(medId);
    if (!med) return;
    const sellable = store.sellableQuantity(med);
    if (nextQty <= 0) {
      setCart(cart.filter((c) => c.medicineId !== medId));
      return;
    }
    const clamped = Math.min(nextQty, sellable);
    setCart(cart.map((c) => (c.medicineId === medId ? { ...c, quantity: clamped } : c)));
  };

  const handleQuickAddCustomer = () => {
    try {
      const cust = store.addCustomer(newCustName, newCustPhone);
      setCustomerId(cust.id);
      setNewCustName('');
      setNewCustPhone('');
      setAddingCustomer(false);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleComplete = () => {
    if (needsDiscountApproval && requestApproval) {
      requestApproval('approve_discount', `a discount of ${money(safeDiscount)}`, () => {
        complete();
        store.clearApproval();
      });
      return;
    }
    complete();
  };

  const complete = () => {
    try {
      const receipt = store.checkout({
        items: cartLines.map((l) => ({
          medicineId: l.medicineId,
          quantity: l.quantity,
        })),
        payment_method: paymentMethod,
        customer_id: paymentMethod === 'Credit' ? customerId : null,
        discountRaw: discount,
        note,
        cashTenderedRaw: paymentMethod === 'Cash' ? cashTendered : '',
      });
      setCart([]);
      onCompleted(receipt);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Sheet
      title="Checkout cart"
      subtitle="FEFO deducts earliest-expiring batches automatically."
      error={error}
      wide
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Close
          </SecondaryButton>
          <PrimaryButton
            onClick={handleComplete}
            disabled={cartLines.length === 0}
            className="flex-[1.6]"
          >
            {needsDiscountApproval ? 'Get approval & complete' : `Complete sale · ${money(total)}`}
          </PrimaryButton>
        </>
      }
    >
      {/* Active cart items */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[12.5px] font-bold text-muted">
            Cart ({cartLines.reduce((s, l) => s + l.quantity, 0)} items)
          </span>
          {cartLines.length > 0 ? (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-[12px] font-bold text-danger cursor-pointer hover:underline"
            >
              Clear cart
            </button>
          ) : null}
        </div>

        {cartLines.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-line bg-bg px-4 py-4 text-center text-[13.5px] text-muted">
            Your cart is empty. Scan a barcode or pick medicines below.
          </div>
        ) : (
          <div className="border border-line rounded-[12px] divide-y divide-line">
            {cartLines.map(({ med, quantity, sellable }) => (
              <div key={med.id} className="p-3 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-bold text-ink truncate">
                      {med.name}
                    </div>
                    <div className="text-[12px] text-muted">
                      {money(med.price)} each · {sellable} sellable
                    </div>
                  </div>
                  <div className="text-[14.5px] font-bold text-ink shrink-0">
                    {money(med.price * quantity)}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateQty(med.id, quantity - 1)}
                      className="w-8 h-8 rounded-[8px] border border-line bg-surface flex items-center justify-center text-ink hover:bg-bg cursor-pointer"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={String(quantity)}
                      onChange={(e) => {
                        const raw = filterInt(e.target.value);
                        if (raw === '') return;
                        updateQty(med.id, Number.parseInt(raw, 10));
                      }}
                      className="w-12 h-8 text-center rounded-[8px] border border-[#D1D9D6] text-[13.5px] font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => updateQty(med.id, quantity + 1)}
                      className="w-8 h-8 rounded-[8px] border border-line bg-surface flex items-center justify-center text-ink hover:bg-bg cursor-pointer"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateQty(med.id, 0)}
                    className="h-8 px-2 rounded-[8px] text-[12px] font-bold text-danger hover:bg-danger-soft flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Barcode scanner / search quick add */}
      <div className="flex flex-col gap-2">
        <span className="text-[12.5px] font-bold text-muted inline-flex items-center gap-1.5">
          <Barcode className="w-3.5 h-3.5" />
          Scan barcode or search medicine (Enter adds match)
        </span>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleScanKeyDown}
          placeholder="Barcode, medicine name, category or supplier"
          className="w-full h-11 px-3 rounded-[9px] border border-[#D1D9D6] bg-white text-[14.5px] text-ink placeholder:text-faint outline-none focus:border-primary focus:ring-1 focus:ring-primary"
        />
        <div className="max-h-[165px] overflow-y-auto flex flex-col gap-1.5">
          {available.length === 0 ? (
            <p className="text-[13px] text-muted py-2">No available medicines match.</p>
          ) : (
            available.slice(0, 30).map((med) => {
              const sellable = store.sellableQuantity(med);
              const inCart = cart.find((c) => c.medicineId === med.id)?.quantity ?? 0;
              return (
                <button
                  key={med.id}
                  type="button"
                  onClick={() => addItem(med.id)}
                  className="w-full px-3 py-2 rounded-[10px] border border-line bg-surface hover:bg-[#F7F9F8] active:bg-[#EEF2F1] flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-bold text-ink truncate">
                      {med.name}
                    </div>
                    <div className="text-[11.5px] text-muted">
                      {sellable} sellable
                      {med.barcode ? ` · ${med.barcode}` : ''}
                      {inCart > 0 ? ` · ${inCart} in cart` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[13px] font-bold text-ink">
                      {money(med.price)}
                    </span>
                    <span className="w-7 h-7 rounded-full bg-primary-soft text-primary flex items-center justify-center">
                      <Plus className="w-4 h-4" />
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Payment method & summary */}
      <div className="flex flex-col gap-2.5 pt-1">
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-bold text-muted">Payment method</span>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            {PAYMENT_METHODS.map((method) => {
              const active = paymentMethod === method;
              return (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`h-9 rounded-[9px] border text-[12px] font-bold cursor-pointer ${
                    active
                      ? method === 'Credit'
                        ? 'bg-warn text-white border-warn'
                        : 'bg-primary text-white border-primary'
                      : 'bg-surface text-muted border-line hover:bg-bg'
                  }`}
                >
                  {method}
                </button>
              );
            })}
          </div>
        </div>

        {/* Customer selection for Credit sales */}
        {paymentMethod === 'Credit' ? (
          <div className="rounded-[12px] border border-warn/40 bg-warn-soft/40 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-bold text-warn">
                Assign credit tab to customer *
              </span>
              <button
                type="button"
                onClick={() => setAddingCustomer((v) => !v)}
                className="text-[12px] font-bold text-primary inline-flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {addingCustomer ? 'Cancel' : 'New customer'}
              </button>
            </div>
            {addingCustomer ? (
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                <Field
                  value={newCustName}
                  onChange={setNewCustName}
                  placeholder="Customer name"
                />
                <Field
                  value={newCustPhone}
                  onChange={setNewCustPhone}
                  placeholder="Phone (optional)"
                />
                <PrimaryButton onClick={handleQuickAddCustomer}>Add</PrimaryButton>
              </div>
            ) : (
              <select
                value={customerId ?? ''}
                onChange={(e) => setCustomerId(Number(e.target.value) || null)}
                className="w-full h-11 px-3 rounded-[9px] border border-[#D1D9D6] bg-white text-[14px] text-ink outline-none focus:border-primary"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''} — Owes {money(c.balance)}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Labeled label={`Discount (${store.setting('currency')})`}>
            <Field
              value={discount}
              onChange={(v) => setDiscount(filterFloat(v))}
              placeholder="0.00"
              inputMode="decimal"
            />
          </Labeled>
          <Labeled label="Note (optional)">
            <Field
              value={note}
              onChange={setNote}
              placeholder="Reference or note"
            />
          </Labeled>
        </div>

        {needsDiscountApproval ? (
          <p className="text-[12.5px] font-bold text-warn">
            Discounts above {store.intSetting('discount_limit_pct')}% ({money(discountLimit)}) need an
            Admin&apos;s approval.
          </p>
        ) : null}

        {paymentMethod === 'Cash' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
            <Labeled label={`Cash received (${store.setting('currency')}, optional)`}>
              <Field
                value={cashTendered}
                onChange={(v) => setCashTendered(filterFloat(v))}
                placeholder={total > 0 ? total.toFixed(2) : '0.00'}
                inputMode="decimal"
              />
            </Labeled>
            <div
              className={`h-11 rounded-[9px] px-3 flex items-center justify-between text-[14px] font-bold ${
                changeDue === null
                  ? 'bg-bg text-faint'
                  : changeDue < -0.0001
                  ? 'bg-danger-soft text-danger'
                  : 'bg-ok-soft text-ok'
              }`}
            >
              <span>{changeDue !== null && changeDue < -0.0001 ? 'Short by' : 'Change due'}</span>
              <span>{changeDue === null ? '—' : money(Math.abs(changeDue))}</span>
            </div>
          </div>
        ) : null}

        <div className="bg-primary-soft rounded-[14px] p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between text-[13px] text-primary-dark">
            <span>Subtotal</span>
            <span>{money(subtotal)}</span>
          </div>
          {safeDiscount > 0 ? (
            <div className="flex items-center justify-between text-[13px] text-primary-dark">
              <span>Discount</span>
              <span>-{money(safeDiscount)}</span>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[15px] font-bold text-primary-dark">Total</span>
            <span className="text-[22px] font-bold text-primary-dark">
              {money(total)}
            </span>
          </div>
          {cartLines.length > 0 && showProfit ? (
            <div className="flex items-center justify-between text-[12px] text-muted pt-0.5">
              <span>Estimated profit</span>
              <span className={estProfit < 0 ? 'text-danger font-bold' : 'font-bold text-ok'}>
                {money(estProfit)}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}

export function ReceiptSheet({
  receipt,
  store,
  money,
  onClose,
  onRequestRefund,
  onRefunded,
}: {
  receipt: Receipt;
  store: PharmacyStore;
  money: (value: number) => string;
  onClose: () => void;
  onRequestRefund?: () => boolean; // return false if PIN prompt was opened instead
  onRefunded: (message: string) => void;
}) {
  const [confirmingRefund, setConfirmingRefund] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const customer =
    receipt.customer_id !== null ? store.customers().find((c) => c.id === receipt.customer_id) : undefined;
  const [sharePhone, setSharePhone] = useState(customer?.phone ?? '');
  const receiptText = () =>
    renderReceiptText(
      receipt,
      {
        name: store.setting('pharmacy_name'),
        phone: store.setting('phone'),
        address: store.setting('address'),
        footer: store.setting('receipt_footer'),
      },
      money
    );
  const handleWhatsApp = () => openExternal(whatsAppLink(receiptText(), sharePhone || undefined));
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Copy is not available on this device');
    }
  };

  const handleStartRefund = () => {
    if (onRequestRefund && !onRequestRefund()) return;
    setConfirmingRefund(true);
  };

  const handleRefund = () => {
    try {
      store.refundReceipt(receipt.id, refundReason);
      setConfirmingRefund(false);
      onRefunded(`${receipt.receipt_no} refunded and stock restored`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Sheet
      title={`Receipt ${receipt.receipt_no}`}
      subtitle={`${formatReceiptDateTime(receipt.sold_at)} · ${receipt.payment_method}${
        receipt.customer_name ? ` (${receipt.customer_name})` : ''
      }`}
      error={error}
      onClose={onClose}
      actions={
        confirmingRefund ? (
          <>
            <SecondaryButton
              tone="muted"
              onClick={() => setConfirmingRefund(false)}
              className="flex-1"
            >
              Cancel
            </SecondaryButton>
            <DangerButton onClick={handleRefund} className="flex-1">
              Confirm refund
            </DangerButton>
          </>
        ) : (
          <>
            <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
              Close
            </SecondaryButton>
            {!receipt.refunded ? (
              <SecondaryButton
                tone="danger"
                onClick={handleStartRefund}
                className="flex-1"
              >
                <RotateCcw className="w-4 h-4" />
                Refund
              </SecondaryButton>
            ) : null}
          </>
        )
      }
    >
      {receipt.refunded ? (
        <div className="rounded-[10px] bg-danger-soft text-danger px-3 py-2 text-[13px] font-bold">
          Refunded
          {receipt.refunded_at ? ` on ${formatReceiptDateTime(receipt.refunded_at)}` : ''}
          {receipt.refund_reason ? ` — ${receipt.refund_reason}` : ''}
        </div>
      ) : null}

      <div className="border border-line rounded-[12px] divide-y divide-line">
        {receipt.items.map((it, idx) => (
          <div key={`${it.name}-${idx}`} className="p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-ink truncate">{it.name}</div>
              <div className="text-[12px] text-muted">
                {it.quantity} × {money(it.unit_price)}
                {it.batch_allocations && it.batch_allocations.length > 0
                  ? ` · ${it.batch_allocations
                      .map((a) => `${a.batch_no || formatDate(a.expiry)}×${a.quantity}`)
                      .join(', ')}`
                  : ''}
              </div>
            </div>
            <div className="text-[14px] font-bold text-ink shrink-0">
              {money(it.total)}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-bg rounded-[12px] p-3.5 flex flex-col gap-1.5 text-[13.5px]">
        <div className="flex justify-between">
          <span className="text-muted">Subtotal</span>
          <span className="font-bold text-ink">{money(receipt.subtotal)}</span>
        </div>
        {receipt.discount > 0 ? (
          <div className="flex justify-between">
            <span className="text-muted">Discount</span>
            <span className="font-bold text-danger">-{money(receipt.discount)}</span>
          </div>
        ) : null}
        <div className="flex justify-between text-[16px] pt-1 border-t border-line">
          <span className="font-bold text-ink">Total</span>
          <span className="font-bold text-ink">{money(receipt.total)}</span>
        </div>
        {receipt.cash_tendered > 0 ? (
          <>
            <div className="flex justify-between text-[12.5px]">
              <span className="text-muted">Cash received</span>
              <span className="font-bold text-ink">{money(receipt.cash_tendered)}</span>
            </div>
            <div className="flex justify-between text-[12.5px]">
              <span className="text-muted">Change given</span>
              <span className="font-bold text-ink">{money(receipt.change_due)}</span>
            </div>
          </>
        ) : null}
        {store.can('view_reports') ? (
          <div className="flex justify-between text-[12.5px] pt-1">
            <span className="text-muted">Cost / Profit</span>
            <span className="font-bold text-ok">
              {money(receipt.cost_total)} / {money(receipt.profit)}
            </span>
          </div>
        ) : null}
      </div>

      {receipt.served_by || receipt.discount_approved_by ? (
        <div className="text-[12.5px] text-muted">
          {receipt.served_by ? `Served by ${receipt.served_by}` : ''}
          {receipt.discount_approved_by ? ` · Discount approved by ${receipt.discount_approved_by}` : ''}
        </div>
      ) : null}

      {!confirmingRefund ? (
        <div className="rounded-[12px] border border-line p-3 flex flex-col gap-2">
          <span className="text-[12.5px] font-bold text-muted">Send receipt to the customer</span>
          <Field
            value={sharePhone}
            onChange={setSharePhone}
            placeholder="Customer WhatsApp number, e.g. 024 000 0000 (optional)"
            inputMode="tel"
          />
          <div className="grid grid-cols-2 gap-2">
            <PrimaryButton onClick={handleWhatsApp} className="bg-[#1F8F4E]! border-[#1F8F4E]! hover:bg-[#1A7A43]!">
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </PrimaryButton>
            <SecondaryButton onClick={handleCopy}>
              <Copy className="w-4 h-4" />
              {copied ? 'Copied' : 'Copy text'}
            </SecondaryButton>
          </div>
        </div>
      ) : null}

      {receipt.note ? (
        <div className="text-[13px] text-muted">Note: {receipt.note}</div>
      ) : null}

      {confirmingRefund ? (
        <div className="rounded-[12px] border border-danger/30 bg-danger-soft/40 p-3 flex flex-col gap-2">
          <p className="text-[13px] text-danger font-bold">
            This restores batch quantities back into inventory
            {receipt.payment_method === 'Credit'
              ? ' and reduces the customer credit balance.'
              : '.'}
          </p>
          <Labeled label="Refund reason (optional)">
            <Field
              value={refundReason}
              onChange={setRefundReason}
              placeholder="e.g. Wrong item, customer return"
            />
          </Labeled>
        </div>
      ) : null}

      <p className="text-[12px] text-muted text-center border-t border-line pt-2.5 leading-snug">
        {RECEIPT_FOOTER_NOTE}
      </p>
    </Sheet>
  );
}
