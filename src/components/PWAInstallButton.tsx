import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors font-body text-[12px] font-semibold whitespace-nowrap shrink-0"
      >
        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
          install_mobile
        </span>
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant hover:bg-light-surface-container-high transition-colors font-body text-[12px] font-semibold whitespace-nowrap shrink-0"
      >
        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
          install_mobile
        </span>
        <span className="hidden sm:inline">Install App</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="install-guide-title" className="font-headline text-[18px] font-semibold text-light-on-surface">
                Install 8051 LabSim
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="p-1 text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {isIOS ? (
              <div className="font-body text-[13px] text-light-on-surface-variant flex flex-col gap-2">
                <p>To install 8051 LabSim on iPhone or iPad:</p>
                <p>1. Tap the <strong>Share</strong> button in Safari.</p>
                <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
              </div>
            ) : (
              <div className="font-body text-[13px] text-light-on-surface-variant flex flex-col gap-2">
                <p>
                  This app is configured as an offline-ready Progressive Web App (PWA) for Android and desktop:
                </p>
                <p>
                  <strong>Android Chrome:</strong> Open the browser menu (<strong>⋮</strong>) and tap{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong> to install it on your device.
                </p>
                <p>
                  <strong>Need a standalone .apk file?</strong> Copy this app&apos;s published URL into{' '}
                  <strong>PWABuilder</strong> or run <code>npx @bubblewrap/cli init</code> on a machine with the Android SDK to package an APK.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-1 w-full min-h-[40px] rounded bg-light-primary text-light-on-primary font-body text-[13px] font-semibold hover:bg-light-primary-container transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
