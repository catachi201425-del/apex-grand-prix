import { Download, Share, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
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
        aria-label="Install app"
        className="hud-panel rounded-lg px-3 py-2 text-xs font-semibold text-white bg-[#e63946]/90 hover:bg-[#ff4b58] border border-red-400/40 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-md shadow-red-950/40"
      >
        <Download className="w-4 h-4" />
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
          aria-label="Install on iOS"
          className="hud-panel rounded-lg px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/90 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4 text-[#e63946]" />
          <span className="hidden sm:inline">Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 pointer-events-auto">
            <div className="hud-panel w-full max-w-sm rounded-xl p-5 border border-white/15 shadow-2xl text-slate-100">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-base tracking-wide text-white">
                    Install Apex Grand Prix
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Add to your iPhone or iPad Home Screen for fullscreen play.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-xs text-slate-200">
                <li className="flex items-center gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#e63946]/25 text-[11px] font-bold text-red-300">
                    1
                  </span>
                  <span className="flex items-center gap-1.5">
                    Tap <Share className="w-3.5 h-3.5 text-sky-400 inline" /> <strong>Share</strong> in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#e63946]/25 text-[11px] font-bold text-red-300">
                    2
                  </span>
                  <span>
                    Scroll down and choose <strong>Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-white/10 hover:bg-white/15 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
