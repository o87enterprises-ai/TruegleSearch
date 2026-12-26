import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BACKEND, normalizeCode, deriveRoom, seal } from '../utils/tvType';

// /k — the keyboard half of "Type from phone". The TV's QR code lands here with
// the code in the #fragment, which never reaches a server.
export default function TypePage() {
  const { hash } = useLocation();
  const [code, setCode] = useState(() => normalizeCode(hash.slice(1)));
  const [entry, setEntry] = useState('');
  const [text, setText] = useState('');
  const [status, setStatus] = useState('Connecting…');
  const room = useRef(null);
  const last = useRef(0);
  // Tells this phone apart from another on the same code: each has its own clock.
  const sender = useRef(Math.random().toString(36).slice(2, 10));
  const timer = useRef(null);

  const send = useCallback(async (message) => {
    const r = room.current;
    if (!r) return;
    last.current = Math.max(Date.now(), last.current + 1);
    const n = last.current;
    try {
      const res = await fetch(`${BACKEND}/api/type/${r.room}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blob: await seal(r.key, { s: sender.current, n, ...message }) }),
      });
      if (res.ok) setStatus('Connected to your TV');
      else if (res.status === 404) setStatus('No TV found. Check the code on the TV.');
      else setStatus('The server is busy. Try again in a moment.');
    } catch {
      setStatus('Could not reach Truegle. Check your connection.');
    }
  }, []);

  useEffect(() => {
    document.title = 'Type on your TV · Truegle';
    if (!code) return undefined;
    let live = true;
    setStatus('Connecting…');
    deriveRoom(code).then((r) => {
      if (!live) return;
      room.current = r;
      send({});
    });
    return () => { live = false; room.current = null; clearTimeout(timer.current); };
  }, [code, send]);

  const onChange = (e) => {
    const value = e.target.value;
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send({ text: value }), 250);
  };

  const box = 'w-full rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-base text-white outline-none focus:border-cyan-400';
  const button = 'w-full rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-4 py-3 text-cyan-100';

  return (
    <div className="min-h-screen bg-black px-4 pt-10">
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <h1 className="text-lg font-semibold text-white">Type on your TV</h1>
        {code ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => { e.preventDefault(); clearTimeout(timer.current); send({ text, submit: true }); }}
          >
            <p role="status" className="text-sm text-white/60">{status}</p>
            <input autoFocus aria-label="Text for the TV" value={text} onChange={onChange} className={box} enterKeyHint="search" autoComplete="off" />
            <button type="submit" className={button}>Search on TV</button>
          </form>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); setCode(normalizeCode(entry)); }}>
            <p className="text-sm text-white/60">Enter the 8-character code shown on your TV.</p>
            <input aria-label="TV code" value={entry} onChange={(e) => setEntry(e.target.value)} className={`${box} uppercase tracking-widest`} autoComplete="off" />
            <button type="submit" disabled={!normalizeCode(entry)} className={`${button} disabled:opacity-40`}>Connect</button>
          </form>
        )}
        <p className="text-xs text-white/40">What you type is encrypted on this device. Truegle passes it to your TV without being able to read or keep it.</p>
      </div>
    </div>
  );
}
