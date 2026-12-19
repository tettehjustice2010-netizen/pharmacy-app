import { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { SecondaryButton, Sheet } from './ui';

export function PWAInstallButton({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`h-9 px-3 rounded-[9px] bg-primary text-white text-[12.5px] font-bold hover:bg-primary-dark transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Install' : 'Install app'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`h-9 px-3 rounded-[9px] border border-line bg-surface text-primary text-[12.5px] font-bold hover:bg-bg transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${className}`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>{compact ? 'Install' : 'Install on iOS'}</span>
        </button>

        {showIOSGuide ? (
          <Sheet
            title="Install on iPhone / iPad"
            subtitle="Add Pharmacy Manager to your home screen for quick offline access."
            onClose={() => setShowIOSGuide(false)}
            actions={
              <SecondaryButton
                tone="muted"
                onClick={() => setShowIOSGuide(false)}
                className="flex-1"
              >
                Close
              </SecondaryButton>
            }
          >
            <div className="text-[14px] text-ink leading-relaxed flex flex-col gap-2">
              <p>
                1. Tap the <strong>Share</strong> button in your Safari toolbar.
              </p>
              <p>
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <p>
                3. Tap <strong>Add</strong> to launch it like a standalone app.
              </p>
            </div>
          </Sheet>
        ) : null}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-[74px] lg:bottom-4 left-4 z-40 rounded-full bg-warn text-white px-3 h-8 text-[12px] font-bold shadow-md inline-flex items-center gap-1.5 print:hidden">
      <WifiOff className="w-3.5 h-3.5" />
      Offline mode
    </div>
  );
}
