import React, { useEffect } from 'react';
import { type MedicineStatus, type StockLogType } from '../lib/pharmacyStore';

export const STATUS_STYLE: Record<
  MedicineStatus,
  { label: string; textClass: string; bgClass: string }
> = {
  expired: { label: 'Expired', textClass: 'text-danger', bgClass: 'bg-danger-soft' },
  out: { label: 'Out of stock', textClass: 'text-danger', bgClass: 'bg-danger-soft' },
  expiring: { label: 'Expiring soon', textClass: 'text-warn', bgClass: 'bg-warn-soft' },
  low: { label: 'Low stock', textClass: 'text-warn', bgClass: 'bg-warn-soft' },
  ok: { label: 'In stock', textClass: 'text-ok', bgClass: 'bg-ok-soft' },
};

export const LOG_TYPE_STYLE: Record<
  StockLogType,
  { label: string; textClass: string; bgClass: string }
> = {
  initial: { label: 'Opening', textClass: 'text-primary', bgClass: 'bg-primary-soft' },
  restock: { label: 'Restock', textClass: 'text-ok', bgClass: 'bg-ok-soft' },
  adjustment: { label: 'Adjusted', textClass: 'text-warn', bgClass: 'bg-warn-soft' },
  sale: { label: 'Sale', textClass: 'text-muted', bgClass: 'bg-[#EEF1F0]' },
  refund: { label: 'Refund', textClass: 'text-danger', bgClass: 'bg-danger-soft' },
};

export function StatusPill({ status }: { status: MedicineStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full px-2.5 h-6 text-[11.5px] font-bold whitespace-nowrap ${s.textClass} ${s.bgClass}`}
    >
      {s.label}
    </span>
  );
}

export function LogTypePill({ type }: { type: StockLogType }) {
  const s = LOG_TYPE_STYLE[type];
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full px-2 h-5 text-[11px] font-bold whitespace-nowrap ${s.textClass} ${s.bgClass}`}
    >
      {s.label}
    </span>
  );
}

export function Card({
  children,
  className = '',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full text-left bg-surface border border-line rounded-[14px] transition-colors hover:bg-[#F8FAF9] active:bg-[#F1F4F3] cursor-pointer ${className}`}
      >
        {children}
      </button>
    );
  }
  return (
    <div className={`bg-surface border border-line rounded-[14px] ${className}`}>
      {children}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  disabled,
  className = '',
  type = 'button',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`h-11 px-4 rounded-[10px] border border-primary bg-primary text-white text-[14.5px] font-bold transition-colors hover:bg-primary-dark active:bg-primary-dark disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  disabled,
  tone = 'primary',
  className = '',
  type = 'button',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'muted' | 'danger';
  className?: string;
  type?: 'button' | 'submit';
}) {
  const colorClass =
    tone === 'danger'
      ? 'text-danger'
      : tone === 'muted'
      ? 'text-muted'
      : 'text-primary';
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`h-11 px-3.5 rounded-[10px] border border-line bg-surface text-[14.5px] font-bold transition-colors hover:bg-[#F6F8F7] active:bg-[#EEF2F1] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5 ${colorClass} ${className}`}
    >
      {children}
    </button>
  );
}

export function DangerButton({
  children,
  onClick,
  disabled,
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`h-11 px-4 rounded-[10px] border border-danger bg-danger text-white text-[14.5px] font-bold transition-colors hover:bg-[#8F1C13] active:bg-[#8F1C13] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5 ${className}`}
    >
      {children}
    </button>
  );
}

export function Field({
  value,
  onChange,
  placeholder,
  inputMode,
  type = 'text',
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  type?: string;
  className?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      inputMode={inputMode}
      className={`w-full h-11 px-3 rounded-[9px] border border-[#D1D9D6] bg-white text-[14.5px] text-ink placeholder:text-faint outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary ${className}`}
    />
  );
}

export function Labeled({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 w-full">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] font-bold text-muted">{label}</span>
        {hint ? <span className="text-[11.5px] text-faint">{hint}</span> : null}
      </div>
      {children}
    </label>
  );
}

export function Divider() {
  return <div className="h-px w-full bg-[#E3E6E3]" />;
}

export function Sheet({
  title,
  subtitle,
  error,
  onClose,
  actions,
  wide = false,
  children,
}: {
  title: string;
  subtitle?: string;
  error?: string;
  onClose: () => void;
  actions: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1412]/55 p-3 print:hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${
          wide ? 'max-w-[600px]' : 'max-w-[460px]'
        } max-h-[88vh] flex flex-col bg-surface border border-line rounded-[18px] p-5 gap-3.5 shadow-xl`}
      >
        <div className="flex flex-col gap-0.5 shrink-0">
          <h2 className="text-[19px] font-bold text-ink leading-tight">{title}</h2>
          {subtitle ? (
            <p className="text-[13.5px] text-muted leading-snug">{subtitle}</p>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-0.5">
          {children}
        </div>

        {error ? (
          <p className="text-[13.5px] text-danger leading-snug shrink-0">{error}</p>
        ) : null}

        <div className="flex items-center gap-2.5 shrink-0">{actions}</div>
      </div>
    </div>
  );
}
