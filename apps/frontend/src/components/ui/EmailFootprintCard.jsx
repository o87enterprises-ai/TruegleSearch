import { useRef, useState } from 'react';
import { Fingerprint, Loader2, ShieldAlert } from 'lucide-react';
import { runFootprint, lookupBreaches, defaultRequest, isNativeApp, normalizeEmail, DATING_APPS } from '../../utils/emailFootprint';

const delLink = (name) => `/search?q=${encodeURIComponent(`how to delete ${name} account`)}`;

const COOLDOWN_MS = 8000;
const STATE_STYLE = {
  found: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  notfound: 'text-white/50 bg-white/5 border-white/10',
  unknown: 'text-amber-200/80 bg-amber-500/10 border-amber-500/20',
};
const STATE_TEXT = { found: 'Registered', notfound: 'Not found', unknown: 'Couldn’t tell' };

// Which services is this address registered on? Runs on the device (see utils/emailFootprint.js):
// the address is never sent to Truegle, never logged, never stored. No auto-run.
export default function EmailFootprintCard() {
  const [email, setEmail] = useState('');
  const [rows, setRows] = useState(null);
  const [breach, setBreach] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const last = useRef(0);
  const native = isNativeApp();

  async function run() {
    setErr('');
    if (!normalizeEmail(email)) return setErr('Enter a valid email address.');
    if (Date.now() - last.current < COOLDOWN_MS) return setErr('Easy — wait a few seconds between checks.');
    last.current = Date.now();
    setBusy(true); setRows(null); setBreach(null);
    try {
      const request = defaultRequest();
      const [r, b] = await Promise.all([runFootprint(email, { request, native }), lookupBreaches(email, { request })]);
      setRows(r); setBreach(b);
    }
    catch (e) { setErr(e.message || 'Check failed.'); }
    finally { setBusy(false); }
  }

  const skipped = rows?.some((r) => r.skipped);

  return (
    <div className="mt-6 rounded-2xl border border-cyan-500/20 bg-black/30 p-4">
      <div className="text-[11px] uppercase tracking-widest text-cyan-300/50 font-semibold mb-2 flex items-center gap-1.5">
        <Fingerprint size={12} /> Email footprint
      </div>
      <p className="text-xs text-white/50 mb-3 flex gap-1.5">
        <ShieldAlert size={14} className="flex-shrink-0 mt-px text-amber-300/70" />
        <span>Only check addresses you own or are authorised to investigate. The check runs on your device; the address never reaches Truegle.</span>
      </p>
      <div className="flex gap-2">
        <input
          type="email" inputMode="email" autoComplete="off" spellCheck={false}
          value={email} onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') run(); }}
          placeholder="your@email.com"
          className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/25 outline-none focus:border-cyan-500/40"
        />
        <button
          type="button" onClick={run} disabled={busy || !email.trim()}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-sm font-semibold hover:bg-cyan-500/25 disabled:opacity-40 transition-colors"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : null} Check
        </button>
      </div>
      {err && <div className="mt-2 text-xs text-red-300/80">{err}</div>}
      {rows && (
        <ul className="mt-3 space-y-1.5">
          {rows.map((r) => (
            <li key={r.id} className={`flex items-center justify-between rounded-lg border px-3 py-1.5 text-sm ${STATE_STYLE[r.state]}`}>
              <span>{r.label}</span>
              <span className="text-xs">
                {r.skipped ? 'Needs the Android app' : STATE_TEXT[r.state]}
                {!r.verified && r.state === 'found' ? ' · unconfirmed' : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {breach && (
        <div className="mt-4">
          <div className="text-[11px] uppercase tracking-widest text-cyan-300/50 font-semibold mb-1.5">Found in data breaches</div>
          {breach.state === 'unknown' && <p className="text-xs text-amber-200/80">Couldn’t reach the breach database. Try again.</p>}
          {breach.state === 'none' && <p className="text-xs text-white/50">This address isn’t in any known breach. That doesn’t mean it has no accounts.</p>}
          {breach.state === 'found' && (
            <>
              <p className="text-xs text-white/50 mb-2">{breach.items.length} sites leaked this address. Each is an account that existed at some point; tap to find how to delete it.</p>
              <ul className="space-y-1.5 max-h-72 overflow-y-auto">
                {breach.items.map((b) => (
                  <li key={b.name + b.domain}>
                    <a href={delLink(b.name)} className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm ${b.dating ? 'border-pink-400/40 bg-pink-500/10 text-pink-200' : 'border-white/10 bg-white/5 text-white/80'}`}>
                      <span className="min-w-0 truncate">{b.name}{b.dating ? ' · dating' : ''}</span>
                      <span className="text-xs text-white/40 flex-shrink-0">{b.year} · {b.data.slice(0, 2).join(', ')}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="text-[11px] uppercase tracking-widest text-cyan-300/50 font-semibold mt-4 mb-1.5">Dating apps to check by hand</div>
          <p className="text-xs text-white/50 mb-2">Most dating apps sign in by phone, Apple or Facebook and don’t reveal accounts by email, so no tool can check them for you. Open each app you may have used and tap for deletion steps.</p>
          <div className="flex flex-wrap gap-1.5">
            {DATING_APPS.map((n) => (
              <a key={n} href={delLink(n)} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white/70">{n}</a>
            ))}
          </div>
        </div>
      )}
      {rows && (
        <p className="mt-2 text-[11px] text-white/35">
          “Not found” means that service said no account; “Couldn’t tell” means it blocked or throttled the check, not that there’s no account.
          {skipped ? ' Most services can only be checked from the Truegle Android app.' : ''}
        </p>
      )}
    </div>
  );
}
