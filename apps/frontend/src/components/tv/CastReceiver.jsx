import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import { usePlayer } from '../../context/PlayerContext';
import { useCast } from '../../context/CastContext';
import { newCode, normalizeCode } from '../../utils/tvType';
import {
  PLAYER_EVENT, TV_KEY, castPage, deriveBoth, goWhere, listen, playhead, recall, remember, sender, slim,
} from '../../utils/castLink';
import { wantSound } from '../feed/InlineVideo';

const SITE = 'https://truegle.info/cast';
const REPORT_MS = 4000;
const tellPlayer = (detail) => window.dispatchEvent(new CustomEvent(PLAYER_EVENT, { detail }));

// THE TV'S HALF OF CASTING (the phone's is context/CastContext.jsx). Mounted only
// in TV mode. The code is made once and kept, so a phone that has been linked
// reaches this TV whenever Truegle is open on it, with nothing to press here.
export default function CastReceiver() {
  const player = usePlayer();
  const { sheetOpen, setSheetOpen } = useCast();
  const [code, setCode] = useState(() => normalizeCode(recall(TV_KEY)));
  const [ready, setReady] = useState(false);
  const [linked, setLinked] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const reply = useRef(null);
  const ack = useRef(0);
  const phoneThere = useRef(false);
  const casting = useRef(false); // a clip from the phone is on
  const wanted = useRef(null);   // the page the phone is on
  const cancelGo = useRef(null);
  const live = useRef({});
  live.current = { player, location, navigate };

  // truegle.info/tv lands here (see pages/CastPages.jsx): show the code straight away.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('cast')) setSheetOpen(true);
  }, [setSheetOpen]);

  useEffect(() => {
    if (!sheetOpen || code) return;
    const c = newCode();
    remember(TV_KEY, c);
    setCode(c);
  }, [sheetOpen, code]);

  const report = useCallback(async () => {
    if (!reply.current || !phoneThere.current) return;
    const { current, paused } = live.current.player;
    const { at, dur } = playhead.read();
    const r = await reply.current({
      ack: ack.current,
      tv: casting.current && current ? { src: current.src, title: (current.title || '').slice(0, 120), paused, at, dur } : { src: '' },
    });
    if (!r.ok) phoneThere.current = false; // until it speaks again
  }, []);

  const follow = useCallback(() => {
    const w = wanted.current;
    if (!w || casting.current) return;
    const { location: l, navigate: go } = live.current;
    cancelGo.current?.();
    if (castPage(l.pathname + l.search) !== w.page) { go(w.page); return; } // the effect below finishes the job
    cancelGo.current = goWhere(w);
  }, []);
  useEffect(() => {
    const t = setTimeout(follow, 400); // let the page draw first
    return () => clearTimeout(t);
  }, [location.pathname, location.search, follow]);

  const onMessage = useCallback((m) => {
    const { player: p } = live.current;
    ack.current = m.n;
    phoneThere.current = true;
    setLinked(true);
    if (m.hello) { wantSound(); setSheetOpen(false); report(); }
    const clip = m.play && slim(m.play);
    const next = Array.isArray(m.q) ? m.q.map(slim).filter(Boolean) : [];
    if (clip) {
      casting.current = true;
      cancelGo.current?.();
      setSheetOpen(false);
      // The same run a feed card opens: full screen, then back to the page under it.
      p.startFeed([clip, ...next], 'feed', { at: Number(m.at) || 0 });
      p.requestFullscreen();
    } else if (next.length) p.appendFeed(next);
    if (typeof m.paused === 'boolean') p.setPaused(m.paused);
    if (typeof m.volume === 'number') p.setVolume(m.volume);
    if (typeof m.seek === 'number') tellPlayer({ seek: Math.max(-600, Math.min(600, m.seek)) });
    if (m.stop && casting.current) { casting.current = false; tellPlayer({ leave: true }); setTimeout(follow, 400); }
    if (m.bye) { phoneThere.current = false; setLinked(false); }
    if (typeof m.page === 'string') {
      const page = castPage(m.page);
      if (page) { wanted.current = { page, post: m.post, tab: m.tab, y: Number(m.y) || 0 }; follow(); }
    }
  }, [follow, report, setSheetOpen]);

  useEffect(() => {
    if (!code) return undefined;
    let close;
    let done = false;
    setReady(false);
    deriveBoth(code).then(({ toTv, toPhone }) => {
      if (done) return;
      reply.current = sender(toPhone);
      close = listen(toTv, onMessage, () => setReady(true));
    });
    return () => { done = true; close?.(); reply.current = null; };
  }, [code, onMessage]);

  // Closed with the remote: the phone is told, and the TV goes back to following.
  const { current, paused, cardRun, stop } = player;
  useEffect(() => {
    if (!casting.current || (current && cardRun)) return;
    casting.current = false;
    // Out of clips and wandering off to something the phone never sent: back to the page instead.
    if (current) { stop(); tellPlayer({ leave: true }); }
    const t = setTimeout(follow, 400);
    return () => clearTimeout(t); // eslint-disable-line consistent-return
  }, [current, cardRun, stop, follow]);
  useEffect(() => { report(); }, [current?.src, paused, report]);
  useEffect(() => {
    const t = setInterval(() => { if (casting.current) report(); }, REPORT_MS);
    return () => clearInterval(t);
  }, [report]);

  if (!sheetOpen) return null;
  const button = 'rounded-lg border border-white/20 px-4 py-2 text-sm text-white/80';
  const qr = qrcode(0, 'M');
  qr.addData(`${SITE}#${code}`);
  qr.make();
  return (
    <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/80 p-6">
      <div role="dialog" aria-modal="true" aria-label="Cast from your phone" data-cast-tv="" className="flex items-center gap-8 rounded-3xl border border-white/20 bg-[#0b0e14] p-8 text-white">
        {code && <img src={qr.createDataURL(6, 12)} alt="QR code that links your phone" width="240" height="240" className="rounded-xl bg-white" />}
        <div className="flex max-w-md flex-col items-start gap-3">
          <h2 className="text-2xl font-bold">Cast from your phone</h2>
          <p className="text-base text-white/70">Scan this with your phone's camera. Or open truegle.info on your phone, press the cast button and enter:</p>
          <p data-cast-code="" className="font-mono text-4xl tracking-widest text-cyan-300">{code.slice(0, 4)} {code.slice(4)}</p>
          <p role="status" className="text-sm text-white/60">
            {linked ? 'A phone is connected.' : ready ? 'Waiting for your phone.' : 'Connecting…'} You only do this once per phone.
          </p>
          <p className="text-sm text-white/60">Press OK on your remote once, so clips can play with sound.</p>
          <div className="flex gap-3">
            <button type="button" className={button} onClick={() => setSheetOpen(false)}>Close</button>
            <button type="button" className={button} onClick={() => { const c = newCode(); remember(TV_KEY, c); setLinked(false); setCode(c); }}>
              New code (unlinks phones)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
