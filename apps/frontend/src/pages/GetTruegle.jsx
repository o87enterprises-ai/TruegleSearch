import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Download, Smartphone, Tv, Monitor, Tablet, Check } from 'lucide-react';
import ApkDownload from '../components/ui/ApkDownload';
import IosDownload from '../components/ui/IosDownload';
import WindowsDownload from '../components/ui/WindowsDownload';
import { CopyField, detect, homeSteps } from '../components/ui/InstallTruegle';
import { APK_URL, OBTAINIUM_URL, REPO_URL, showApkLink } from '../utils/apk';
import { currentDevice } from '../utils/device';
import { useInstallState, promptInstall } from '../utils/installPrompt';

// /get: one page that says how to get Truegle on THIS device, first, and every other device below.
// Everything here is free and unsigned-honest: no app store accounts, no tracking. Where something
// is not downloadable yet (desktop installers), it says so instead of linking to nothing.
//
// ?device=tv|android|ios|windows|mac|linux|chromeos shows another device's steps, so you can open
// this on a laptop, copy the Fire Stick address, and carry it across the room.

const DEVICES = ['android', 'ios', 'tv', 'windows', 'mac', 'linux', 'chromeos'];
const LABEL = {
  android: 'Android phone or tablet', ios: 'iPhone or iPad', tv: 'Fire TV, Fire Stick or Android TV',
  windows: 'Windows', mac: 'Mac', linux: 'Linux', chromeos: 'Chromebook', other: 'your device',
};
const ICON = { android: Smartphone, ios: Tablet, tv: Tv, windows: Monitor, mac: Monitor, linux: Monitor, chromeos: Monitor, other: Monitor };
const COMPUTER = new Set(['windows', 'mac', 'linux', 'chromeos', 'other']);
const SITE = 'https://truegle.info/get';

const Steps = ({ items }) => (
  <ol className="space-y-1.5 list-decimal pl-5 marker:text-gray-500 text-gray-300">
    {items.map((s) => <li key={s}>{s}</li>)}
  </ol>
);

function WebInstall({ device }) {
  const { canPrompt, installed } = useInstallState();
  const [result, setResult] = useState('');
  const browser = useMemo(detect, []);
  if (installed) return <p className="text-emerald-300 flex items-center gap-2"><Check size={16} /> Truegle is already installed on this device.</p>;
  return (
    <div className="space-y-3">
      {canPrompt ? (
        <button type="button" data-install-now=""
          onClick={async () => { const o = await promptInstall(); setResult(o === 'accepted' ? 'Installed. Look for Truegle in your apps.' : ''); }}
          className="w-full sm:w-auto px-6 py-3 rounded-lg bg-emerald-500 text-black font-semibold hover:bg-emerald-400 transition-colors">
          Install Truegle
        </button>
      ) : (
        <Steps items={homeSteps(COMPUTER.has(device) ? { ...browser, mobile: false } : browser)} />
      )}
      {result && <p className="text-emerald-300">{result}</p>}
    </div>
  );
}

function TvSteps() {
  return (
    <div className="space-y-3">
      <Steps items={[
        'On the TV, install “Downloader” from the app store (free).',
        'In Settings, allow “Install unknown apps” for Downloader.',
        'Open Downloader, type the address below, then choose Install.',
        'Open Truegle from your apps row. Use the arrow keys and OK on your remote.',
      ]} />
      <CopyField value={APK_URL} label="the Truegle app download address" />
      <p className="text-sm text-gray-500">Works on Fire OS 6 and newer (most sticks from about 2017) and Android TV 6 and newer.
        Samsung and LG smart TVs can’t install apps this way: open truegle.info in the TV’s web browser.</p>
    </div>
  );
}

function Obtainium() {
  return (
    <div className="space-y-2 text-sm text-gray-400" data-obtainium="">
      <p><strong className="text-gray-200">Automatic updates:</strong> install the free Obtainium app, then add Truegle to it.
        It fetches new versions straight from our GitHub releases, with no store in between.</p>
      {showApkLink() && (
        <a href={OBTAINIUM_URL} className="inline-block px-4 py-2 rounded-lg border border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/10">
          Add to Obtainium
        </a>
      )}
      <p>No Obtainium yet? Get it at{' '}
        <a href="https://github.com/ImranR98/Obtainium/releases" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">its releases page</a>.
        Or choose “Add App” in it and paste this address:</p>
      <CopyField value={REPO_URL} label="the Truegle address for Obtainium" />
    </div>
  );
}

