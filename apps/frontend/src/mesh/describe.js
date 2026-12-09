import { metres } from './beacon';
import { compass } from '../components/map/shelters/sheltersData';

export function ago(tSeconds) {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - tSeconds);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/** "120 m NE" from my last fix to theirs, or '' if I have no fix of my own. */
export function away(me, them) {
  if (!me || !them) return '';
  const m = metres(me, them);
  const r = Math.PI / 180;
  const deg = (Math.atan2((them[2] - me[2]) * Math.cos(me[1] * r), them[1] - me[1]) / r + 360) % 360;
  return `${m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`} ${compass(deg)}`;
}
