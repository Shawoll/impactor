// Spherical helpers. "Local" means the target-centred plane used everywhere: x km east, z km south,
// azimuthal equidistant, so distance and bearing from ground zero are exact.
export const R = 6371, RAD = Math.PI / 180;

export function toLocal(lat0, lon0, lat, lon) {
  const a = lat0 * RAD, b = lat * RAD, dl = (lon - lon0) * RAD;
  const s = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(dl / 2) ** 2, d = 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  const e = Math.sin(dl) * Math.cos(b), n = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl), h = Math.hypot(e, n) || 1;
  return [d * e / h, -d * n / h];
}
export function toLatLon(lat0, lon0, x, z) {
  const d = Math.hypot(x, z) / R; if (d < 1e-12) return [lat0, lon0];
  const a = lat0 * RAD, e = x / (d * R), n = -z / (d * R);
  const lat = Math.asin(Math.max(-1, Math.min(1, Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * n)));
  const lon = lon0 * RAD + Math.atan2(e * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(lat));
  return [lat / RAD, ((lon / RAD + 540) % 360 + 360) % 360 - 180];
}
export const distance = (a, b, c, d) => Math.hypot(...toLocal(a, b, c, d));
export function compass(x, z) {
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((Math.atan2(x, -z) / RAD + 360) % 360) / 45) % 8];
}
/** Fractional Web Mercator tile coordinates. */
export const tileXY = (lat, lon, z) => {
  const n = 2 ** z, s = Math.max(-85, Math.min(85, lat)) * RAD;
  return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(s) + 1 / Math.cos(s)) / Math.PI) / 2 * n];
};
