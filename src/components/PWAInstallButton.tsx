import { useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#1a1e46] px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 text-[#2ee6a8] ring-1 ring-[#2ee6a8]/50 transition-colors hover:bg-[#2ee6a8]/15"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#1a1e46] px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 text-[#2ee6a8] ring-1 ring-[#2ee6a8]/50 transition-colors hover:bg-[#2ee6a8]/15"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Install App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-3xl bg-[#141636] p-6 ring-1 ring-[#2ee6a8]/50">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold tracking-[0.1em] text-[#2ee6a8]">
                  INSTALL NIOR APP
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#9aa3c7] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-[#eef0ff]">
                <li className="flex items-start gap-2.5">
                  <span className="font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2a1e5c] text-xs font-bold text-[#ffd94d] ring-1 ring-[#f5b921]/40">
                    1
                  </span>
                  <span>
                    Tap the{' '}
                    <Share2 className="inline h-4 w-4 text-[#5ee7ff]" aria-hidden="true" />{' '}
                    <strong>Share</strong> button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2a1e5c] text-xs font-bold text-[#ffd94d] ring-1 ring-[#f5b921]/40">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2a1e5c] text-xs font-bold text-[#ffd94d] ring-1 ring-[#f5b921]/40">
                    3
                  </span>
                  <span>
                    Tap <strong>Add</strong> to launch NIOR like a native app.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="font-display mt-5 min-h-10 w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] text-xs font-black tracking-[0.12em] text-[#10131f]"
              >
                GOT IT
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
