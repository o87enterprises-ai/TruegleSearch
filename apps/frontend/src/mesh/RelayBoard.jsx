import { useState } from 'react';
import { Radio } from 'lucide-react';
import useRelayBoard, { relay } from './useRelay';
import { MAX_TEXT_BYTES, fitText, MAX_HOPS } from './relay';
import { ago } from './describe';

const btn = 'rounded-full border border-white/20 px-3 py-1 text-xs hover:bg-white/10';
const enc = new TextEncoder();

// Public emergency board: short posts that hop from phone to phone, with no network.
export default function RelayBoard({ on }) {
  const list = useRelayBoard();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const used = enc.encode(text).length;

  const post = async () => {
    const x = fitText(text);
    if (!x) return;
    await relay.post(x);
    setText(''); setSent(true);
    setTimeout(() => setSent(false), 6000);
  };

  return (
    <section data-relay-board aria-label="Emergency board" className="rounded-xl border border-white/10 bg-white/[0.04] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold"><Radio size={14} className="text-orange-300" /> Emergency board</h2>
        {list.length > 0 && <button type="button" className={`${btn} text-white/50`} onClick={relay.clear}>Clear</button>}
      </div>
      <p className="text-xs text-white/60">
        Short public posts that hop from phone to phone, up to {MAX_HOPS} hops, with no network. Every phone that carries one can read it, and
        anyone can post, so never put secrets here and treat posts as unverified.
      </p>
      {!on && <p className="text-xs text-amber-300">Turn Nearby on to hand posts to phones around you.</p>}
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(fitText(e.target.value))}
          onKeyDown={(e) => { if (e.key === 'Enter') post(); }}
          placeholder="e.g. 3 hurt, Elm St shelter, need water"
          aria-label="Broadcast text"
          className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-sm"
        />
        <button type="button" className={btn} disabled={!text.trim()} onClick={post}>Post</button>
      </div>
      <div className="text-[11px] text-white/40">{used}/{MAX_TEXT_BYTES} characters{sent && <span className="ml-2 text-emerald-300">Posted. Your phone will hand it to phones it meets.</span>}</div>
      {list.length === 0 && <p className="text-xs text-white/40">Nothing yet.</p>}
      <ul className="space-y-1.5">
        {list.map((m) => (
          <li key={m.id} className="rounded-lg border border-white/10 px-3 py-2 text-sm">
            <div>{m.text}</div>
            <div className="mt-0.5 text-[11px] text-white/40">
              {m.mine ? 'You' : `Phone ${m.from.slice(0, 6)}`} · {ago(m.at)} · {m.hops === 0 ? 'posted here' : `${m.hops} hop${m.hops === 1 ? '' : 's'} away`}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
