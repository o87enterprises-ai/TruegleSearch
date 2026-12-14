import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Radiation, X, ChevronDown, Crosshair, LocateFixed, Maximize, BookOpen } from 'lucide-react';
import { useNuke, nuke } from './nukeStore';
import {
  YIELD_PRESETS, DENSITIES, WINDS, zonesFor, falloutFor, estimateCasualties, verdictAt,
  distanceKm, formatYield, formatDistance, roundPeople, warningText,
} from './nukeModel';
import { GUIDE_PATH } from '../../../utils/guideAccess';

// The control panel for the nuke-radius layer. ONE component, mounted by TruegleMap, so the
// street map, the 3D globe and the azimuthal map all get the same controls.
//
// It is built to be read in a hurry on a phone: the legend leads (what is where and how far),
// the people estimate follows, "how far am I?" is last. Every number comes from nukeModel.js,
// the same module the survival guide's diagram uses.

const MIN_LOG = 0; // 1 kt
const MAX_LOG = 5; // 100 Mt

/** Snap a slider value to a preset when it is within ~6% — the presets are the yields people
 *  actually mean, and a slider cannot hit 1,000 exactly. */
function snapKt(logValue) {
  const kt = 10 ** logValue;
  const near = YIELD_PRESETS.find((p) => Math.abs(Math.log10(p.kt) - logValue) < 0.025);
  if (near) return near.kt;
  const sig = kt >= 100 ? Math.round(kt / 10) * 10 : kt >= 10 ? Math.round(kt) : Math.round(kt * 10) / 10;
  return Math.max(1, sig);
}

const Chip = ({ on, onClick, children, title }) => (
  <button
    type="button" onClick={onClick} title={title} aria-pressed={on}
    className={`px-2 py-1 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap ${
      on ? 'bg-red-500/25 border-red-400/70 text-red-50' : 'border-white/15 text-white/70 hover:bg-white/10'}`}
  >
    {children}
  </button>
);

const Label = ({ children }) => <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45 mt-3 mb-1">{children}</p>;