function Body({ device }) {
  if (device === 'android') {
    return (
      <div className="space-y-4">
        <ApkDownload />
        <Obtainium />
        <p className="text-sm text-gray-400">Or skip the download: in your browser menu choose <strong>Add to Home screen</strong> for the web version.</p>
      </div>
    );
  }
  if (device === 'ios') return <IosDownload bare />;
  if (device === 'tv') return <TvSteps />;
  return (
    <div className="space-y-4">
      {device === 'windows' && <WindowsDownload />}
      <WebInstall device={device} />
      <p className="text-sm text-gray-500">
        A standalone desktop app for Mac and Linux isn’t published for download yet. Until it is,
        the install above is the same Truegle in its own window, with no warnings.{' '}
        <a href="https://github.com/o87enterprises-ai/TruegleSearch/tree/main/apps/desktop" target="_blank" rel="noopener noreferrer"
          className="text-blue-400 hover:text-blue-300">Build it yourself</a>.
      </p>
    </div>
  );
}

export default function GetTruegle() {
  const [params] = useSearchParams();
  const asked = params.get('device');
  const detected = useMemo(currentDevice, []);
  const device = DEVICES.includes(asked) ? asked : detected;
  const viewingOther = DEVICES.includes(asked) && asked !== detected;
  const Icon = ICON[device];

  useEffect(() => { document.title = 'Get Truegle: phone, tablet, TV and computer'; window.scrollTo(0, 0); }, []);

  return (
    <div className="min-h-screen bg-black text-gray-200" data-get-truegle="">
      <div className="max-w-3xl mx-auto px-5 py-12">
        <Link to="/" className="inline-block mb-6 text-sm text-blue-400 hover:text-blue-300 font-mono">← Back to Truegle</Link>
        <motion.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-white">Get Truegle</h1>
          <p className="mt-2 text-gray-400">Private, unbiased search. No ads, no tracking, no account. Free on every device below.</p>
        </motion.header>

        <motion.section data-recommended={device} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.08 }}
          className="rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.06] p-5 mb-10">
          <div className="flex items-center gap-3 mb-4">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center"><Icon size={20} /></span>
            <div>
              <p className="text-xs font-mono uppercase tracking-wide text-emerald-300/80">{viewingOther ? 'Showing' : 'For this device'}</p>
              <h2 className="text-xl font-semibold text-white">{LABEL[device]}</h2>
            </div>
          </div>
          <Body device={device} />
          {viewingOther && (
            <p className="mt-4 text-sm text-gray-500">This is the {LABEL[device]} version. <Link to="/get" className="text-blue-400 hover:text-blue-300">Show mine</Link></p>
          )}
        </motion.section>

        <h2 className="text-lg font-semibold text-white mb-3">Every device</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {DEVICES.map((d) => {
            const I = ICON[d];
            return (
              <Link key={d} to={`/get?device=${d}`} data-device-card={d} aria-current={d === device ? 'true' : undefined}
                className={`rounded-xl border p-4 transition-colors ${d === device ? 'border-emerald-400/50 bg-emerald-500/[0.07]' : 'border-white/10 bg-white/[0.03] hover:border-white/25'}`}>
                <span className="flex items-center gap-2 text-white font-medium"><I size={16} className="text-gray-400" /> {LABEL[d]}</span>
                <span className="mt-1 block text-sm text-gray-400">
                  {d === 'android' && 'Free app (APK) with Bluetooth Nearby, or add the web version.'}
                  {d === 'ios' && 'Add to Home Screen: three taps, no App Store.'}
                  {d === 'tv' && 'Free app via Downloader. Remote-friendly.'}
                  {d === 'windows' && 'Free installer, or install from your browser.'}
                  {(d === 'mac' || d === 'linux' || d === 'chromeos') && 'Install from your browser: its own window, no warnings.'}
                </span>
              </Link>
            );
          })}
        </div>

        <div className="mt-10">
          <h2 className="text-lg font-semibold text-white mb-1 flex items-center gap-2"><Download size={16} /> Setting up another device?</h2>
          <p className="text-sm text-gray-400">Open this page there, or copy this address and type it in:</p>
          <CopyField value={SITE} label="the Get Truegle address" />
        </div>
      </div>
    </div>
  );
}
