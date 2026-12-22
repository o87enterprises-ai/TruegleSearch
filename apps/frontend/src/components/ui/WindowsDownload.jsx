import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import { currentDevice } from '../../utils/device';

// The Windows installer (apps/desktop), a GitHub Release asset. The release is tagged desktop-v*
// and is never marked "latest": the Android download and update check read releases/latest.
export const WINDOWS_URL = 'https://github.com/o87enterprises-ai/TruegleSearch/releases/download/desktop-v0.1.0/Truegle_0.1.0_x64-setup.exe';
const DISMISS_KEY = 'truegle_windows_download_hidden';

const hidden = () => { try { return !!localStorage.getItem(DISMISS_KEY); } catch { return false; } };

/**
 * "Download for Windows". Firefox never offers to install a website, so this is the only download a
 * Windows visitor gets. `floating` is the small landing-page card: not a dialog, so it does not
 * compete with the guide offer. Shown to Windows browsers only, never inside the desktop app itself.
 */
export default function WindowsDownload({ floating = false }) {
  const { pathname } = useLocation();
  const [gone, setGone] = useState(hidden);
  if (currentDevice() !== 'windows' || window.__TAURI_INTERNALS__) return null;

  const link = (
    <a href={WINDOWS_URL} data-windows-download=""
      className="flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-bold text-black hover:bg-emerald-400 transition-colors">
      <Download size={16} /> Download for Windows
    </a>
  );
  const note = 'Unsigned: if Windows warns you, choose More info, then Run anyway.';

  if (!floating) {
    return <div className="space-y-1.5">{link}<p className="text-sm text-gray-500">{note}</p></div>;
  }
  if (pathname !== '/' || gone) return null;
  const hide = () => {
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* private mode: hidden for this visit */ }
    setGone(true);
  };
  return (
    <div className="fixed left-3 bottom-3 z-[60] max-w-[16rem] rounded-2xl border border-white/10 bg-[#0b0e14] p-3 shadow-2xl">
      <div className="flex items-start gap-2 mb-2">
        <p className="flex-1 text-sm font-semibold text-white">Truegle app for Windows</p>
        <button type="button" onClick={hide} aria-label="Hide Windows download"
          className="p-1 rounded-full text-white/40 hover:text-white hover:bg-white/10"><X size={16} /></button>
      </div>
      {link}
      <p className="mt-1.5 text-[11px] leading-snug text-white/40">{note}</p>
    </div>
  );
}
