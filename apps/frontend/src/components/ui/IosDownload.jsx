import { Share, SquarePlus, Smartphone, Check } from 'lucide-react';
import { showIosLink } from '../../utils/ios';

// "Get Truegle on iPhone & iPad": the iOS counterpart of ApkDownload. There is nothing to download
// (see utils/ios.js), so this is three illustrated steps that put the app on the Home Screen.
// Hidden on non-iOS devices and once Truegle is already installed. `compact` is a one-line hint.
const STEPS = [
  { icon: Share, title: 'Tap Share', text: 'The square with an arrow, in Safari’s toolbar (bottom on iPhone, top on iPad).' },
  { icon: SquarePlus, title: 'Tap “Add to Home Screen”', text: 'Scroll down the list if you don’t see it right away.' },
  { icon: Check, title: 'Tap “Add”', text: 'Truegle appears on your Home Screen with its own icon.' },
];

export default function IosDownload({ compact = false, bare = false, className = '' }) {
  if (!showIosLink()) return null;
  if (compact) {
    return (
      <span data-ios-download="" className={`inline-flex items-center gap-1.5 text-xs text-emerald-300 ${className}`}>
        <Smartphone size={13} /> Get the app: Share → Add to Home Screen
      </span>
    );
  }
  return (
    <div data-ios-download="" className={`rounded-xl border border-emerald-400/30 bg-emerald-500/[0.07] p-3 ${className}`}>
      {!bare && (
        <div className="flex items-center gap-3">
          <img src="/truegle.png" alt="" className="w-11 h-11 rounded-xl shrink-0 object-cover" />
          <div>
            <p className="text-sm font-semibold text-white">Get Truegle on iPhone &amp; iPad</p>
            <p className="text-[12px] text-white/60 leading-snug">Free, three taps. Full screen, its own icon, no ads, no tracking.</p>
          </div>
        </div>
      )}
      <ol className={`${bare ? '' : 'mt-3 '}space-y-2.5`}>
        {STEPS.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="flex gap-3">
            <span className="mt-0.5 shrink-0 w-8 h-8 rounded-lg flex items-center justify-center bg-emerald-500/15 text-emerald-300">
              <Icon size={16} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-white">{i + 1}. {title}</span>
              <span className="block text-[12px] text-white/55 leading-snug">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] text-white/40 leading-snug">
        Using another browser? Open truegle.info in Safari first. The Nearby (Bluetooth) feature is Android-only for now.
      </p>
    </div>
  );
}
