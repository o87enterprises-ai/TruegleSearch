import { Cast, RotateCcw, RotateCw } from 'lucide-react';
import { useCast } from '../../context/CastContext';

// What the phone's player shows while the TV has the picture.
export default function CastScreen({ source, fill = false }) {
  const { status, seek, stop } = useCast();
  const button = 'pointer-events-auto flex items-center justify-center gap-1.5 rounded-full bg-white/15 px-4 h-11 text-sm font-semibold text-white';
  return (
    <div data-cast-screen={status} className={`relative w-full overflow-hidden bg-black ${fill ? 'h-full flex-1' : 'aspect-video max-h-[420px]'}`}>
      {source.poster && <img src={source.poster} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
      <div className="pointer-events-none absolute inset-0 z-[12] flex flex-col items-center justify-center gap-3 px-14 text-center text-white">
        <Cast size={fill ? 40 : 26} className="text-cyan-300" aria-hidden="true" />
        <p role="status" className="text-sm font-semibold">{status === 'lost' ? 'Your TV is not answering. Is Truegle still open on it?' : 'Playing on your TV'}</p>
        <div className="flex gap-2">
          <button type="button" aria-label="Back 10 seconds on the TV" className={button} onClick={() => seek(-10)}><RotateCcw size={16} /> 10</button>
          <button type="button" aria-label="Forward 10 seconds on the TV" className={button} onClick={() => seek(10)}>10 <RotateCw size={16} /></button>
          <button type="button" data-cast-stop="" className={button} onClick={stop}>Stop casting</button>
        </div>
      </div>
    </div>
  );
}
