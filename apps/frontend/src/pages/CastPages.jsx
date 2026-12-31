import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCast } from '../context/CastContext';
import { normalizeCode } from '../utils/tvType';
import { isTvMode } from '../utils/castLink';
import { currentDevice } from '../utils/device';

// A full load, not a navigation: TV mode is switched on before the app starts (tvMode.js).
const becomeTv = () => window.location.replace('/?tv=1&cast=1');

/** truegle.info/tv: typed into a TV's own browser, so nothing has to be installed on it. */
export function TvPage() {
  const { setSheetOpen } = useCast();
  const navigate = useNavigate();
  // A phone or tablet opened the TV's address: ask, or it would be stuck in TV mode.
  const [ask] = useState(() => !isTvMode() && ['android', 'ios'].includes(currentDevice()));
  useEffect(() => { document.title = 'Truegle on your TV'; if (!ask) becomeTv(); }, [ask]);
  if (!ask) return null;
  const button = 'w-full rounded-xl px-4 py-3 text-sm font-semibold';
  return (
    <div className="flex min-h-screen items-center justify-center bg-black px-4">
      <div className="flex w-full max-w-md flex-col gap-3 text-white">
        <h1 className="text-lg font-semibold">This page is for the TV</h1>
        <p className="text-sm text-white/70">Open truegle.info/tv in your TV&apos;s web browser. Your phone then connects with the code it shows.</p>
        <button type="button" className={`${button} bg-cyan-400 text-black`} onClick={() => { navigate('/', { replace: true }); setSheetOpen(true); }}>This is my phone</button>
        <button type="button" className={`${button} border border-white/20 text-white/80`} onClick={becomeTv}>This screen is the TV</button>
      </div>
    </div>
  );
}

/** truegle.info/cast#CODE: where the TV's QR code sends a phone. The part after # never reaches a server. */
export function CastPage() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { start, setSheetOpen } = useCast();
  useEffect(() => {
    const code = normalizeCode(hash.slice(1));
    navigate('/', { replace: true });
    setSheetOpen(true); // says "connected", or offers to try again
    if (code) start(code);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
