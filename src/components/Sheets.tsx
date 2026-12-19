import { useState } from 'react';
import {
  CATEGORIES,
  PharmacyStore,
  formatDate,
  type Medicine,
} from '../lib/pharmacyStore';
import {
  DangerButton,
  Field,
  Labeled,
  PrimaryButton,
  SecondaryButton,
  Sheet,
  StatusPill,
} from './ui';

function filterInt(val: string): string {
  return val.replace(/[^0-9]/g, '');
}

function filterFloat(val: string): string {
  const cleaned = val.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export function MedicineDetailSheet({
  med,
  store,
  money,
  onClose,
  onRestock,
  onEdit,
  onDelete,
  onSell,
}: {
  med: Medicine;
  store: PharmacyStore;
  money: (value: number) => string;
  onClose: () => void;
  onRestock: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSell: () => void;
}) {
  const status = store.status(med);
  const canSell = med.quantity > 0 && status !== 'expired';

  const facts: Array<[string, string]> = [
    ['Category', med.category || 'Other'],
    ['Manufacturer', med.manufacturer || 'Not recorded'],
    ['Batch number', med.batch || 'Not recorded'],
    ['Expiry date', formatDate(med.expiry)],
    ['In stock', `${med.quantity.toLocaleString()} units`],
    ['Unit price', money(med.price)],
    ['Stock value', money(med.quantity * med.price)],
  ];

  return (
    <Sheet
      title={med.name}
      subtitle={med.manufacturer || med.category}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Close
          </SecondaryButton>
          <PrimaryButton onClick={onSell} disabled={!canSell} className="flex-1">
            Sell
          </PrimaryButton>
        </>
      }
    >
      <div className="flex items-center">
        <StatusPill status={status} />
      </div>

      <div className="bg-bg rounded-[14px] p-3.5 flex flex-col gap-2.5">
        {facts.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <span className="text-[14px] text-muted">{label}</span>
            <span className="text-[14px] font-bold text-ink text-right">{value}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <SecondaryButton onClick={onRestock}>Restock</SecondaryButton>
        <SecondaryButton onClick={onEdit}>Edit</SecondaryButton>
        <SecondaryButton tone="danger" onClick={onDelete}>
          Delete
        </SecondaryButton>
      </div>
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
  const [name, setName] = useState(med?.name ?? '');
  const [category, setCategory] = useState(med?.category || 'Analgesic');
  const [manufacturer, setManufacturer] = useState(med?.manufacturer ?? '');
  const [batch, setBatch] = useState(med?.batch ?? '');
  const [expiry, setExpiry] = useState(med?.expiry ?? '');
  const [quantity, setQuantity] = useState(med ? String(med.quantity) : '');
  const [price, setPrice] = useState(med ? med.price.toFixed(2) : '');
  const [error, setError] = useState('');

  const handleSave = () => {
    try {
      if (med) {
        store.update(med.id, name, category, manufacturer, batch, expiry, quantity, price);
        onSaved('Medicine updated');
      } else {
        store.add(name, category, manufacturer, batch, expiry, quantity, price);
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
      <Labeled label="Medicine name *">
        <Field value={name} onChange={setName} placeholder="e.g. Paracetamol 500mg" />
      </Labeled>

      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold text-muted">Category</span>
        <div className="grid grid-cols-2 gap-2">
          {CATEGORIES.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`h-[38px] px-2 rounded-[10px] border text-[13px] font-bold transition-colors cursor-pointer truncate ${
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

      <Labeled label="Manufacturer">
        <Field
          value={manufacturer}
          onChange={setManufacturer}
          placeholder="e.g. Ernest Chemists"
        />
      </Labeled>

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

      <div className="grid grid-cols-2 gap-2.5">
        <Labeled label="Quantity in stock">
          <Field
            value={quantity}
            onChange={(v) => setQuantity(filterInt(v))}
            placeholder="0"
            inputMode="numeric"
          />
        </Labeled>
        <Labeled label={`Unit price (${store.setting('currency')})`}>
          <Field
            value={price}
            onChange={(v) => setPrice(filterFloat(v))}
            placeholder="0.00"
            inputMode="decimal"
          />
        </Labeled>
      </div>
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
  const [error, setError] = useState('');

  const handleSave = () => {
    try {
      const value = amount || '0';
      store.restock(med.id, value);
      onSaved(`Added ${Number.parseInt(value, 10).toLocaleString()} units`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Sheet
      title="Restock"
      subtitle={`${med.name}  ·  ${med.quantity.toLocaleString()} units now`}
      error={error}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Cancel
          </SecondaryButton>
          <PrimaryButton onClick={handleSave} className="flex-1">
            Add stock
          </PrimaryButton>
        </>
      }
    >
      <Labeled label="Units received">
        <Field
          value={amount}
          onChange={(v) => setAmount(filterInt(v))}
          placeholder="Units received"
          inputMode="numeric"
        />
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
  const handleDelete = () => {
    store.delete(med.id);
    onDeleted('Medicine deleted');
  };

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
          <DangerButton onClick={handleDelete} className="flex-1">
            Delete
          </DangerButton>
        </>
      }
    >
      <></>
    </Sheet>
  );
}

export function SalePickerSheet({
  meds,
  money,
  onClose,
  onPick,
}: {
  meds: Medicine[];
  money: (value: number) => string;
  onClose: () => void;
  onPick: (medId: number) => void;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = meds
    .filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.category || '').toLowerCase().includes(q)
    )
    .slice(0, 40);

  return (
    <Sheet
      title="Record a sale"
      subtitle="Choose the medicine being sold."
      onClose={onClose}
      actions={
        <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
          Cancel
        </SecondaryButton>
      }
    >
      <Field value={query} onChange={setQuery} placeholder="Search medicines" />
      <div className="flex flex-col gap-2">
        {shown.length === 0 ? (
          <p className="text-[14px] text-muted py-1">No matches</p>
        ) : (
          shown.map((med) => (
            <button
              key={med.id}
              type="button"
              onClick={() => onPick(med.id)}
              className="w-full h-[58px] px-3.5 rounded-[10px] border border-line bg-surface hover:bg-[#F8FAF9] active:bg-[#F1F4F3] flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="min-w-0 flex-1 flex flex-col">
                <span className="text-[15px] font-bold text-ink truncate">{med.name}</span>
                <span className="text-[12.5px] text-muted">
                  {med.quantity.toLocaleString()} in stock
                </span>
              </div>
              <span className="text-[14px] font-bold text-ink shrink-0">
                {money(med.price)}
              </span>
            </button>
          ))
        )}
      </div>
    </Sheet>
  );
}

export function SellSheet({
  med,
  store,
  money,
  onClose,
  onSold,
}: {
  med: Medicine;
  store: PharmacyStore;
  money: (value: number) => string;
  onClose: () => void;
  onSold: (message: string) => void;
}) {
  const [qty, setQty] = useState('1');
  const [error, setError] = useState('');

  const parsedQty = Number.parseInt(qty || '0', 10);
  const safeQty = Number.isNaN(parsedQty) ? 0 : Math.max(parsedQty, 0);
  const total = safeQty * med.price;

  const bump = (delta: number) => {
    const base = Number.isNaN(parsedQty) ? 1 : parsedQty + delta;
    const clamped = Math.min(Math.max(base, 1), med.quantity);
    setQty(String(clamped));
  };

  const handleConfirm = () => {
    try {
      const amount = store.sell(med.id, qty || '0');
      onSold(`Sale recorded: ${money(amount)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Sheet
      title="Sell medicine"
      subtitle={`${med.name}  ·  ${med.quantity.toLocaleString()} in stock`}
      error={error}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton tone="muted" onClick={onClose} className="flex-1">
            Cancel
          </SecondaryButton>
          <PrimaryButton onClick={handleConfirm} className="flex-1">
            Confirm sale
          </PrimaryButton>
        </>
      }
    >
      <Labeled label="Quantity">
        <Field
          value={qty}
          onChange={(v) => setQty(filterInt(v))}
          inputMode="numeric"
        />
      </Labeled>

      <div className="grid grid-cols-3 gap-2.5">
        <SecondaryButton className="h-11" onClick={() => bump(-1)}>
          -1
        </SecondaryButton>
        <SecondaryButton className="h-11" onClick={() => bump(1)}>
          +1
        </SecondaryButton>
        <SecondaryButton className="h-11" onClick={() => bump(10)}>
          +10
        </SecondaryButton>
      </div>

      <div className="bg-primary-soft rounded-[14px] p-3.5 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[15px] font-bold text-primary-dark">Total</span>
          <span className="text-[22px] font-bold text-primary-dark">{money(total)}</span>
        </div>
        <span className="text-[13px] text-muted">Unit price {money(med.price)}</span>
      </div>
    </Sheet>
  );
}