export default function NukePanel({ getCenter, onFit, userLocation = null, worldView = false }) {
  const s = useNuke();
  const navigate = useNavigate();
  const [myDist, setMyDist] = useState('');

  const zones = useMemo(() => zonesFor({ kt: s.kt, burst: s.burst }), [s.kt, s.burst]);
  const fallout = useMemo(() => falloutFor({ kt: s.kt, burst: s.burst }), [s.kt, s.burst]);
  const density = DENSITIES.find((d) => d.id === s.density) || DENSITIES[2];
  const people = useMemo(() => estimateCasualties({ kt: s.kt, burst: s.burst, perKm2: density.perKm2 }), [s.kt, s.burst, density]);
  const outer = Math.max(...zones.map((z) => z.radiusKm));

  // "How far am I?" — typed, or measured from the map's own "me" position.
  const typedKm = myDist === '' ? null : (s.unit === 'km' ? Number(myDist) : Number(myDist) * 1.609344);
  const measuredKm = userLocation && s.gz ? distanceKm(s.gz.lat, s.gz.lng, userLocation.lat, userLocation.lng) : null;
  const dist = Number.isFinite(typedKm) && typedKm !== null && typedKm >= 0 ? typedKm : null;
  const verdict = dist != null ? verdictAt(dist, { kt: s.kt, burst: s.burst }) : null;

  if (!s.on) return null;

  if (!s.panel) {
    return (
      <button
        type="button" data-nuke-chip="" onClick={() => nuke.openPanel(true)}
        className="absolute left-2 bottom-12 z-[47] flex items-center gap-1.5 rounded-full border border-red-400/60 bg-neutral-900/95 backdrop-blur-xl px-3 py-1.5 text-[11px] font-semibold text-red-100 shadow-xl"
      >
        <Radiation size={14} className="text-red-400" /> Nuke radius · {formatYield(s.kt)} · {s.burst === 'air' ? 'air' : 'ground'} burst
      </button>
    );
  }

  return (
    <section
      data-nuke-panel="" aria-label="Nuke radius layer"
      className="absolute left-2 bottom-2 z-[47] w-[min(23rem,calc(100%-82px))] max-h-[44%] sm:max-h-[calc(100%-16px)] overflow-y-auto overscroll-contain rounded-2xl border border-red-400/30 bg-neutral-900/95 backdrop-blur-xl shadow-2xl text-white"
      onClick={(e) => e.stopPropagation()}
    >
      <header className="sticky top-0 z-10 flex items-center gap-2 px-3 py-2 bg-neutral-900/95 border-b border-white/10">
        <Radiation size={16} className="text-red-400 shrink-0" />
        <h3 className="text-sm font-semibold flex-1">Nuke radius</h3>
        <button type="button" onClick={() => nuke.openPanel(false)} aria-label="Shrink the panel" className="p-1 rounded-lg hover:bg-white/10"><ChevronDown size={15} /></button>
        <button type="button" onClick={() => nuke.turnOff()} aria-label="Turn the nuke radius layer off" className="p-1 rounded-lg hover:bg-white/10"><X size={15} /></button>
      </header>

      <div className="px-3 pb-3">
        <p className="text-[11px] text-white/55 mt-2 leading-snug">
          Where each damage zone reaches if a bomb of this size went off at the red marker. For planning and understanding — not a forecast.
        </p>

        <Label>Size of the bomb</Label>
        <div className="flex flex-wrap gap-1">
          {YIELD_PRESETS.map((p) => (
            <Chip key={p.id} on={s.kt === p.kt} title={p.name} onClick={() => nuke.set({ kt: p.kt })}>{p.label}</Chip>
          ))}
        </div>
        <input
          type="range" min={MIN_LOG} max={MAX_LOG} step={0.01} value={Math.log10(s.kt)}
          aria-label="Bomb size, from 1 kiloton to 100 megatons"
          onChange={(e) => nuke.set({ kt: snapKt(Number(e.target.value)) })}
          className="w-full mt-2 accent-red-500"
        />
        <p className="text-[11px] text-white/60 -mt-0.5">
          <strong className="text-white">{formatYield(s.kt)}</strong>
          {YIELD_PRESETS.find((p) => p.kt === s.kt) ? ` — ${YIELD_PRESETS.find((p) => p.kt === s.kt).name}` : ''}
        </p>

        <Label>Where it goes off</Label>
        <div className="flex flex-wrap gap-1">
          <Chip on={s.burst === 'air'} onClick={() => nuke.set({ burst: 'air' })} title="Detonated high above the ground: widest blast, little local fallout">Air burst</Chip>
          <Chip on={s.burst === 'surface'} onClick={() => nuke.set({ burst: 'surface' })} title="Detonated at ground level: smaller blast, heavy fallout downwind">Ground burst</Chip>
        </div>
        {s.burst === 'surface' && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-white/70">
            <span>Wind blows toward</span>
            <select
              value={s.wind} onChange={(e) => nuke.set({ wind: Number(e.target.value) })}
              aria-label="Direction the wind blows toward"
              className="rounded-md bg-neutral-800 border border-white/15 px-1.5 py-1 text-[11px]"
            >
              {WINDS.map(([n, d]) => <option key={n} value={d}>{n}</option>)}
            </select>
          </div>
        )}

        <Label>Ground zero (the red marker)</Label>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => nuke.place(!s.placing)}
            className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold border ${s.placing ? 'bg-red-500 text-white border-red-400' : 'border-white/15 text-white/80 hover:bg-white/10'}`}>
            <Crosshair size={13} /> {s.placing ? 'Tap the map…' : 'Tap map to place'}
          </button>
          <button type="button" onClick={() => { const c = getCenter?.(); if (c) nuke.setGz(c); }}
            className="rounded-lg px-2 py-1.5 text-[11px] font-semibold border border-white/15 text-white/80 hover:bg-white/10">Use map centre</button>
          <button type="button" onClick={() => onFit?.()}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold border border-white/15 text-white/80 hover:bg-white/10">
            <Maximize size={13} /> Zoom to the blast
          </button>
        </div>
        <p className="text-[10px] text-white/40 mt-1">You can also drag the red marker on the street map.</p>
        {worldView && (
          <p className="text-[11px] text-amber-200/90 mt-1.5 leading-snug">
            Drawn to scale: the whole picture is only {formatDistance(outer * 2, s.unit)} across, a speck on a world view. Press “Zoom to the blast” to see it on the street map.
          </p>
        )}

        <Label>
          <span className="inline-flex items-center gap-2">What is where
            <button type="button" onClick={() => nuke.set({ unit: s.unit === 'mi' ? 'km' : 'mi' })} className="normal-case tracking-normal rounded border border-white/20 px-1.5 text-[10px] text-white/70 hover:bg-white/10">
              {s.unit === 'mi' ? 'miles → km' : 'km → miles'}
            </button>
          </span>
        </Label>
        <ul className="space-y-1">
          {[...zones].reverse().map((z) => (
            <li key={z.id}>
              <details className="group rounded-lg bg-white/[0.04] open:bg-white/[0.07]">
                <summary className="flex items-center gap-2 px-2 py-1.5 cursor-pointer list-none">
                  <span className="w-3 h-3 rounded-sm shrink-0 border border-white/30" style={{ background: z.fill ? z.colour : 'transparent', borderColor: z.colour, borderStyle: z.dashed ? 'dashed' : 'solid' }} />
                  <span className="text-xs font-medium flex-1 min-w-0 truncate">{z.name} <span className="text-white/40 font-normal">· {z.gauge}</span></span>
                  <span className="text-xs tabular-nums text-white/85">{formatDistance(z.radiusKm, s.unit)}</span>
                </summary>
                <div className="px-2 pb-2 text-[11px] leading-snug text-white/70 space-y-1">
                  <p>{z.summary}</p>
                  <p><strong className="text-white/90">Survival:</strong> {z.survive}</p>
                  <p className="text-white/50">Odds: {z.odds}.</p>
                </div>
              </details>
            </li>
          ))}
          {fallout && (
            <li>
              <details className="rounded-lg bg-white/[0.04] open:bg-white/[0.07]">
                <summary className="flex items-center gap-2 px-2 py-1.5 cursor-pointer list-none">
                  <span className="w-3 h-3 rounded-sm shrink-0 border" style={{ borderColor: fallout.colour, borderStyle: 'dashed', background: `${fallout.colour}33` }} />
                  <span className="text-xs font-medium flex-1 truncate">{fallout.name} <span className="text-white/40 font-normal">· downwind</span></span>
                  <span className="text-xs tabular-nums text-white/85">{formatDistance(fallout.lengthKm, s.unit)} long</span>
                </summary>
                <div className="px-2 pb-2 text-[11px] leading-snug text-white/70 space-y-1">
                  <p>{fallout.summary}</p>
                  <p><strong className="text-white/90">Survival:</strong> {fallout.survive}</p>
                </div>
              </details>
            </li>
          )}
        </ul>

        <Label>How many people (first day)</Label>
        <div className="flex flex-wrap gap-1">
          {DENSITIES.map((d) => <Chip key={d.id} on={d.id === density.id} title={`${d.perKm2.toLocaleString()} people per km² — ${d.note}`} onClick={() => nuke.set({ density: d.id })}>{d.label}</Chip>)}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5 text-center" data-nuke-casualties="">
          <div className="rounded-lg bg-red-500/15 py-1.5"><p className="text-[10px] text-red-200/80">Killed</p><p className="text-sm font-bold tabular-nums">≈ {roundPeople(people.killed)}</p></div>
          <div className="rounded-lg bg-amber-500/15 py-1.5"><p className="text-[10px] text-amber-200/80">Injured</p><p className="text-sm font-bold tabular-nums">≈ {roundPeople(people.injured)}</p></div>
          <div className="rounded-lg bg-white/[0.06] py-1.5"><p className="text-[10px] text-white/55">In the zones</p><p className="text-sm font-bold tabular-nums">≈ {roundPeople(people.exposed)}</p></div>
        </div>
        <p className="text-[10px] text-white/40 mt-1 leading-snug">
          Assumes {density.perKm2.toLocaleString()} people per km² everywhere ({density.note}). First-day blast and burn deaths only: fallout, no hospitals and the weeks after add many more. Hiroshima’s later deaths roughly equalled its first-day ones.
        </p>

        <Label>How far from ground zero are you?</Label>
        <div className="flex items-center gap-1.5">
          <input
            type="number" min="0" step="any" inputMode="decimal" value={myDist}
            onChange={(e) => setMyDist(e.target.value)} placeholder="distance"
            aria-label={`Your distance from ground zero in ${s.unit === 'km' ? 'kilometres' : 'miles'}`}
            className="w-24 rounded-md bg-neutral-800 border border-white/15 px-2 py-1 text-xs"
          />
          <span className="text-xs text-white/60">{s.unit === 'km' ? 'km' : 'miles'}</span>
          {measuredKm != null && (
            <button type="button" onClick={() => setMyDist(String(+(s.unit === 'km' ? measuredKm : measuredKm / 1.609344).toFixed(2)))}
              className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold border border-sky-400/50 text-sky-100 hover:bg-sky-500/20">
              <LocateFixed size={12} /> Me, now
            </button>
          )}
        </div>
        {verdict && (
          <div data-nuke-verdict="" className="mt-2 rounded-lg border border-white/10 bg-white/[0.05] p-2 text-[11px] leading-snug text-white/75 space-y-1">
            <p className="text-xs font-semibold text-white">
              {verdict.band ? `${verdict.band.name} zone (${verdict.band.gauge})` : `Outside the blast zones (more than ${formatDistance(zones.find((z) => z.id === 'light').radiusKm, s.unit)})`}
              {verdict.burned ? ' · inside flash-burn range' : ''}
            </p>
            <p>{verdict.band ? verdict.band.survive : 'You would survive the blast. Expect a blinding flash, broken windows if you are near the edge, and a long, loud wait for the shock wave.'}</p>
            <p><strong className="text-white/90">Your warning:</strong> {warningText(dist)}. Get behind cover the moment you see the flash and stay down — the shock wave is what hurts you.</p>
            {verdict.fallout && <p>Ground burst: whether fallout reaches you depends on the wind. Shelter inside a strong building for 24 hours or more.</p>}
          </div>
        )}

        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={() => navigate(GUIDE_PATH)}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30">
            <BookOpen size={13} /> What to do: survival guide
          </button>
        </div>
        <p className="text-[9px] text-white/30 mt-2 leading-snug">
          Ranges: Glasstone &amp; Dolan, <em>The Effects of Nuclear Weapons</em> (1977), optimum-height air burst; ground-burst, radiation and fallout shapes are planning-grade fits. Real damage depends on terrain, weather and buildings.
        </p>
      </div>
    </section>
  );
}
