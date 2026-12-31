import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { usePlayer } from './PlayerContext';
import { normalizeCode } from '../utils/tvType';
import {
  PHONE_KEY, castPage, castable, deriveBoth, fitQueue, isTvMode, listen, playhead, recall, remember, sender, slim, whereAmI,
} from '../utils/castLink';

// THE PHONE'S HALF OF CASTING. While it is on, this phone's player holds no
// picture: it is the remote. What it is playing, paused or not, how loud and what
// comes next are sent to the TV, and so is the page being looked at. The TV
// reports back, so a clip that ends there moves this player on too.
// The TV's half is components/tv/CastReceiver.jsx.
const NOTHING = { at: 0, dur: 0, title: '' };
const OFF = {
  status: 'off', onAir: false, tv: NOTHING, remembered: '', sheetOpen: false,
  start: () => {}, stop: () => {}, forget: () => {}, seek: () => {}, setSheetOpen: () => {},
};
const CastContext = createContext(OFF);
export const useCast = () => useContext(CastContext);

const PAGE_MS = 600;
const RETRY_MS = 5000;
const keyOf = (s) => (s ? `${s.src}#${s.playToken || 0}` : '');

export function CastProvider({ children }) {
  const player = usePlayer();
  const { current, paused, volume, feedActive, feed, queue, list, queueArmed, history, cardRun } = player;
  const location = useLocation();
  const [status, setStatus] = useState('off'); // off | connecting | on | lost
  const [tv, setTv] = useState(NOTHING);
  const [remembered, setRemembered] = useState(() => normalizeCode(recall(PHONE_KEY)));
  const [sheetOpen, setSheetOpen] = useState(false);
  const link = useRef(null);       // { send, close }
  const attempt = useRef(0);
  const sent = useRef({ key: '', n: 0, paused: null, volume: null, q: '' });
  const adopted = useRef('');      // a clip the TV moved to by itself: do not send it back
  const startAt = useRef(null);    // { src, at } to carry on from when casting begins
  const live = useRef({});
  live.current = { player, current, paused, feed, feedActive, queue, history, cardRun };

  const casting = status === 'on' || status === 'lost';
  const onAir = casting && (!current || castable(current));

  const post = useCallback(async (message) => {
    const l = link.current;
    if (!l) return { ok: false, n: 0 };
    let r = await l.send(message);
    // The TV's stream is renewed now and then, and is away for a few seconds.
    for (const wait of [1500, 3000]) {
      if (r.ok || link.current !== l) break;
      await new Promise((ok) => setTimeout(ok, wait));
      if (link.current === l) r = await l.send(message);
    }
    if (link.current === l) setStatus((s) => (s === 'off' || s === 'connecting' ? s : (r.ok ? 'on' : 'lost')));
    return r;
  }, []);

  const drop = useCallback(() => {
    attempt.current += 1;
    link.current?.close();
    link.current = null;
    sent.current = { key: '', n: 0, paused: null, volume: null, q: '' };
    adopted.current = '';
    setTv(NOTHING);
    setStatus('off');
  }, []);

  // What the TV says it is doing.
  const onReport = useCallback((m) => {
    if (!m.tv) return;
    setTv({ at: Number(m.tv.at) || 0, dur: Number(m.tv.dur) || 0, title: String(m.tv.title || '') });
    const { player: p, current: c, feed: f, feedActive: fa, queue: q, history: h, paused: isPaused } = live.current;
    // Written before the TV had heard our latest press: it is old news.
    if (!c || !sent.current.key || !(m.ack >= sent.current.n)) return;
    if (!m.tv.src) { sent.current.key = ''; p.setPaused(true); return; } // closed on the TV
    if (m.tv.src !== c.src) {
      const ahead = fa ? f.findIndex((x) => x.src === m.tv.src) : q.findIndex((x) => x.src === m.tv.src);
      if (ahead >= 0) {
        adopted.current = m.tv.src;
        if (fa) for (let i = 0; i <= ahead; i += 1) p.feedNext();
        else p.jump(ahead);
      } else if (h[h.length - 1]?.src === m.tv.src) { adopted.current = m.tv.src; p.prev(); }
      return;
    }
    if (!!m.tv.paused !== isPaused) { sent.current.paused = !!m.tv.paused; p.setPaused(!!m.tv.paused); }
  }, []);

  const start = useCallback(async (raw) => {
    const code = normalizeCode(raw);
    if (!code || isTvMode()) return false;
    drop();
    const mine = attempt.current;
    setStatus('connecting');
    const { toTv, toPhone } = await deriveBoth(code);
    if (attempt.current !== mine) return false;
    const send = sender(toTv);
    link.current = { send, close: listen(toPhone, onReport) };
    let r = await send({ hello: true });
    for (let i = 0; !r.ok && i < 2 && attempt.current === mine; i += 1) {
      await new Promise((ok) => setTimeout(ok, 1500));
      r = await send({ hello: true });
    }
    if (attempt.current !== mine) return false;
    if (!r.ok) { drop(); return false; }
    remember(PHONE_KEY, code);
    setRemembered(code);
    const { current: c } = live.current;
    startAt.current = c ? { src: c.src, at: playhead.read().at } : null; // read before the picture goes
    setStatus('on');
    return true;
  }, [drop, onReport]);

  const stop = useCallback(() => {
    link.current?.send({ stop: true, bye: true });
    if (live.current.current) player.setPaused(true); // never let the phone burst into sound
    drop();
  }, [drop, player]);
  const forget = useCallback(() => { remember(PHONE_KEY, ''); setRemembered(''); drop(); }, [drop]);
  const seek = useCallback((delta) => {
    setTv((t) => ({ ...t, at: Math.max(0, t.at + delta) }));
    post({ seek: delta });
  }, [post]);
  useEffect(() => () => link.current?.close(), []);

  const upcoming = useMemo(
    () => (feedActive ? feed : (list || queueArmed ? queue : [])),
    [feedActive, feed, list, queueArmed, queue],
  );

  // The clip, and play / pause.
  const key = keyOf(current);
  useEffect(() => {
    if (!casting) return;
    const was = sent.current;
    if (!current || !castable(current)) {
      if (was.key) { was.key = ''; post({ stop: true }); }
      return;
    }
    if (was.key !== key) {
      if (adopted.current === current.src) { adopted.current = ''; was.key = key; was.paused = paused; return; }
      if (paused) return; // nothing is playing; the TV keeps showing the page
      const from = startAt.current?.src === current.src ? startAt.current.at
        : (cardRun?.src === current.src && !current.playToken ? cardRun.at : 0);
      startAt.current = null;
      was.key = key;
      was.paused = false;
      const message = fitQueue({ play: slim(current), at: Math.floor(from || 0) }, upcoming);
      was.q = message.q.map((x) => x.src).join();
      was.n = Date.now();
      setTv({ at: from || 0, dur: 0, title: current.title || '' });
      post(message);
      return;
    }
    if (was.paused !== paused) { was.paused = paused; was.n = Date.now(); post({ paused }); }
  }, [casting, key, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  // What comes next, as the feed grows or the queue changes.
  useEffect(() => {
    if (!casting || !sent.current.key) return undefined;
    const t = setTimeout(() => {
      const message = fitQueue({}, upcoming);
      const now = message.q.map((x) => x.src).join();
      if (!now || now === sent.current.q) return;
      sent.current.q = now;
      post(message);
    }, 1000);
    return () => clearTimeout(t);
  }, [casting, upcoming, post]);

  // Loudness, once it is changed here. The TV keeps its own until then.
  useEffect(() => {
    if (!casting) return;
    if (sent.current.volume !== null && sent.current.volume !== volume) post({ volume });
    sent.current.volume = volume;
  }, [casting, volume, post]);

  // The page, and the place on it.
  const path = castPage(location.pathname + location.search);
  useEffect(() => {
    if (!casting || !path) return undefined;
    let timer = 0;
    let before = '';
    let busy = false;
    const tell = async () => {
      timer = 0;
      if (busy) { later(); return; }
      const where = { page: path, ...whereAmI() };
      const now = JSON.stringify(where);
      if (now === before) return;
      before = now;
      busy = true;
      await post(where);
      busy = false;
    };
    const later = () => { if (!timer) timer = setTimeout(tell, PAGE_MS); };
    tell();
    window.addEventListener('scroll', later, { passive: true, capture: true });
    window.addEventListener('click', later, { passive: true, capture: true }); // a feed tab moves nothing
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', later, { capture: true });
      window.removeEventListener('click', later, { capture: true });
    };
  }, [casting, path, post]);

  // Lost: keep knocking. Back from a locked phone: ask what the TV has been doing.
  useEffect(() => {
    if (status !== 'lost') return undefined;
    const t = setInterval(() => { if (!document.hidden) post({ hello: true }); }, RETRY_MS);
    return () => clearInterval(t);
  }, [status, post]);
  useEffect(() => {
    if (!casting) return undefined;
    const wake = () => { if (!document.hidden) post({ hello: true }); };
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, [casting, post]);

  const value = useMemo(
    () => ({ status, onAir, tv, remembered, sheetOpen, start, stop, forget, seek, setSheetOpen }),
    [status, onAir, tv, remembered, sheetOpen, start, stop, forget, seek],
  );
  return <CastContext.Provider value={value}>{children}</CastContext.Provider>;
}
