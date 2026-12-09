// The app's one relay, wired to the Bluetooth plugin (openspec/changes/add-nearby-relay).
// Lives outside any page so envelopes are carried whichever screen is open.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createRelay } from './relay';
import { meshAvailable, meshStatus, meshSendText, meshOn } from './native';

export const relay = createRelay({
  send: (peer, pkt) => meshSendText(peer, JSON.stringify(pkt)),
  getFp: () => meshStatus().then((s) => s.fingerprint),
  storage: typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} },
});

let started = false;
export function initRelay() {
  if (started || !meshAvailable()) return;
  started = true;
  const lastSync = {};
  const meet = (fp) => {
    const t = Date.now();
    if (t - (lastSync[fp] || 0) < 8000) return; // peer events are frequent: at most one hand-over per 8 s
    lastSync[fp] = t;
    relay.sync(fp);
  };
  meshOn('peer', (p) => meet(p.peer));
  meshOn('data', (d) => {
    if (d.text && d.text.startsWith('{"t":"r"')) { try { relay.receive(JSON.parse(d.text)); } catch { /* not ours */ } }
  });
}

/** The board (broadcasts for everyone, plus anything addressed to this phone), newest first. */
export default function useRelayBoard() {
  useSyncExternalStore(relay.subscribe, relay.version, relay.version);
  const [list, setList] = useState([]);
  const v = relay.version();
  useEffect(() => {
    let off = false;
    relay.board().then((b) => { if (!off) setList(b); }).catch(() => {});
    return () => { off = true; };
  }, [v]);
  useEffect(() => {
    const id = setInterval(() => setList((l) => [...l]), 30000); // keep "5 min ago" honest
    return () => clearInterval(id);
  }, []);
  return list;
}
