import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Cast, X } from 'lucide-react';
import { useCast } from '../../context/CastContext';
import { normalizeCode } from '../../utils/tvType';
import { isTvMode } from '../../utils/castLink';
import { currentDevice } from '../../utils/device';

// Showing the whole screen is the phone's own feature: no website may start it, so
// these are the steps. The Android app can open the right settings page itself.
const MIRROR = {
  android: ['Swipe down twice from the top of your phone.', 'Tap Cast, Screen Cast or Smart View (Samsung).', 'Pick your TV, then come back to Truegle.'],
  ios: ['Swipe down from the top-right corner.', 'Tap Screen Mirroring (the two rectangles).', 'Pick your TV or Apple TV, then come back to Truegle.'],
  other: ['In Chrome or Edge, open the ⋮ or … menu.', 'Choose Cast (in Edge: More tools, then Cast media to device).', 'Pick your TV.'],
};

export default function CastSheet() {
  const { status, remembered, sheetOpen, setSheetOpen, start, stop, forget } = useCast();
  const [entry, setEntry] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (sheetOpen) { setFailed(false); setEntry(''); } }, [sheetOpen]);
  useEffect(() => {
    if (!sheetOpen || isTvMode()) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setSheetOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheetOpen, setSheetOpen]);
  if (!sheetOpen || isTvMode()) return null; // the TV shows its code instead (CastReceiver)

  const connect = async (code) => {
    setFailed(false);
    if (await start(code)) setSheetOpen(false); else setFailed(true);
  };
  const casting = status === 'on' || status === 'lost';
  const busy = status === 'connecting';
  const device = currentDevice();
  const openSettings = window.Capacitor?.Plugins?.TruegleCast?.openSettings;
  const main = 'w-full rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-black disabled:opacity-40';
  const quiet = 'w-full rounded-xl border border-white/20 px-4 py-3 text-sm text-white/80';

  return createPortal(
    <div className="fixed inset-0 z-[100001] flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onClick={() => setSheetOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Cast to a TV" data-cast-sheet="" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-3xl border border-white/15 bg-[#0b0e14] p-5 text-white sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold"><Cast size={18} className="text-cyan-300" /> Cast to a TV</h2>
          <button type="button" aria-label="Close" onClick={() => setSheetOpen(false)} className="p-2 text-white/60 hover:text-white"><X size={18} /></button>
        </div>

        {casting ? (
          <>
            <p role="status" className="text-sm text-white/75">
              {status === 'lost' ? 'Your TV is not answering. Check that Truegle is still open on it.'
                : 'Connected. Your TV follows the page you are on, and clips you play open there.'}
            </p>
            <button type="button" data-cast-stop="" className={quiet} onClick={() => { stop(); setSheetOpen(false); }}>Stop casting</button>
          </>
        ) : (
          <>
            {remembered && (
              <button type="button" data-cast-again="" className={main} disabled={busy} onClick={() => connect(remembered)}>
                {busy ? 'Connecting…' : 'Connect to my TV'}
              </button>
            )}
            <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); connect(entry); }}>
              <p className="text-sm text-white/75">
                {remembered ? 'A different TV? Open' : 'No app needed. Open'} <strong className="text-cyan-300">truegle.info/tv</strong> in
                your TV&apos;s web browser (or Truegle, if the TV has it). Then scan the code it shows, or type it here:
              </p>
              <input aria-label="Code on your TV" value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="ABCD 2345" autoComplete="off" autoCapitalize="characters"
                className="w-full rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-base uppercase tracking-widest text-white outline-none focus:border-cyan-400" />
              <button type="submit" className={remembered ? quiet : main} disabled={busy || !normalizeCode(entry)}>{busy ? 'Connecting…' : 'Connect'}</button>
            </form>
            {failed && <p role="alert" className="text-sm text-amber-300">No TV answered. Check that Truegle is open on the TV{remembered ? '' : ' and the code matches'}, then try again.</p>}
            {remembered && <button type="button" className="self-start text-xs text-white/50 underline" onClick={forget}>Forget my TV</button>}
          </>
        )}

        <details className="rounded-xl border border-white/10 p-3" open={!!openSettings}>
          <summary className="cursor-pointer text-sm font-semibold">TV has no web browser, or you want an exact copy of your screen</summary>
          <p className="mt-2 text-xs text-white/60">Your {device === 'android' || device === 'ios' ? 'phone' : 'computer'} can show its whole screen on most TVs, with nothing to install:</p>
          {openSettings ? (
            <button type="button" className={`${quiet} mt-3`} onClick={() => openSettings()}>Open screen casting</button>
          ) : (
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-white/80">
              {(MIRROR[device] || MIRROR.other).map((s) => <li key={s}>{s}</li>)}
            </ol>
          )}
          <p className="mt-2 text-xs text-white/50">Both need to be on the same Wi-Fi. Some TVs need screen mirroring switched on in their own settings first.</p>
        </details>
      </div>
    </div>,
    document.body,
  );
}
