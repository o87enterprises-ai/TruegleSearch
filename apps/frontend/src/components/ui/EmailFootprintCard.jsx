import { useRef, useState } from 'react';
import { Fingerprint, Loader2, ShieldAlert } from 'lucide-react';
import { checkGravatar, scanAccounts, lookupBreaches, defaultRequest, normalizeEmail, DATING_APPS, BIG_SITES } from '../../utils/emailFootprint';

const BACKEND = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';
// Absolute + new tab, so working through the list doesn't throw the results away.
const delLink = (name) => `https://truegle.info/search?q=${encodeURIComponent(`how to delete ${name} account`)}`;
const OUT = { target: '_blank', rel: 'noopener noreferrer' };
const HEAD = 'text-[11px] uppercase tracking-widest text-cyan-300/50 font-semibold mb-1.5';
const ROW = 'flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm';
const rowTone = (dating) => (dating ? 'border-pink-400/40 bg-pink-500/10 text-pink-200' : 'border-white/10 bg-white/5 text-white/80');
const WARN = 'text-xs text-amber-200/80';

const postScan = async (body) => {
  const r = await fetch(`${BACKEND}/api/osint/email`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const COOLDOWN_MS = 8000;

// Which accounts exist for this address, and how to get rid of them. No auto-run.
export default function EmailFootprintCard() {
  const [email, setEmail] = useState('');
  const [gravatar, setGravatar] = useState(null);
  const [scan, setScan] = useState(null);
  const [breach, setBreach] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const last = useRef(0);

  async function run() {
    setErr('');
    if (!normalizeEmail(email)) return setErr('Enter a valid email address.');
    if (Date.now() - last.current < COOLDOWN_MS) return setErr('Easy — wait a few seconds between checks.');
    last.current = Date.now();
    setBusy(true); setGravatar(null); setScan(null); setBreach(null);
    try {
      const request = defaultRequest();
      // Each section appears as soon as its source answers; the account scan is the slow one.
      await Promise.all([
        checkGravatar(email, { request }).then(setGravatar),
        lookupBreaches(email, { request }).then(setBreach),
        scanAccounts(email, { post: postScan }).then(setScan),
      ]);
    }
    catch (e) { setErr(e.message || 'Check failed.'); }
    finally { setBusy(false); }
  }

  const accounts = [...(scan?.found || []), ...(gravatar === 'found' ? [{ name: 'Gravatar', dating: false }] : [])];

  return (
    <div className="mt-6 rounded-2xl border border-cyan-500/20 bg-black/30 p-4">
      <div className="text-[11px] uppercase tracking-widest text-cyan-300/50 font-semibold mb-2 flex items-center gap-1.5">
        <Fingerprint size={12} /> Your digital footprint
      </div>
      <p className="text-xs text-white/50 mb-3 flex gap-1.5">
        <ShieldAlert size={14} className="flex-shrink-0 mt-px text-amber-300/70" />
        <span>Find old accounts on your email so you can delete them. Only check addresses you own or are authorised to check. To run the check, the address is sent to our lookup service and to XposedOrNot; Truegle doesn’t save it.</span>
      </p>
      <div className="flex gap-2">
        <input
          type="email" inputMode="email" autoComplete="off" spellCheck={false}
          value={email} onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !busy) run(); }}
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

      {(busy || scan) && (
        <div className="mt-3">
          <div className={HEAD}>Accounts found{scan ? ` (${accounts.length})` : ''}</div>
          {!scan && <p className="text-xs text-white/50">Scanning sites for this address. This can take half a minute.</p>}
          {scan?.state === 'offline' && <p className={WARN}>The account scan is offline right now. Try again later.</p>}
          {scan?.state === 'busy' && <p className={WARN}>Too many checks in a row. Wait a minute and try again.</p>}
          {scan?.state === 'unknown' && <p className={WARN}>The account scan didn’t finish. Try again.</p>}
          {accounts.length > 0 && (
            <ul className="space-y-1.5 max-h-72 overflow-y-auto">
              {accounts.map((a) => (
                <li key={a.name}>
                  <a href={delLink(a.name)} {...OUT} className={`${ROW} ${rowTone(a.dating)}`}>
                    <span className="min-w-0 truncate">{a.name}{a.dating ? ' · dating' : ''}</span>
                    <span className="text-xs text-white/40 flex-shrink-0">How to delete</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {scan?.state === 'ok' && (
            <p className="mt-2 text-[11px] text-white/35">
              {scan.answered} sites answered{scan.blocked ? `, ${scan.blocked} blocked the check` : ''}{scan.partial ? ', and some ran out of time' : ''}. This isn’t every site: an account missing here can still exist.
            </p>
          )}
          {scan?.state === 'ok' && (
            <>
              <div className={`${HEAD} mt-4`}>Check these by hand</div>
              <p className="text-xs text-white/50 mb-2">These sites blocked the automatic check, or don’t reveal accounts by email (Facebook, Instagram and similar). Open each one you may have used and tap for deletion steps.</p>
              <div className="flex flex-wrap gap-1.5">
                {[...new Set([...BIG_SITES, ...scan.blockedSites.map((n) => n.charAt(0).toUpperCase() + n.slice(1))])].map((n) => (
                  <a key={n} href={delLink(n)} {...OUT} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white/70">{n}</a>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {breach && (
        <div className="mt-4">
          <div className={HEAD}>Found in data breaches</div>
          {breach.state === 'unknown' && <p className={WARN}>Couldn’t reach the breach database. Try again.</p>}
          {breach.state === 'none' && <p className="text-xs text-white/50">This address isn’t in any known breach. That doesn’t mean it has no accounts.</p>}
          {breach.state === 'found' && (
            <>
              <p className="text-xs text-white/50 mb-2">{breach.items.length} sites leaked this address. Each is an account that existed at some point; tap to find how to delete it.</p>
              <ul className="space-y-1.5 max-h-72 overflow-y-auto">
                {breach.items.map((b) => (
                  <li key={b.name + b.domain}>
                    <a href={delLink(b.name)} {...OUT} className={`${ROW} ${rowTone(b.dating)}`}>
                      <span className="min-w-0 truncate">{b.name}{b.dating ? ' · dating' : ''}</span>
                      <span className="text-xs text-white/40 flex-shrink-0">{b.year} · {b.data.slice(0, 2).join(', ')}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className={`${HEAD} mt-4`}>Dating apps to check by hand</div>
          <p className="text-xs text-white/50 mb-2">Most dating apps sign in by phone, Apple or Facebook and don’t reveal accounts by email, so no tool can check them for you. Open each app you may have used and tap for deletion steps.</p>
          <div className="flex flex-wrap gap-1.5">
            {DATING_APPS.map((n) => (
              <a key={n} href={delLink(n)} {...OUT} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white/70">{n}</a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
