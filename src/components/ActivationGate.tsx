import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, KeyRound, MessageCircle } from 'lucide-react';
import { activate, checkActivation, type ActivationStatus } from '../lib/activation';
import { openExternal, whatsAppLink } from '../lib/sharing';
import { LEGAL_META } from './LegalViews';
import { Card, PrimaryButton, SecondaryButton } from './ui';

/**
 * Shows the activation screen on new devices until a valid activation key is entered.
 * Renders the app straight away when the lock is off or the device is already activated.
 */
export function ActivationGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ActivationStatus | null>(null);

  useEffect(() => {
    let alive = true;
    checkActivation()
      .then((s) => alive && setStatus(s))
      // If secure crypto is unavailable the key cannot be checked; keep the device locked.
      .catch(() => alive && setStatus({ state: 'locked', code: '' }));
    return () => {
      alive = false;
    };
  }, []);

  if (status === null) {
    return <div className="h-full w-full bg-bg" aria-busy="true" />;
  }
  if (status.state !== 'locked') return <>{children}</>;
  return (
    <ActivationScreen
      deviceCode={status.code}
      onActivated={() => setStatus({ state: 'activated', code: status.code, via: 'key' })}
    />
  );
}

function ActivationScreen({
  deviceCode,
  onActivated,
}: {
  deviceCode: string;
  onActivated: () => void;
}) {
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const requestText =
    `Hello ${LEGAL_META.brand}, please send me an activation key for ${LEGAL_META.appName}.\n` +
    `Device code: ${deviceCode}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(deviceCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Copy is not available here. Please write the code down.');
    }
  };

  const handleActivate = async () => {
    if (!key.trim()) {
      setError('Paste the activation key you received');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (await activate(key)) {
        onActivated();
      } else {
        setError('This key does not match this device. Check it was made for the code shown above.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full w-full bg-bg flex items-center justify-center p-4">
      <div className="w-full max-w-[440px] flex flex-col gap-3">
        <div className="rounded-[14px] bg-primary text-white p-5">
          <div className="flex items-center gap-2 text-[13px] font-bold text-white/85">
            <KeyRound className="w-4 h-4" />
            Activation required
          </div>
          <h1 className="text-[22px] font-bold leading-tight mt-1">{LEGAL_META.appName}</h1>
          <p className="text-[13.5px] text-white/85 mt-1 leading-snug">
            This copy needs to be activated once on this device. Send the device code below to{' '}
            {LEGAL_META.brand} to get your activation key.
          </p>
        </div>

        <Card className="p-4 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-[12.5px] font-bold text-muted">Your device code</span>
            <div
              className="h-12 rounded-[10px] bg-bg border border-line flex items-center justify-center font-mono text-[20px] font-bold tracking-[0.08em] text-ink select-all"
              data-testid="device-code"
            >
              {deviceCode || 'Unavailable'}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <PrimaryButton
              onClick={() => openExternal(whatsAppLink(requestText, LEGAL_META.supportPhone))}
              className="bg-[#1F8F4E]! border-[#1F8F4E]! hover:bg-[#1A7A43]!"
              disabled={!deviceCode}
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </PrimaryButton>
            <SecondaryButton onClick={handleCopy} disabled={!deviceCode}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy code'}
            </SecondaryButton>
          </div>
        </Card>

        <Card className="p-4 flex flex-col gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-[12.5px] font-bold text-muted">Activation key</span>
            <textarea
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Paste the key you received"
              rows={4}
              spellCheck={false}
              autoCapitalize="characters"
              className="w-full rounded-[10px] border border-line bg-surface px-3 py-2.5 font-mono text-[13px] text-ink outline-none focus:border-primary resize-none"
            />
          </label>
          {error ? <p className="text-[13px] font-bold text-danger">{error}</p> : null}
          <PrimaryButton onClick={handleActivate} disabled={busy || !deviceCode}>
            {busy ? 'Checking…' : 'Activate'}
          </PrimaryButton>
        </Card>

        <p className="text-[12px] text-muted text-center leading-snug px-2">
          Activation works offline and sends nothing from this device. Need help? Call or WhatsApp{' '}
          {LEGAL_META.supportPhoneIntl} or email {LEGAL_META.supportEmail}.
        </p>
      </div>
    </div>
  );
}
