// Pure compass math. Degrees clockwise from north; declination is positive when
// magnetic north lies EAST of true (geographic) north.

export const norm = (deg) => ((deg % 360) + 360) % 360;

/**
 * The magnetic heading of the top of the screen, or null if this event carries none.
 * iOS gives webkitCompassHeading; elsewhere only an ABSOLUTE alpha is a compass
 * (a relative one counts from wherever the phone happened to start).
 */
export function magneticHeading(e, screenAngle = 0) {
  let h = null;
  if (Number.isFinite(e.webkitCompassHeading)) h = e.webkitCompassHeading;
  else if (e.absolute && Number.isFinite(e.alpha)) h = 360 - e.alpha;
  return h === null ? null : norm(h + screenAngle);
}

export const trueHeading = (magnetic, declination) => norm(magnetic + declination);

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const cardinal = (deg) => POINTS[Math.round(norm(deg) / 45) % 8];
