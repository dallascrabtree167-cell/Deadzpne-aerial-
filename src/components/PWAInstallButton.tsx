import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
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
        className="inline-flex items-center justify-center gap-2 rounded border border-[#D4A154]/80 bg-[#261D13]/95 px-4 py-2 font-display text-sm font-bold tracking-wider text-[#F5DC9F] uppercase shadow-md transition-colors hover:border-[#F2C97D] hover:bg-[#332719]"
      >
        <Download className="h-4 w-4 text-[#D4A154]" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 rounded border border-[#594836] bg-[#1C1611]/92 px-4 py-2 font-display text-sm font-semibold tracking-wider text-[#E6DCC8] uppercase transition-colors hover:border-[#D4A154] hover:bg-[#292119]"
        >
          <Download className="h-4 w-4 text-[#D4A154]" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D0A07]/85 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-lg border-2 border-[#594836] bg-[#1B1611] p-5 text-[#E6DCC8] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#3D3125] pb-2.5">
                <h3 className="font-display text-lg font-bold tracking-wider text-[#F2E8D5] uppercase">
                  Install Dead Zone Survival
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded p-1 text-[#A8977E] hover:text-[#F2E8D5]"
                  aria-label="Close Install Guide"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#C4B49B]">
                1. Tap the <strong className="text-[#F2E8D5]">Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong className="text-[#F2E8D5]">Add to Home Screen</strong>.
                <br />
                3. Launch from your home screen for fullscreen play.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded border border-[#D4A154] bg-[#A84928] py-2 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase hover:bg-[#BC532E]"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="pointer-events-none fixed z-50 flex items-center gap-2 rounded border border-[#D4A154] bg-[#2B1F11]/95 px-3 py-1.5 font-display text-xs font-bold tracking-wider text-[#F7DC9E] uppercase shadow-lg"
      style={{
        bottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
        left: 'max(0.75rem, env(safe-area-inset-left, 0px))',
      }}
    >
      <WifiOff className="h-3.5 w-3.5 text-[#D4A154]" />
      Offline — Reconnecting When Online
    </div>
  );
};
