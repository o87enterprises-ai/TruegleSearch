import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Check, Maximize, Play, X } from 'lucide-react';
import TruegleLogo from '../components/ui/TruegleLogo';
import { arcadeSaved, saveArcade, DOOM_PAGE } from '../utils/arcadePack';

// /arcade — free games anyone may legally share. Only add a game whose author states a
// licence that allows redistribution, and credit it here.
export default function ArcadePage() {
  const [playing, setPlaying] = useState(false);
  const [save, setSave] = useState('idle'); // idle | saving | saved | error
  const frame = useRef(null);
  // Phones: the game fills the screen, or the touch buttons would cover all of it.
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  // The Android app already carries the files, and has no use for a save button.
  const canSave = typeof caches !== 'undefined' && !window.Capacitor?.isNativePlatform?.();

  useEffect(() => {
    if (canSave) arcadeSaved().then((y) => y && setSave('saved')).catch(() => {});
  }, [canSave]);

  const onSave = () => {
    setSave('saving');
    saveArcade().then(() => setSave('saved')).catch(() => setSave('error'));
  };

  const pill = 'inline-flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1.5 text-xs hover:bg-white/10 disabled:opacity-60';

  return (
    <div className="min-h-screen bg-black text-white px-4 pt-16 pb-12">
      <div className="max-w-3xl mx-auto">
        <Link to="/" aria-label="Truegle — home" className="flex justify-center mb-4">
          <TruegleLogo size="medium" animated />
        </Link>
        <Link to="/offline" className="mb-3 inline-flex items-center gap-1.5 text-xs text-white/60 hover:text-white">
          <ArrowLeft size={14} /> Offline home
        </Link>
        <h1 className="text-lg font-bold">Arcade</h1>
        <p className="text-xs text-white/50 mb-4">Free games anyone may share. No ads, no accounts.</p>

        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="text-sm font-semibold">Freedoom: Phase 1</div>
            <div className="flex gap-2">
              {canSave && (
                <button type="button" onClick={onSave} disabled={save === 'saving' || save === 'saved'} className={pill}>
                  {save === 'saved' ? <Check size={14} /> : <Download size={14} />}
                  {{ idle: 'Save for offline (31 MB)', saving: 'Saving…', saved: 'Saved offline', error: 'Retry save' }[save]}
                </button>
              )}
              {playing && !touch && (
                <button type="button" onClick={() => frame.current?.requestFullscreen?.()} className={pill}>
                  <Maximize size={14} /> Full screen
                </button>
              )}
            </div>
          </div>
          <div className="aspect-[4/3] sm:aspect-[16/9] rounded-lg overflow-hidden border border-white/10 bg-black">
            {playing ? (
              <div className={touch ? 'fixed inset-0 z-[9999] bg-black' : 'w-full h-full'}>
                <iframe ref={frame} src={DOOM_PAGE} title="Freedoom" className="w-full h-full"
                  allow="fullscreen; gamepad" allowFullScreen onLoad={() => frame.current?.focus()} />
                {touch && (
                  <button type="button" onClick={() => setPlaying(false)} aria-label="Close the game"
                    className="fixed top-2 right-2 z-[100001] rounded-full bg-black/80 border border-white/20 p-3">
                    <X size={18} />
                  </button>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => setPlaying(true)}
                className="w-full h-full flex flex-col items-center justify-center gap-2 hover:bg-white/5">
                <Play size={36} className="text-violet-300" />
                <span className="text-sm">Play (loads 31 MB)</span>
              </button>
            )}
          </div>
          <p className="text-[12px] text-white/55 mt-2">
            Keyboard: arrows move, Ctrl fires, Space opens doors, Esc for the menu. Touch screens get buttons.
          </p>
          <p className="text-[11px] text-white/35 mt-1">
            Freedoom is © its contributors, <a className="underline" href="/doom/FREEDOOM-LICENSE.txt" target="_blank" rel="noreferrer">BSD licence</a>.
            Engine: Dwasm / PrBoom+, <a className="underline" href="/doom/SOURCE.txt" target="_blank" rel="noreferrer">GPL v2 source</a>.
            Not affiliated with id Software.
          </p>
        </div>
      </div>
    </div>
  );
}
