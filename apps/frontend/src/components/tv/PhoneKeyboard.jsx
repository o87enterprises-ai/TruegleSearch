import { useEffect, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { BACKEND, newCode, deriveRoom, open, isTextField, fillField, submitField } from '../../utils/tvType';

const IDLE_MS = 10 * 60 * 1000;
const SITE = 'https://truegle.info/k';

// The TV half of "Type from phone". Mounted only in TV mode. It remembers the
// last text box the viewer focused and types into it what a phone sends.
export default function PhoneKeyboard() {
  const [hasField, setHasField] = useState(false);
  const [session, setSession] = useState(null); // { code } while linked or waiting
  const [state, setState] = useState('waiting'); // connecting | waiting | connected
  const field = useRef(null);

  useEffect(() => {
    const onFocus = (e) => {
      if (isTextField(e.target)) { field.current = e.target; setHasField(true); }
    };
    if (isTextField(document.activeElement)) onFocus({ target: document.activeElement });
    document.addEventListener('focusin', onFocus);
    // A page change can remove the box; drop the button when it does.
    const check = setInterval(() => setHasField(!!field.current?.isConnected), 1000);
    return () => { document.removeEventListener('focusin', onFocus); clearInterval(check); };
  }, []);

  const code = session?.code;
  useEffect(() => {
    if (!code) return undefined;
    let source;
    let idle;
    let done = false;
    const last = new Map(); // sender -> its newest message number
    const stop = () => setSession(null);
    const touch = () => { clearTimeout(idle); idle = setTimeout(stop, IDLE_MS); };
    setState('connecting');
    touch();
    deriveRoom(code).then(({ room, key }) => {
      if (done) return;
      source = new EventSource(`${BACKEND}/api/type/${room}`);
      source.onopen = () => setState((s) => (s === 'connected' ? s : 'waiting'));
      source.onmessage = async (e) => {
        const msg = await open(key, e.data);
        if (done || !msg || !(msg.n > (last.get(msg.s) || 0))) return;
        last.set(msg.s, msg.n);
        touch();
        setState('connected');
        if (typeof msg.text !== 'string') return;
        const el = field.current?.isConnected ? field.current : document.activeElement;
        if (!isTextField(el)) return;
        fillField(el, msg.text);
        // Let React commit the new value before the form reads it.
        if (msg.submit) setTimeout(() => submitField(el), 50);
      };
    });
    return () => { done = true; clearTimeout(idle); source?.close(); };
  }, [code]);

  if (!session) {
    return hasField ? (
      <button type="button" onClick={() => setSession({ code: newCode() })} className="fixed right-4 top-4 z-[10000] rounded-xl border border-cyan-400/50 bg-black/90 px-4 py-2 text-sm text-cyan-100">
        ⌨ Type from phone
      </button>
    ) : null;
  }

  const stopButton = (
    <button type="button" onClick={() => setSession(null)} className="rounded-lg border border-white/20 px-3 py-1 text-xs text-white/70">
      Stop
    </button>
  );

  if (state === 'connected') {
    return (
      <div className="fixed right-4 top-4 z-[10000] flex items-center gap-3 rounded-xl border border-cyan-400/50 bg-black/90 px-4 py-2 text-sm text-cyan-100">
        ⌨ Phone connected {stopButton}
      </div>
    );
  }

  const qr = qrcode(0, 'M');
  qr.addData(`${SITE}#${code}`);
  qr.make();

  return (
    <div role="dialog" aria-label="Type from phone" className="fixed right-4 top-4 z-[10000] flex items-center gap-4 rounded-2xl border border-white/20 bg-black/95 p-4">
      <img src={qr.createDataURL(4, 8)} alt="QR code to type from your phone" width="140" height="140" className="rounded bg-white" />
      <div className="flex flex-col items-start gap-1 text-white">
        <p className="text-sm">{state === 'connecting' ? 'Connecting…' : 'Scan with your phone, or go to'}</p>
        <p className="text-sm text-cyan-300">truegle.info/k</p>
        <p className="font-mono text-2xl tracking-widest">{code.slice(0, 4)} {code.slice(4)}</p>
        {stopButton}
      </div>
    </div>
  );
}
